/**
 * Partner API — data layer.
 *
 * All queries are scoped to the authenticated integration's id (set by the
 * guard). A partner can never reach another integration's orders, because the
 * WHERE clause is built from the resolved integration, not from anything the
 * caller sends.
 *
 * Cache policy: NONE intentionally. Partners typically hit this to reconcile
 * their own systems — they want the live status, not a 30-second-old one. The
 * queries are indexed (idx_orders_integration) and bounded (max 100 rows), so
 * no caching is needed to keep them fast.
 */
import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import {
  IntakeTerminal,
  IntakeRetryable,
  OrderIngestService,
} from '../orders/order-ingest.service';
import type { PartnerIntegration } from './partner-api.guard';
import type {
  PartnerBulkInsertBody,
  PartnerBulkInsertResponse,
  PartnerBulkResultItem,
  PartnerOrderDetailDto,
  PartnerOrderDto,
  PartnerOrderItemDto,
  PartnerOrderListQuery,
  PartnerOrderListResponse,
} from './partner-api.dto';

@Injectable()
export class PartnerApiService {
  private static readonly logger = new Logger(PartnerApiService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly ingest: OrderIngestService,
  ) {}

  async listOrders(
    integration: PartnerIntegration,
    query: PartnerOrderListQuery,
  ): Promise<PartnerOrderListResponse> {
    const page = Math.max(1, query.page ?? 1);
    const perPage = Math.min(100, Math.max(1, query.per_page ?? 25));

    const statuses = query.status
      ? query.status
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const fromDate = query.from ? new Date(query.from) : undefined;
    // Inclusive end: push to the start of the next day.
    const toDate = query.to
      ? new Date(new Date(query.to).setDate(new Date(query.to).getDate() + 1))
      : undefined;

    // ref searches both OUR reference and the partner's own external_ref, which
    // lives in extraJson under the key "external_ref". Because extraJson is an
    // opaque JSON blob that is never queried by contents (schema comment: "a key
    // that needs filtering has earned a column"), we do a LIKE match on the
    // reference column and a separate JSON_EXTRACT for the external_ref. Two
    // cheap indexed paths are better than one full-scan JSON search.
    const ref = query.ref?.trim();

    const where: Record<string, unknown> = {
      integrationId: integration.id,
      deletedAt: null,
      ...(statuses.length ? { status: { in: statuses as never[] } } : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lt: toDate } : {}),
            },
          }
        : {}),
      ...(ref
        ? {
            OR: [
              { reference: { contains: ref } },
              // JSON_EXTRACT path — Prisma supports raw JSON path filtering
              // via `path` on MySQL. We fall back to a LIKE on the serialised
              // column rather than parsing, which is safe for this pattern.
              {
                extraJson: {
                  path: ['external_ref'],
                  string_contains: ref,
                },
              },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      this.db.order.count({ where: where as never }),
      this.db.order.findMany({
        where: where as never,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * perPage,
        take: perPage,
        select: this.listSelect(),
      }),
    ]);

    const totalPages = Math.max(1, Math.ceil(total / perPage));

    return {
      data: rows.map((r) => this.mapList(r)),
      meta: { page, per_page: perPage, total, total_pages: totalPages },
    };
  }

  async getOrder(
    integration: PartnerIntegration,
    id: string,
  ): Promise<{ data: PartnerOrderDetailDto }> {
    let numId: bigint;
    try {
      numId = BigInt(id);
    } catch {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Order not found.' });
    }

    const row = await this.db.order.findFirst({
      where: { id: numId, integrationId: integration.id, deletedAt: null },
      select: this.detailSelect(),
    });

    if (!row) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Order not found.' });
    }

    return { data: this.mapDetail(row) };
  }

  async bulkInsert(
    integration: PartnerIntegration,
    body: PartnerBulkInsertBody,
  ): Promise<PartnerBulkInsertResponse> {
    const results: PartnerBulkResultItem[] = [];
    let accepted = 0;
    let rejected = 0;

    // Process orders sequentially so the DB is not overwhelmed by a burst of
    // 50 concurrent writes all touching the same product and client rows. Each
    // order is independently atomic — a rejection never rolls back a prior one.
    for (let i = 0; i < body.orders.length; i++) {
      const order = body.orders[i];
      const rawPayload = JSON.stringify({
        name: order.name,
        phone: order.phone,
        city: order.city,
        address: order.address,
        area: order.area ?? null,
        amount: order.amount,
        reference: order.reference ?? null,
        store: order.store ?? null,
        products: order.products.map((p) => ({
          sku: p.sku,
          quantity: p.quantity,
          price: p.price ?? null,
        })),
      });

      try {
        const { orderId } = await this.ingest.run({
          id: 0n,
          integrationId: integration.id,
          source: 'partner_rest',
          rawPayload,
          headersJson: {},
        });

        results.push({
          index: i,
          status: 'accepted',
          order_id: orderId,
          reference: order.reference,
        });
        accepted++;
      } catch (e) {
        const msg =
          e instanceof IntakeTerminal || e instanceof IntakeRetryable
            ? e.message
            : 'Unexpected error — the order could not be created.';
        PartnerApiService.logger.warn(
          `Bulk insert: order[${i}] rejected for integration ${integration.id}: ${msg}`,
        );
        results.push({
          index: i,
          status: 'rejected',
          reference: order.reference,
          error: msg,
        });
        rejected++;
      }
    }

    return { accepted, rejected, results };
  }

  // ── Selects ────────────────────────────────────────────────────────────────

  private listSelect() {
    return {
      id: true,
      reference: true,
      status: true,
      type: true,
      clientName: true,
      clientPhone: true,
      clientPhoneCode: true,
      clientCity: true,
      clientAddress: true,
      primaryTotal: true,
      grandTotal: true,
      finalTotal: true,
      currencyCode: true,
      extraJson: true,
      createdAt: true,
      confirmedAt: true,
      deliveredAt: true,
      returnedAt: true,
      cancelledAt: true,
    } as const;
  }

  private detailSelect() {
    return {
      ...this.listSelect(),
      items: {
        select: {
          kind: true,
          qty: true,
          unitPrice: true,
          lineTotal: true,
          sku: {
            select: {
              id: true,
              code: true,
              products: { select: { titleEn: true } },
            },
          },
        },
        orderBy: { id: 'asc' as const },
      },
    };
  }

  // ── Mappers ────────────────────────────────────────────────────────────────

  private mapList(r: Record<string, unknown>): PartnerOrderDto {
    const extra = this.parseExtra(r.extraJson);
    const phone = r.clientPhoneCode
      ? `+${String(r.clientPhoneCode)}${String(r.clientPhone ?? '')}`
      : String(r.clientPhone ?? '');

    return {
      id: String(r.id),
      reference: String(r.reference),
      status: String(r.status),
      type: String(r.type),
      client_name: String(r.clientName),
      client_phone: phone,
      client_city: (r.clientCity as string | null) ?? null,
      client_address: (r.clientAddress as string | null) ?? null,
      primary_total: String(r.primaryTotal),
      grand_total: String(r.grandTotal),
      final_total: r.finalTotal != null ? String(r.finalTotal) : null,
      currency: String(r.currencyCode),
      external_ref: extra?.external_ref ?? null,
      extra: this.extraWithoutProvenance(extra),
      created_at: (r.createdAt as Date).toISOString(),
      confirmed_at: r.confirmedAt ? (r.confirmedAt as Date).toISOString() : null,
      delivered_at: r.deliveredAt ? (r.deliveredAt as Date).toISOString() : null,
      returned_at: r.returnedAt ? (r.returnedAt as Date).toISOString() : null,
      cancelled_at: r.cancelledAt ? (r.cancelledAt as Date).toISOString() : null,
    };
  }

  private mapDetail(r: Record<string, unknown>): PartnerOrderDetailDto {
    const base = this.mapList(r);
    const rawItems = (r.items ?? []) as Array<Record<string, unknown>>;

    const items: PartnerOrderItemDto[] = rawItems.map((item) => {
      const sku = item.sku as Record<string, unknown> | null;
      return {
        sku_id: String(sku?.id ?? ''),
        sku_code: String(sku?.code ?? ''),
        product_name: (sku?.products as Record<string, unknown> | null)?.titleEn as string ?? '',
        kind: String(item.kind),
        qty: Number(item.qty),
        unit_price: item.unitPrice != null ? String(item.unitPrice) : null,
        line_total: String(item.lineTotal),
      };
    });

    return { ...base, items };
  }

  private parseExtra(raw: unknown): Record<string, string> | null {
    if (!raw || typeof raw !== 'object') return null;
    return raw as Record<string, string>;
  }

  // Strip our internal provenance fields — partners don't need to see source /
  // store_url / utm_source echoed back; those are platform-internal metadata.
  private extraWithoutProvenance(
    extra: Record<string, string> | null,
  ): Record<string, string> | null {
    if (!extra) return null;
    const hidden = new Set(['source', 'store_url', 'utm_source', 'external_ref']);
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(extra)) {
      if (!hidden.has(k)) out[k] = v;
    }
    return Object.keys(out).length ? out : null;
  }
}
