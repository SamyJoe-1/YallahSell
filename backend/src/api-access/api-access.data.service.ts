/**
 * Data behind the public merchant REST API (`api/` gateway → internal bridge).
 *
 * THE RULE: every query is scoped by the merchant the gateway authenticated,
 * and a record that belongs to someone else is indistinguishable from one that
 * does not exist (same 404, same body) — no id-probing oracle.
 *
 * Orders reuse `OrdersService` verbatim (same filters, same scope predicate as
 * the dashboard's merchant view), then pass through a WHITELIST mapper: the
 * public shape never contains agent ids, fees, profit, ledger or integration
 * internals — adding a field to the dashboard model cannot leak it here.
 *
 * CACHE POLICY
 *   orders list/detail  — inherited from OrdersService (30 s list, 24 h doc +
 *                          fingerprint); nothing extra here.
 *   marketplace page    — key apiacc:mkt:{page}, 60 s. It is identical for every
 *                          merchant, so one rebuild serves all of them. Stock
 *                          moves constantly; 60 s is the stated freshness bound.
 *   product-by-SKU      — not cached: a handful of calls/hour/merchant, one
 *                          indexed probe, and `own` is per-merchant.
 */
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { OrdersService, type OrderListFilter } from '../orders/orders.service';
import { DatePreset, SortDir } from '../admin/admin.args';
import { publicProductSql } from '../catalog/product-status';
import { parseImages, parseSpecs, parseVarietyKey } from '../catalog/catalog.product.service';
import { Locale } from '../catalog/catalog.models';
import { AppException } from '../common/errors/app.exception';

export const PAGE_SIZE = 20;
const MKT_TTL = 60;

export interface OrderListQuery {
  page?: number;
  status?: string;
  statuses?: string[];
  type?: string;
  country?: string;
  city?: string;
  cancelReasonId?: number;
  reason?: string;
  extraSearch?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  dateType?: string;
}

const DATE_TYPES = ['created', 'updated', 'confirmed', 'assigned', 'delivered', 'cancelled'] as const;

const iso = (v: unknown): string | null => {
  if (v == null) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const str = (v: unknown): string | null => (v == null ? null : String(v));

/**
 * `orders.extra_json` → a flat `{ key: "value" }` object. The order document is cached,
 * so the column arrives either parsed (cache miss) or as JSON text (cache hit) — both
 * are normal. Malformed or non-object content yields `{}` rather than failing the call.
 */
export function extraObject(json: unknown): Record<string, string> {
  let v: unknown = json;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return {};
    }
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (val != null) out[k] = String(val);
  }
  return out;
}
const money = (v: unknown): string | null =>
  v == null ? null : Number(String(v)).toFixed(2);

interface DocItem {
  kind: string;
  qty: number;
  unitPrice: unknown;
  lineTotal: unknown;
  sku?: {
    skuList?: { code: string } | null;
    varietyJson?: string | null;
    products?: { titleEn: string; titleAr: string; thumbnail: string | null } | null;
  } | null;
}
interface DocContact {
  channel: string;
  result: string;
  note: string | null;
  occurredAt: unknown;
}

@Injectable()
export class ApiAccessDataService {
  private readonly logger = new Logger(ApiAccessDataService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly orders: OrdersService,
  ) {}

  // ── 1. Orders list ─────────────────────────────────────────────────────────

  /** Country / city by NAME (en or ar; country also by ISO code). Unknown name ⇒ empty result, not an error. */
  private async resolvePlace(
    country?: string,
    city?: string,
  ): Promise<{ countryId: number | null; cityId: string | null; none: boolean }> {
    let countryId: number | null = null;
    if (country) {
      const r = await this.db.$queryRaw<Array<{ id: number }>>`
        SELECT id FROM countries
        WHERE deleted_at IS NULL AND (name_en = ${country} OR name_ar = ${country} OR code = ${country})
        LIMIT 1`;
      if (r.length === 0) return { countryId: null, cityId: null, none: true };
      countryId = Number(r[0].id);
    }
    let cityId: string | null = null;
    if (city) {
      const r = await this.db.$queryRaw<Array<{ id: bigint }>>`
        SELECT id FROM cities
        WHERE deleted_at IS NULL AND (name_en = ${city} OR name_ar = ${city})
          AND (${countryId} IS NULL OR country_id = ${countryId})
        LIMIT 3`;
      if (r.length === 0) return { countryId, cityId: null, none: true };
      if (r.length > 1) throw new BadRequestException('Several cities share that name; also pass country.');
      cityId = String(r[0].id);
    }
    return { countryId, cityId, none: false };
  }

  /** `key:value` → the extra_json search (split at the FIRST colon; the value may contain more). */
  private splitExtra(raw?: string): { extraKey: string | null; extraValue: string | null } {
    const i = (raw ?? '').indexOf(':');
    if (i <= 0) return { extraKey: null, extraValue: null };
    return { extraKey: raw!.slice(0, i).trim(), extraValue: raw!.slice(i + 1).trim().slice(0, 190) };
  }

  async listOrders(merchantId: bigint, q: OrderListQuery) {
    const hasWindow = Boolean(q.dateFrom || q.dateTo);
    const place = await this.resolvePlace(q.country, q.city);
    if (place.none) {
      return { data: [], meta: { page: Math.max(1, q.page ?? 1), perPage: PAGE_SIZE, total: 0, totalPages: 0 } };
    }
    const filter: OrderListFilter = {
      status: (q.status as OrderListFilter['status']) ?? null,
      statuses: (q.statuses as OrderListFilter['statuses']) ?? null,
      type: (q.type as OrderListFilter['type']) ?? null,
      countryId: place.countryId,
      cityId: place.cityId,
      cancelReasonId: q.cancelReasonId ?? null,
      cancelReasonLike: q.reason?.trim().slice(0, 190) || null,
      ...this.splitExtra(q.extraSearch),
      productIds: null,
      callCount: null,
      payment: null,
      search: q.search ?? null,
      // Fixed: 20 per page, latest UPDATE first. Not caller-controllable.
      page: Math.max(1, q.page ?? 1),
      perPage: PAGE_SIZE,
      sort: 'updatedAt',
      dir: SortDir.desc,
      // Which timestamp the window filters on; creation time unless `dateType` says otherwise.
      dateField: ((DATE_TYPES as readonly string[]).includes(q.dateType ?? '') ? q.dateType : 'created') as OrderListFilter['dateField'],
      datePreset: hasWindow ? DatePreset.custom : DatePreset.all,
      dateFrom: q.dateFrom ?? null,
      dateTo: q.dateTo ?? null,
      // Hard-pinned: a caller can never name another merchant/agent.
      merchantId: null,
      agentId: null,
      unassigned: null,
    };
    // canViewAll:false ⇒ scopeFor() = merchant_id = me OR agent_id = me.
    const res = await this.orders.list({ id: merchantId, canViewAll: false }, filter);
    return {
      data: res.rows.map((r) => ({
        id: r.id,
        reference: r.reference ?? null,
        type: r.type,
        status: r.status,
        countryId: r.countryId,
        currency: r.currencyCode,
        client: {
          name: r.clientName,
          phone: `${r.clientPhoneCode ?? ''}${r.clientPhone}`,
        },
        firstProduct: r.firstProductEn ?? null,
        total: r.payableTotal,
        payment: r.payment,
        callAttempts: r.callAttempts,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
      meta: {
        page: res.pageInfo.page,
        perPage: res.pageInfo.perPage,
        total: res.pageInfo.total,
        totalPages: res.pageInfo.totalPages,
      },
    };
  }

  // ── 2. Order lookup (exact) ────────────────────────────────────────────────

  async findOrder(merchantId: bigint, by: { id?: string; reference?: string }) {
    let orderId: bigint | null = null;

    if (by.id) {
      if (!/^\d{1,18}$/.test(by.id)) throw AppException.notFound('Order not found');
      const [r] = await this.db.$queryRaw<{ id: bigint }[]>`
        SELECT id FROM orders
         WHERE id = ${BigInt(by.id)} AND merchant_id = ${merchantId} AND deleted_at IS NULL LIMIT 1`;
      orderId = r?.id ?? null;
    } else if (by.reference) {
      // EXACT, case-sensitive match on the integration's own number. If two of
      // the merchant's orders carry the same reference we refuse to guess.
      const rows = await this.db.$queryRaw<{ id: bigint }[]>`
        SELECT id FROM orders
         WHERE merchant_id = ${merchantId} AND deleted_at IS NULL
           AND reference = BINARY ${by.reference}
         ORDER BY id DESC LIMIT 6`;
      if (rows.length > 1) {
        throw AppException.conflict('More than one order has this reference; look it up by order id.', {
          orderIds: rows.slice(0, 5).map((x) => x.id.toString()),
        });
      }
      orderId = rows[0]?.id ?? null;
    }
    if (orderId === null) throw AppException.notFound('Order not found');

    const detail = await this.orders.detail({ id: merchantId, canViewAll: false }, orderId);
    const o = detail.order as Record<string, unknown> & {
      items: DocItem[];
      contacts: DocContact[];
      city?: { nameEn: string } | null;
      area?: { nameEn: string } | null;
      cancelReason?: { content: string } | string | null;
      extraJson?: unknown;
    };
    const ship = await this.shipment(orderId);
    const flow = await this.statusHistory(orderId, o.createdAt, ship.events);
    // Agent working the order — NAME only (never the id). One PK-joined probe.
    const [ag] = await this.db.$queryRaw<{ name: string | null; username: string | null }[]>`
      SELECT TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS name, u.username AS username
        FROM orders o JOIN users u ON u.id = o.agent_id
       WHERE o.id = ${orderId} LIMIT 1`;
    const agent = ag?.name || ag?.username || null;

    const cancel =
      typeof o.cancelReason === 'string' ? o.cancelReason : (o.cancelReason?.content ?? null);

    return {
      data: {
        id: orderId.toString(),
        reference: str(o.reference),
        awb: ship.awb,
        agent,
        type: detail.type,
        status: detail.status,
        payment: detail.payment,
        country: str(o.countryName),
        currency: str(o.currencyCode),
        client: {
          name: str(o.clientName),
          phone: `${str(o.clientPhoneCode) ?? ''}${str(o.clientPhone) ?? ''}`,
          altPhone: str(o.clientPhoneAlt),
          email: str(o.clientEmail),
          city: o.city?.nameEn ?? str(o.clientCity),
          area: o.area?.nameEn ?? null,
          address: str(o.clientAddress),
          nationalAddress: str(o.clientNationalAddress),
          note: str(o.clientNote),
        },
        totals: {
          products: money(o.primaryTotal),
          grand: money(o.grandTotal),
          payable: money((o.finalTotal as unknown) ?? o.grandTotal),
        },
        items: o.items.map((i) => ({
          sku: i.sku?.skuList?.code ?? null,
          title: i.sku?.products?.titleEn ?? null,
          kind: i.kind,
          quantity: i.qty,
          unitPrice: money(i.unitPrice),
          lineTotal: money(i.lineTotal),
          variety: i.sku?.varietyJson ?? null,
        })),
        calls: {
          attempts: Number(o.callAttempts ?? 0),
          log: o.contacts.map((c) => ({
            channel: c.channel,
            result: c.result,
            note: c.note,
            at: iso(c.occurredAt),
          })),
        },
        delayedTo: iso(o.delayedTo),
        cancelReason: cancel,
        // Everything kept with the order beyond the fixed fields: the caller's own `extra`
        // keys plus the markers we add (source, store_url, external_ref, utm_source).
        extra: extraObject(o.extraJson),
        statusHistory: flow,
        createdAt: iso(o.createdAt),
        updatedAt: iso(o.updatedAt),
      },
    };
  }

  /** Latest shipment of an order: its AWB and the carrier's stored events (oldest first). Never calls QS. */
  private async shipment(orderId: bigint): Promise<{ awb: string | null; events: CarrierEvent[] }> {
    const [sh] = await this.db.$queryRaw<{ id: bigint; awb: string | null }[]>`
      SELECT id, awb FROM qs_shipments
       WHERE order_id = ${orderId} AND awb IS NOT NULL
       ORDER BY epoch DESC, id DESC LIMIT 1`;
    if (!sh) return { awb: null, events: [] };
    const ev = await this.db.$queryRaw<
      { status: string; event_at: string; reason: string | null; proof_url: string | null }[]
    >`SELECT status, event_at, reason, proof_url FROM qs_shipment_events
       WHERE shipment_id = ${sh.id} ORDER BY event_at ASC, id ASC LIMIT 200`;
    return {
      awb: sh.awb,
      events: ev.map((e) => ({
        status: e.status,
        at: e.event_at,
        reason: e.reason || null,
        proofUrl: e.proof_url || null,
      })),
    };
  }

  /**
   * The same story the status-history pop-up tells, oldest first: created, every
   * status / dispatch-stage movement and reset, and — in place of the bare
   * "Delivery in Progress" — the carrier's own events. Staff names are never exposed.
   * `at` is ISO for our entries and the carrier's own "YYYY-MM-DD HH:MM:SS" for carrier ones.
   */
  private async statusHistory(
    id: bigint,
    createdAt: unknown,
    carrier: CarrierEvent[],
  ): Promise<FlowEntry[]> {
    const rows = await this.orders.statusFlowRows(id);
    const out: FlowEntry[] = [
      { status: 'created', kind: 'created', label: FLOW_LABEL.created, at: iso(createdAt) },
    ];
    const diff = (j: string | null, f: string): { before: string | null; after: string | null } | null => {
      if (!j) return null;
      try {
        const p = JSON.parse(j) as Record<string, unknown>;
        const v = p[f];
        const [b, a] = Array.isArray(v) ? v : [null, v];
        return v === undefined ? null : { before: b == null ? null : String(b), after: a == null ? null : String(a) };
      } catch {
        return null;
      }
    };
    const status = (to: string, at: Date, extra: Partial<FlowEntry> = {}): FlowEntry => ({
      status: to,
      kind: 'status',
      label: FLOW_LABEL[to] ?? to,
      at: iso(at),
      ...extra,
    });
    for (const r of rows) {
      if (r.action === 'order.contacted') {
        const to = /\(order moved to (\w+)\)/.exec(r.summary ?? '')?.[1];
        const dup = rows.some(
          (o) =>
            o.action === 'order.status_changed' &&
            Math.abs(o.occurredAt.getTime() - r.occurredAt.getTime()) < 5000 &&
            diff(o.diffJson, 'status')?.after === to,
        );
        if (to && !dup) out.push(status(to, r.occurredAt));
        continue;
      }
      if (r.action === 'order.dispatch_changed') {
        const stage = diff(r.diffJson, 'dispatchStage')?.after;
        if (stage && DISPATCH_LABEL[stage])
          out.push({ status: stage, kind: 'dispatch', label: DISPATCH_LABEL[stage], at: iso(r.occurredAt) });
        continue;
      }
      const st = diff(r.diffJson, 'status');
      if (!st?.after) continue;
      if (r.action === 'order.reset') {
        out.push({
          status: st.after,
          kind: 'reset',
          label: FLOW_LABEL.reset,
          at: iso(r.occurredAt),
          ...(st.before && FLOW_LABEL[st.before] ? { reason: `was ${FLOW_LABEL[st.before]}` } : {}),
        });
        continue;
      }
      const shown = r.action === 'order.refunded' ? 'refunded' : st.after;
      out.push(
        status(shown, r.occurredAt, shown === 'cancelled' ? { reason: diff(r.diffJson, 'cancelReason')?.after ?? null } : {}),
      );
    }
    // The stored carrier log belongs to the latest shipment: it expands the LAST
    // "Delivery in Progress" entry only (a reset + re-dispatch must not repeat it).
    if (carrier.length > 0) {
      let k = -1;
      out.forEach((e, i) => {
        if (e.kind === 'status' && e.status === 'dip') k = i;
      });
      if (k >= 0)
        out.splice(
          k,
          1,
          ...carrier.map(
            (c): FlowEntry => ({
              status: c.status,
              kind: 'carrier',
              label: c.status,
              at: c.at,
              reason: c.reason,
              proofUrl: c.proofUrl,
            }),
          ),
        );
    }
    return out;
  }

  // ── 3. Product by SKU ──────────────────────────────────────────────────────

  async productBySku(merchantId: bigint, sku: string, source: 'marketplace' | 'own') {
    const scope =
      source === 'own'
        ? Prisma.sql`s.sale_type = 'wholesale' AND s.merchant_id = ${merchantId}
                     AND p.deleted_at IS NULL`
        : Prisma.sql`s.sale_type = 'dropshipping' AND s.owner_key = 0 AND s.merchant_key = 0
                     AND s.active = 1 AND ${publicProductSql('p')}
                     AND EXISTS (SELECT 1 FROM product_country_offers o
                                  WHERE o.product_id = s.product_id AND o.country_id = s.country_id
                                    AND o.active = 1 AND o.deleted_at IS NULL)`;
    const rows = await this.db.$queryRaw<ProductHitRow[]>`
      SELECT s.id AS sku_id, l.code, c.code AS country, c.currency_code AS currency, s.variety_key, s.trader_price, s.stock, s.virtual_stock,
             s.active, s.updated_at,
             p.id AS pid, p.title_ar, p.title_en, p.title_ru, p.description_en, p.description_ar,
             p.details, p.images, p.thumbnail
        FROM sku_list l
        JOIN product_skus s ON s.sku_list_id = l.id AND s.deleted_at IS NULL
        JOIN products p ON p.id = s.product_id
        JOIN countries c ON c.id = s.country_id
       WHERE l.code = ${sku} AND ${scope}
       ORDER BY c.code
       LIMIT 20`;
    if (!rows.length) throw AppException.notFound('Product not found');
    return { data: rows.map((r) => this.hit(r, source)), meta: { source } };
  }

  private hit(r: ProductHitRow, source: 'marketplace' | 'own') {
    const props: Record<string, string> = {};
    for (const s of parseSpecs(r.details, Locale.en, this.logger)) props[s.key] = s.value;
    return {
      sku: r.code,
      country: r.country,
      currency: r.currency,
      variants: variantsOf(r.variety_key),
      product: {
        id: String(r.pid),
        title: r.title_en,
        titleAr: r.title_ar,
        description: r.description_en,
        images: parseImages(r.images, r.thumbnail),
        properties: props,
      },
      price: r.trader_price == null ? null : Number(r.trader_price).toFixed(2),
      // Marketplace shows the VIRTUAL stock only — the real count never leaves.
      stock: source === 'marketplace' ? Number(r.virtual_stock) : Number(r.stock),
      active: Number(r.active) === 1,
      stockUpdatedAt: iso(r.updated_at),
    };
  }

  // ── 4. Marketplace catalogue ───────────────────────────────────────────────

  /**
   * Cache policy: key = source + (merchant for `own`) + country + search + page;
   * TTL 60s (combinatorial keyspace, bounded by TTL; no write-side invalidation —
   * the catalogue is a read-only API view and 60s staleness is the contract).
   */
  /**
   * Operational fees per country (the Shipping Lanes screen's fee trio).
   * Identical for every merchant, so one document serves all keys.
   * CACHE: `apiacc:fees:v{catalog}` 5 min — a fee edit bumps `ver:catalog`
   * (instant); the TTL only bounds exchange-rate sync, which does not bump it.
   * Countries whose three fees are all zero are omitted.
   */
  async operationalFees() {
    const ver = await this.cache.version('catalog');
    return this.cache.getOrLoad(`apiacc:fees3:v${ver}`, 300, async () => {
      const rows = await this.db.$queryRaw<
        Array<{
          code: string;
          name_en: string;
          name_ar: string;
          currency_code: string;
          currency_symbol: string | null;
          exchange_rate: Prisma.Decimal;
          callcenter_fee: Prisma.Decimal;
          delivery_fee: Prisma.Decimal;
          rto_fee: Prisma.Decimal;
        }>
      >`
        SELECT c.code, c.name_en, c.name_ar, c.currency_code, c.currency_symbol, c.exchange_rate,
               f.callcenter_fee, f.delivery_fee, f.rto_fee
          FROM country_fees f
          JOIN countries c ON c.id = f.country_id AND c.deleted_at IS NULL
         WHERE f.deleted_at IS NULL
           AND (f.callcenter_fee > 0 OR f.delivery_fee > 0 OR f.rto_fee > 0)
         ORDER BY c.sort_order, c.name_en`;
      const m = (v: Prisma.Decimal) => v.toFixed(2);
      const data: Record<string, unknown> = {};
      for (const r of rows) {
        data[r.code] = {
          country: { code: r.code, nameEn: r.name_en, nameAr: r.name_ar },
          currency: {
            code: r.currency_code,
            symbol: r.currency_symbol,
            exchangeRate: r.exchange_rate.toFixed(6),
          },
          fees: {
            callCenter: m(r.callcenter_fee),
            delivery: m(r.delivery_fee),
            rto: m(r.rto_fee),
            totalOperation: m(r.callcenter_fee.add(r.delivery_fee)),
          },
        };
      }
      return { data };
    });
  }

  async marketplace(
    merchantId: bigint,
    f: { source: 'marketplace' | 'own'; country?: string; search?: string; page: number },
  ) {
    const p = Math.max(1, Math.min(f.page, 5000));
    const own = f.source === 'own';
    const country = f.country?.toUpperCase();
    const search = f.search?.trim().toLowerCase().slice(0, 64) || undefined;
    const key = `apiacc:mkt:${own ? `own:${merchantId}` : 'mp'}:${country ?? '*'}:${search ?? ''}:${p}`;
    return this.cache.getOrLoad(key, MKT_TTL, async () => {
      const skuScope = own
        ? Prisma.sql`s.sale_type = 'wholesale' AND s.merchant_id = ${merchantId} AND s.deleted_at IS NULL`
        : Prisma.sql`s.sale_type = 'dropshipping' AND s.owner_key = 0 AND s.merchant_key = 0
                     AND s.active = 1 AND s.deleted_at IS NULL`;
      const offerJoin = own
        ? Prisma.empty
        : Prisma.sql`JOIN product_country_offers o ON o.product_id = s.product_id AND o.country_id = s.country_id
                      AND o.active = 1 AND o.deleted_at IS NULL`;
      const where = own
        ? Prisma.sql`p.deleted_at IS NULL`
        : Prisma.sql`${publicProductSql('p')} AND p.is_dropshipping = 1`;
      const countryCond = country ? Prisma.sql`AND c.code = ${country}` : Prisma.empty;
      let searchCond = Prisma.empty;
      if (search) {
        const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
        const pre = `${search.replace(/[\\%_]/g, '\\$&')}%`;
        searchCond = Prisma.sql`AND (LOWER(p.title_en) LIKE ${like} OR p.title_ar LIKE ${like} OR LOWER(l.code) LIKE ${pre})`;
      }
      const base = Prisma.sql`
        FROM products p
        JOIN product_skus s ON s.product_id = p.id AND ${skuScope}
        JOIN sku_list l ON l.id = s.sku_list_id
        JOIN countries c ON c.id = s.country_id
        ${offerJoin}
       WHERE ${where} ${countryCond} ${searchCond}`;
      const [{ n }] = await this.db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(DISTINCT p.id) AS n ${base}`;
      const total = Number(n);
      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const heads = await this.db.$queryRaw<{ id: number; stock_updated_at: Date }[]>`
        SELECT p.id, MAX(s.updated_at) AS stock_updated_at ${base}
         GROUP BY p.id
         ORDER BY stock_updated_at DESC, p.id DESC
         LIMIT ${PAGE_SIZE} OFFSET ${(p - 1) * PAGE_SIZE}`;
      const ids = heads.map((h) => Number(h.id));
      const prods = ids.length
        ? await this.db.$queryRaw<ProductRow[]>`
            SELECT id, title_ar, title_en, description_en, details, images, thumbnail
              FROM products WHERE id IN (${Prisma.join(ids)})`
        : [];
      const skus = ids.length
        ? await this.db.$queryRaw<SkuRow[]>`
            SELECT s.product_id, l.code, c.code AS country, c.currency_code AS currency, s.variety_key, s.trader_price, s.stock, s.virtual_stock, s.updated_at
              FROM product_skus s
              JOIN sku_list l ON l.id = s.sku_list_id
              JOIN countries c ON c.id = s.country_id
              ${offerJoin}
             WHERE s.product_id IN (${Prisma.join(ids)})
               AND ${skuScope} ${countryCond}
             ORDER BY s.product_id, c.code, l.code`
        : [];
      const byProd = new Map(prods.map((r) => [Number(r.id), r]));
      const skuBy = new Map<number, SkuRow[]>();
      for (const s of skus) {
        const k = Number(s.product_id);
        skuBy.set(k, [...(skuBy.get(k) ?? []), s]);
      }
      return {
        data: heads.flatMap((h) => {
          const r = byProd.get(Number(h.id));
          if (!r) return [];
          const props: Record<string, string> = {};
          for (const sp of parseSpecs(r.details, Locale.en, this.logger)) props[sp.key] = sp.value;
          return [
            {
              id: String(r.id),
              title: r.title_en,
              titleAr: r.title_ar,
              description: r.description_en,
              images: parseImages(r.images, r.thumbnail),
              properties: props,
              countries: [...new Set((skuBy.get(Number(h.id)) ?? []).map((s) => s.country))].sort(),
              stockUpdatedAt: iso(h.stock_updated_at),
              skus: (skuBy.get(Number(h.id)) ?? []).map((s) => ({
                sku: s.code,
                country: s.country,
                currency: s.currency,
                variants: variantsOf(s.variety_key),
                price: s.trader_price == null ? null : Number(s.trader_price).toFixed(2),
                // Marketplace: virtual stock only — see productBySku.
                stock: own ? Number(s.stock) : Number(s.virtual_stock),
                updatedAt: iso(s.updated_at),
              })),
            },
          ];
        }),
        meta: { page: p, perPage: PAGE_SIZE, total, totalPages },
      };
    });
  }
}

interface ProductHitRow {
  sku_id: bigint;
  code: string;
  country: string;
  currency: string;
  variety_key: string | null;
  trader_price: Prisma.Decimal | string | null;
  stock: number;
  virtual_stock: number;
  active: number;
  updated_at: Date;
  pid: number;
  title_ar: string;
  title_en: string;
  title_ru: string;
  description_en: string | null;
  description_ar: string | null;
  details: string | null;
  images: string | null;
  thumbnail: string | null;
}
interface ProductRow {
  id: number;
  title_ar: string;
  title_en: string;
  description_en: string | null;
  details: string | null;
  images: string | null;
  thumbnail: string | null;
}
interface SkuRow {
  product_id: number;
  code: string;
  country: string;
  currency: string;
  variety_key: string | null;
  trader_price: Prisma.Decimal | string | null;
  stock: number;
  virtual_stock: number;
  updated_at: Date;
}

/** `color:black|size:m` -> `{ color: 'black', size: 'm' }`; `{}` for a product without variants. */
function variantsOf(key: string | null): Record<string, string> {
  return Object.fromEntries(parseVarietyKey(key ?? '').map((v) => [v.key, v.value]));
}

export interface CarrierEvent {
  status: string;
  at: string;
  reason: string | null;
  proofUrl: string | null;
}
export interface FlowEntry {
  status: string;
  kind: string;
  /** Human label, exactly what the dashboard shows. */
  label: string;
  at: string | null;
  reason?: string | null;
  proofUrl?: string | null;
}
const FLOW_LABEL: Record<string, string> = {
  created: 'Order Created',
  pending: 'Pending',
  processing: 'Processing',
  no_answer: 'No Answer',
  delayed: 'Delayed',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  duplicated: 'Duplicated',
  wfd: 'Waiting For Delivery',
  dip: 'Delivery in Progress',
  delivered: 'Delivered',
  returned: 'Returned',
  refunded: 'Refunded',
  reset: 'Order reset',
};
const DISPATCH_LABEL: Record<string, string> = {
  label_created: 'Delivery in Progress - Label Created',
  preparing: 'Delivery in Progress - Packing the batch',
  ready: 'Delivery in Progress - Ready to ship',
};
