import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { QsGateway } from './qs-gateway.service';
import { mapQsStatus } from './qs-status';
import { QsSettingsService } from './qs-settings.service';
import { QsAttemptService } from './qs-attempt.service';
import type {
  QsAttemptModel,
  QsCallLogModel,
  QsQuantityModel,
  QsSandboxOrderInput,
  QsSandboxResultModel,
  QsShipmentModel,
  QsTrackRowModel,
} from './qs-integration.models';
import type { PageInfoModel } from '../admin/admin.models';

const pageInfo = (
  page: number,
  perPage: number,
  total: number,
): PageInfoModel => {
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const p = Math.min(page, totalPages);
  return {
    page: p,
    perPage,
    total,
    totalPages,
    from: total === 0 ? 0 : (p - 1) * perPage + 1,
    to: Math.min(p * perPage, total),
    clamped: p !== page,
  };
};

/**
 * Read models and the test-bench calls behind the QS page.
 *
 * Cache policy: none. These are staff-only operational views over a small,
 * write-heavy table that must show the truth right now (a stale "pushed" beside
 * a parcel that just failed is worse than one indexed query); every list is
 * paginated and filtered on `idx_qs_ship_state` / `idx_qs_ship_created`.
 */
@Injectable()
export class QsAdminService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly gateway: QsGateway,
    private readonly settings: QsSettingsService,
    private readonly attemptLog: QsAttemptService,
  ) {}

  async attempts(args: {
    page: number;
    perPage: number;
    search?: string;
    from?: Date;
    to?: Date;
    onlyFailed?: boolean;
  }): Promise<{ items: QsAttemptModel[]; pageInfo: PageInfoModel }> {
    const r = await this.attemptLog.list(args);
    return {
      items: r.items.map((a) => ({
        id: a.id.toString(),
        orderId: a.orderId.toString(),
        epoch: a.epoch,
        source: a.source,
        ok: a.ok,
        awb: a.awb,
        message: a.message,
        createdAt: a.createdAt,
        shipmentState: a.shipmentState,
        orderStatus: a.orderStatus,
      })),
      pageInfo: pageInfo(r.page, args.perPage, r.total),
    };
  }

  async shipments(args: {
    page: number;
    perPage: number;
    state?: string;
    search?: string;
    from?: Date;
    to?: Date;
  }): Promise<{ items: QsShipmentModel[]; pageInfo: PageInfoModel }> {
    const conds: Prisma.Sql[] = [];
    if (args.state) conds.push(Prisma.sql`state = ${args.state}`);
    if (args.from) conds.push(Prisma.sql`created_at >= ${args.from}`);
    if (args.to) conds.push(Prisma.sql`created_at < ${args.to}`);
    const q = args.search?.trim();
    if (q) {
      conds.push(
        Prisma.sql`(awb = ${q} OR qs_reference = ${q} OR order_id = ${/^\d+$/.test(q) ? BigInt(q) : 0n})`,
      );
    }
    const where = conds.length
      ? Prisma.sql`WHERE ${Prisma.join(conds, ' AND ')}`
      : Prisma.empty;
    const [{ n }] = await this.db.$queryRaw<{ n: bigint }[]>(
      Prisma.sql`SELECT COUNT(*) AS n FROM qs_shipments ${where}`,
    );
    const info = pageInfo(args.page, args.perPage, Number(n));
    const rows = await this.db.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      SELECT qs_shipments.*,
             (SELECT a.country_code FROM qs_accounts a WHERE a.id = qs_shipments.account_id) AS country_code
        FROM qs_shipments ${where}
       ORDER BY id DESC LIMIT ${args.perPage} OFFSET ${(info.page - 1) * args.perPage}`);
    return {
      items: rows.map((r) => ({
        id: String(r.id),
        orderId: String(r.order_id),
        epoch: Number(r.epoch),
        reference: r.qs_reference as string,
        countryCode: (r.country_code as string) ?? null,
        awb: (r.awb as string) ?? null,
        state: r.state as string,
        qsStatusCode: (r.qs_status_code as string) ?? null,
        qsSubstatus: (r.qs_substatus as string) ?? null,
        qsUpdatedOn: (r.qs_updated_on as string) ?? null,
        attempts: Number(r.attempts),
        lastError: (r.last_error as string) ?? null,
        moveError: (r.move_error as string) ?? null,
        orderMovedAt: (r.order_moved_at as Date) ?? null,
        finalMovedAt: (r.final_moved_at as Date) ?? null,
        pushedAt: (r.pushed_at as Date) ?? null,
        lastPolledAt: (r.last_polled_at as Date) ?? null,
        createdAt: r.created_at as Date,
      })),
      pageInfo: info,
    };
  }

  async callLog(args: {
    page: number;
    perPage: number;
  }): Promise<{ items: QsCallLogModel[]; pageInfo: PageInfoModel }> {
    const [{ n }] = await this.db.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM qs_call_log`;
    const info = pageInfo(args.page, args.perPage, Number(n));
    const rows = await this.db.$queryRaw<Record<string, unknown>[]>`
      SELECT * FROM qs_call_log ORDER BY id DESC
       LIMIT ${args.perPage} OFFSET ${(info.page - 1) * args.perPage}`;
    return {
      items: rows.map((r) => ({
        id: String(r.id),
        endpoint: r.endpoint as string,
        orderId: r.order_id === null ? null : (r.order_id as bigint).toString(),
        ok: Number(r.ok) === 1,
        qsCode: (r.qs_code as string) ?? null,
        durationMs: Number(r.duration_ms),
        request: (r.request as string) ?? null,
        response: (r.response as string) ?? null,
        error: (r.error as string) ?? null,
        createdAt: r.created_at as Date,
      })),
      pageInfo: info,
    };
  }

  async quantities(
    accountId: number,
    skus: string[],
  ): Promise<QsQuantityModel[]> {
    const r = await this.gateway.bulkProductQuantity(accountId, [
      ...new Set(skus),
    ]);
    if (!r.ok) throw new Error(r.message);
    return r.data.map((q) =>
      q.found
        ? {
            sku: q.sku,
            found: true,
            name: q.name,
            available: q.available,
            message: null,
          }
        : {
            sku: q.sku,
            found: false,
            name: null,
            available: null,
            message: q.message,
          },
    );
  }

  async track(accountId: number, awbs: string[]): Promise<QsTrackRowModel[]> {
    const cfg = await this.settings.get();
    const r = await this.gateway.bulkTracking(accountId, [...new Set(awbs)]);
    if (!r.ok) throw new Error(r.message);
    return r.data.map((t) => {
      const m = mapQsStatus(t.code, t.substatus, cfg.statusMap);
      return {
        ...t,
        orderStatus: m.status,
        hold: m.hold,
        recognised: m.recognised,
      };
    });
  }

  async renameProduct(
    accountId: number,
    sku: string,
    name: string,
  ): Promise<{ sku: string; name: string }> {
    const r = await this.gateway.updateProductName(accountId, sku, name);
    if (!r.ok) throw new Error(r.message);
    return r.data;
  }

  /**
   * A synthetic order sent straight to QS — no row in OUR orders, no status
   * move, works while the module is disabled. It is the test bench for the
   * scenarios the happy path never reaches: out-of-stock, unknown SKU,
   * duplicate reference, missing fields. `skipStockCheck` deliberately bypasses
   * our own gate so QS's (absent) validation can be observed directly.
   */
  async sandboxOrder(
    input: QsSandboxOrderInput,
  ): Promise<QsSandboxResultModel> {
    const reference = input.reference?.trim() || `sbx-${Date.now()}`;
    const skus = [...new Set(input.items.map((i) => i.sku))];
    if (!input.skipStockCheck) {
      const q = await this.gateway.bulkProductQuantity(input.accountId, skus);
      if (!q.ok) {
        return {
          ok: false,
          awb: null,
          reference,
          stockRefused: true,
          message: `Stock check failed: ${q.message}`,
        };
      }
      const need = new Map<string, number>();
      for (const i of input.items)
        need.set(i.sku, (need.get(i.sku) ?? 0) + i.pieces);
      const short = q.data
        .filter((x) => !x.found || x.available < (need.get(x.sku) ?? 0))
        .map((x) =>
          x.found
            ? `${x.sku}: need ${need.get(x.sku)}, QS has ${x.available}`
            : `${x.sku}: not found at QS`,
        );
      if (short.length) {
        return {
          ok: false,
          awb: null,
          reference,
          stockRefused: true,
          message: `Refused by our stock pre-check — ${short.join('; ')}`,
        };
      }
    }
    const r = await this.gateway.createOrder(
      input.accountId,
      {
        reference,
        name: input.name,
        mobile: input.mobile,
        email: '',
        city: input.city,
        area: input.area?.trim() || input.city,
        latitude: '0.0',
        longitude: '0.0',
        short_address: '',
        address: input.address,
        payment_type: 'COD',
        cod_amount: input.codAmount,
        items: input.items.map((i) => ({
          sku: i.sku,
          pieces: i.pieces,
          weight: 1,
          price: i.price,
          product_image_url: '',
        })),
      },
      null,
    );
    if (r.ok) {
      return {
        ok: true,
        awb: r.data.awb,
        reference: r.data.reference,
        stockRefused: false,
        message: 'Created at QS.',
      };
    }
    const dupAwb =
      r.code === '22' && typeof r.extra.awb === 'string' ? r.extra.awb : null;
    return {
      ok: false,
      awb: dupAwb,
      reference,
      stockRefused: false,
      message: `${r.message}${r.code ? ` (code ${r.code})` : ''}`,
    };
  }
}
