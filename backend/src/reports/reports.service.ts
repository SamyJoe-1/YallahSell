import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import {
  ReportDateField,
  ReportFilterInput,
  ReportGrainGql,
  ReportPayloadModel,
} from './reports.models';
import { mergeOrderTypes } from '../orders/order-status';
import {
  bucketGrid,
  grainFor,
  grainSql,
  parseWindowBound,
  previousWindow,
  type ReportGrain,
  type ReportWindow,
} from './reports.range';
import {
  CONFIRMED_TREND_IN,
  SHIPPED_IN,
  MARGIN_BASE_EXPR,
  MARGIN_LOCAL_EXPR,
  ORDER_FEES_JOIN,
  LIFT_BASE_EXPR,
  LIFT_LOCAL_EXPR,
  REVENUE_BASE_EXPR,
  REVENUE_LOCAL_EXPR,
  dateColumn,
  scopeWhere,
  type ReportScope,
} from './reports.sql';

const D = Prisma.Decimal;
const num = (v: unknown): number => Number(v ?? 0) || 0;
/** Raw SQL returns integer columns as BigInt via the mariadb driver. */
const int = (v: unknown): number => Number(v ?? 0);
const dec = (v: unknown): Prisma.Decimal => new D((v ?? 0) as Prisma.Decimal.Value);
const money = (v: unknown): string => dec(v).toFixed(2);

/** How many products the head list returns. The page shows a slice; export takes all. */
const TOP_PRODUCTS_LIMIT = 50;

interface SummaryRow {
  orders: unknown;
  delivered: unknown;
  revenue_local: unknown;
  revenue_base: unknown;
  lift_local: unknown;
  lift_base: unknown;
  margin_local: unknown;
  margin_base: unknown;
  delivered_currencies: unknown;
  all_currencies: unknown;
  any_currency: string | null;
  delivered_currency: string | null;
}

interface TrendRow {
  bucket: string;
  orders: unknown;
  confirmed: unknown;
  delivered: unknown;
  revenue_local: unknown;
  revenue_base: unknown;
  margin_local: unknown;
  margin_base: unknown;
  mix_processing: unknown;
  mix_delayed: unknown;
  mix_cancelled: unknown;
  mix_transit: unknown;
  mix_delivered: unknown;
  mix_returned: unknown;
  upsell_orders: unknown;
  cross_sell_orders: unknown;
}

interface MarketRow {
  country_id: number;
  currency: string | null;
  orders: unknown;
  delivered: unknown;
  returned: unknown;
  denom: unknown;
  revenue_local: unknown;
  revenue_base: unknown;
  lift_local?: unknown;
  lift_base?: unknown;
  margin_local: unknown;
  margin_base: unknown;
}

interface ProductRow {
  product_id: number;
  orders: unknown;
  delivered: unknown;
  denom: unknown;
  revenue_local: unknown;
  revenue_base: unknown;
  lift_local: unknown;
  lift_base: unknown;
  margin_local: unknown;
  margin_base: unknown;
}

/**
 * Reports → the money view (real data).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHE POLICY (doctrine §5.1)
 * ─────────────────────────────────────────────────────────────────────────────
 *   rpt:v{ver}:{sig}   the whole `report()` payload for one filter signature.
 *                      TTL 6h — the COMBINATORIAL tier: the key space is one
 *                      key per (window × date-field × markets × merchant ×
 *                      product × agent × grain) combination, unbounded, so the
 *                      TTL is doing real work reclaiming cold keys. Freshness
 *                      comes from the version bump, not the TTL.
 *   ver:reports        bumped by every order write that moves a status bucket
 *                      (transition / reset / create / import / ingest), right
 *                      beside the existing `bumpVersion(ORDER_COUNTS_NS)` — one
 *                      INCR, old keys orphan and expire, never a wildcard scan.
 *
 * These are read-heavy aggregate scans over `orders`; every one is cache-first
 * and the raw SQL only runs on a miss or with Redis down (in which case
 * `getOrLoad` runs the loader directly and we log it).
 *
 * SCOPE: the resolver decides. A `reports.view` (staff) caller gets `merchantId`
 * as a free cross-merchant filter dimension; a `reports.viewOwn` (merchant)
 * caller has it FORCED to their own id before the filter ever reaches here, so
 * this service treats `merchantId` the same either way — it just filters.
 */
@Injectable()
export class ReportsService {
  private static readonly TTL = 6 * 60 * 60;
  static readonly NS = 'reports';
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  async report(input: ReportFilterInput): Promise<ReportPayloadModel> {
    const window: ReportWindow = {
      from: parseWindowBound(input.from, false),
      to: parseWindowBound(input.to, true),
    };
    if (!(window.from < window.to)) {
      // Degrade to a one-day window rather than 500 on a reversed range.
      window.to = new Date(window.from.getTime() + 86_400_000);
    }
    const grain: ReportGrain =
      (input.grain as ReportGrain | undefined) ?? grainFor(window);

    const scope: ReportScope = {
      window,
      dateField: input.dateField,
      countryIds:
        input.countryIds && input.countryIds.length > 0
          ? [...input.countryIds].sort((a, b) => a - b)
          : undefined,
      merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
      agencyScope: input.agencyScope,
      agentId: input.agentId ? BigInt(input.agentId) : undefined,
      productId: input.productId ? BigInt(input.productId) : undefined,
      orderTypes: mergeOrderTypes(input.type, input.types),
    };

    const sig = createHash('sha1')
      .update(
        JSON.stringify({
          f: window.from.getTime(),
          t: window.to.getTime(),
          df: input.dateField,
          cc: scope.countryIds ?? null,
          m: scope.merchantId?.toString() ?? null,
          ag: scope.agencyScope?.token ?? null,
          p: scope.productId?.toString() ?? null,
          a: scope.agentId?.toString() ?? null,
          ot: scope.orderTypes ?? null,
          g: grain,
        }),
      )
      .digest('hex');

    const ver = await this.cache.version(ReportsService.NS);
    return this.cache.getOrLoad(
      `rpt2:v${ver}:${sig}`,
      ReportsService.TTL,
      () => this.build(scope, grain),
    );
  }

  /** Called by the order write paths (beside `bumpVersion(ORDER_COUNTS_NS)`). */
  async invalidate(): Promise<void> {
    await this.cache.bumpVersion(ReportsService.NS);
  }

  // ── build ────────────────────────────────────────────────────────────────

  private async build(
    scope: ReportScope,
    grain: ReportGrain,
  ): Promise<ReportPayloadModel> {
    const prevScope: ReportScope = {
      ...scope,
      window: previousWindow(scope.window),
    };

    const [summary, prevSummary, trend, markets, perf, products] =
      await Promise.all([
        this.querySummary(scope),
        this.querySummary(prevScope),
        this.queryTrend(scope, grain),
        this.queryMarketRevenue(scope),
        this.queryMarketPerformance(scope),
        this.queryTopProducts(scope),
      ]);

    // Currency choice is resolved ONCE from the current window and applied to
    // every figure — prev window and breakdowns included — so a card and its
    // delta are never in two different units.
    const deliveredCurrencies = num(summary.delivered_currencies);
    const allCurrencies = num(summary.all_currencies);
    const converted =
      deliveredCurrencies >= 2 || (deliveredCurrencies === 0 && allCurrencies >= 2);
    const displayCurrency = converted
      ? 'USD'
      : (summary.delivered_currency ?? summary.any_currency ?? 'USD');

    const pick = (local: unknown, base: unknown): string =>
      money(converted ? base : local);

    // Country label lookup for the two breakdowns. Raw SQL hands integer
    // columns back as BigInt (mariadb driver); the Prisma `Int` filters and the
    // GraphQL `Int` fields both reject those, so coerce at the boundary.
    const countryIds = [
      ...new Set([
        ...markets.map((m) => int(m.country_id)),
        ...perf.map((p) => int(p.country_id)),
      ]),
    ];
    const countries = await this.countryLabels(countryIds);

    // Display currency SYMBOL — the app shows the glyph (ر.س, DH, ₺…), never the
    // ISO code, and the source of truth is `country.currencySymbol`, the same
    // column orders / catalog / landing already render. Falls back to the code
    // when a currency has no symbol on file.
    const displayCurrencySymbol = converted
      ? '$'
      : ((await this.currencySymbolFor(displayCurrency)) ?? displayCurrency);

    const productInfo = await this.productInfo(
      products.map((p) => int(p.product_id)),
    );

    // Bucketed trend, gap-filled against the grid so the chart x-axis is
    // continuous and the card mini-charts sum to their headline.
    const byBucket = new Map(trend.map((r) => [r.bucket, r]));
    const trendOut = bucketGrid(scope.window, grain).map(({ key, label }) => {
      const r = byBucket.get(key);
      return {
        key,
        label,
        orders: num(r?.orders),
        confirmed: num(r?.confirmed),
        delivered: num(r?.delivered),
        revenue: pick(r?.revenue_local, r?.revenue_base),
        marginProfit: pick(r?.margin_local, r?.margin_base),
        mixProcessing: num(r?.mix_processing),
        mixDelayed: num(r?.mix_delayed),
        mixCancelled: num(r?.mix_cancelled),
        mixInTransit: num(r?.mix_transit),
        mixDelivered: num(r?.mix_delivered),
        mixReturned: num(r?.mix_returned),
        // % of this bucket's orders carrying at least one up-sell / cross-sell
        // line — the frontend divides by `orders`, so the raw count travels
        // rather than a pre-divided rate (consistent with every other count on
        // this model).
        upsellOrders: num(r?.upsell_orders),
        crossSellOrders: num(r?.cross_sell_orders),
      };
    });

    return {
      displayCurrency,
      displayCurrencySymbol,
      converted,
      grain: grain as ReportGrainGql,
      summary: {
        revenue: pick(summary.revenue_local, summary.revenue_base),
        revenuePrev: pick(prevSummary.revenue_local, prevSummary.revenue_base),
        revenueLift: pick(summary.lift_local, summary.lift_base),
        orders: num(summary.orders),
        ordersPrev: num(prevSummary.orders),
        delivered: num(summary.delivered),
        deliveredPrev: num(prevSummary.delivered),
        marginProfit: pick(summary.margin_local, summary.margin_base),
        marginProfitPrev: pick(
          prevSummary.margin_local,
          prevSummary.margin_base,
        ),
      },
      trend: trendOut,
      revenueByMarket: markets
        .map((m) => {
          const cid = int(m.country_id);
          const c = countries.get(cid);
          return {
            countryId: cid,
            name: c?.name ?? `#${cid}`,
            code: c?.code ?? '',
            currency: m.currency ?? displayCurrency,
            currencySymbol: c?.currencySymbol ?? m.currency ?? displayCurrency,
            revenueLocal: money(m.revenue_local),
            revenueBase: money(m.revenue_base),
          };
        })
        .sort((a, b) => Number(b.revenueBase) - Number(a.revenueBase)),
      marketPerformance: perf.map((p) => {
        const cid = int(p.country_id);
        const c = countries.get(cid);
        const denom = num(p.denom);
        const delivered = num(p.delivered);
        const returned = num(p.returned);
        return {
          countryId: cid,
          name: c?.name ?? `#${cid}`,
          code: c?.code ?? '',
          currency: p.currency ?? displayCurrency,
          currencySymbol: c?.currencySymbol ?? p.currency ?? displayCurrency,
          orders: num(p.orders),
          delivered,
          deliveryRate: denom > 0 ? delivered / denom : 0,
          rtoRate: denom > 0 ? returned / denom : 0,
          revenue: pick(p.revenue_local, p.revenue_base),
          revenueLift: pick(p.lift_local, p.lift_base),
          marginProfit: pick(p.margin_local, p.margin_base),
        };
      }),
      topProducts: products.map((p) => {
        const pid = int(p.product_id);
        const denom = num(p.denom);
        const delivered = num(p.delivered);
        const info = productInfo.get(pid);
        return {
          productId: String(pid),
          name: info?.title ?? `#${pid}`,
          thumbnail: info?.thumbnail ?? null,
          category: info?.category ?? null,
          slug: info?.slug ?? null,
          storefront: info?.storefront ?? null,
          orders: num(p.orders),
          delivered,
          deliveryRate: denom > 0 ? delivered / denom : 0,
          revenue: pick(p.revenue_local, p.revenue_base),
          revenueLift: pick(p.lift_local, p.lift_base),
          marginProfit: pick(p.margin_local, p.margin_base),
        };
      }),
    };
  }

  // ── queries ──────────────────────────────────────────────────────────────

  private async querySummary(scope: ReportScope): Promise<SummaryRow> {
    const rows = await this.db.$queryRaw<SummaryRow[]>(Prisma.sql`
      SELECT
        COUNT(*)                                                             AS orders,
        SUM(o.status = 'delivered')                                          AS delivered,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(CASE WHEN o.status = 'delivered' THEN ${LIFT_LOCAL_EXPR} ELSE 0 END) AS lift_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${LIFT_BASE_EXPR}  ELSE 0 END) AS lift_base,
        SUM(${MARGIN_LOCAL_EXPR}) AS margin_local,
        SUM(${MARGIN_BASE_EXPR}) AS margin_base,
        COUNT(DISTINCT CASE WHEN o.status = 'delivered' THEN o.currency_code END)   AS delivered_currencies,
        COUNT(DISTINCT o.currency_code)                                      AS all_currencies,
        MAX(o.currency_code)                                                 AS any_currency,
        MAX(CASE WHEN o.status = 'delivered' THEN o.currency_code END)       AS delivered_currency
      FROM orders o
      ${ORDER_FEES_JOIN}
      WHERE ${scopeWhere(scope)}
    `);
    return rows[0];
  }

  private async queryTrend(
    scope: ReportScope,
    grain: ReportGrain,
  ): Promise<TrendRow[]> {
    const dcol = Prisma.raw(`o.\`${dateColumn(scope.dateField)}\``);
    const mask = Prisma.raw(`'${grainSql(grain).format}'`);
    return this.db.$queryRaw<TrendRow[]>(Prisma.sql`
      SELECT
        DATE_FORMAT(${dcol}, ${mask})                       AS bucket,
        COUNT(*)                                            AS orders,
        SUM(${CONFIRMED_TREND_IN})                          AS confirmed,
        SUM(o.status = 'delivered')                         AS delivered,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(${MARGIN_LOCAL_EXPR}) AS margin_local,
        SUM(${MARGIN_BASE_EXPR}) AS margin_base,
        SUM(o.status IN ('processing','no_answer'))         AS mix_processing,
        SUM(o.status = 'delayed')                           AS mix_delayed,
        SUM(o.status = 'cancelled')                         AS mix_cancelled,
        SUM(o.status IN ('confirmed','wfd','dip'))          AS mix_transit,
        SUM(o.status = 'delivered')                         AS mix_delivered,
        SUM(o.status = 'returned')                          AS mix_returned,
        COUNT(DISTINCT CASE WHEN EXISTS (
          SELECT 1 FROM order_items oiu
           WHERE oiu.order_id = o.id AND oiu.kind = 'up_sell'
        ) THEN o.id END)                                    AS upsell_orders,
        COUNT(DISTINCT CASE WHEN EXISTS (
          SELECT 1 FROM order_items oic
           WHERE oic.order_id = o.id AND oic.kind = 'cross_sell'
        ) THEN o.id END)                                    AS cross_sell_orders
      FROM orders o
      ${ORDER_FEES_JOIN}
      WHERE ${scopeWhere(scope)}
      GROUP BY bucket
    `);
  }

  private async queryMarketRevenue(scope: ReportScope): Promise<MarketRow[]> {
    return this.db.$queryRaw<MarketRow[]>(Prisma.sql`
      SELECT
        o.country_id                                        AS country_id,
        MAX(o.currency_code)                                AS currency,
        COUNT(*)                                            AS orders,
        SUM(o.status = 'delivered')                         AS delivered,
        SUM(o.status = 'returned')                          AS returned,
        SUM(${SHIPPED_IN})                         AS denom,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        0 AS margin_local, 0 AS margin_base
      FROM orders o
      WHERE ${scopeWhere(scope)}
      GROUP BY o.country_id
      HAVING SUM(o.status = 'delivered') > 0
    `);
  }

  private async queryMarketPerformance(
    scope: ReportScope,
  ): Promise<MarketRow[]> {
    return this.db.$queryRaw<MarketRow[]>(Prisma.sql`
      SELECT
        o.country_id                                        AS country_id,
        MAX(o.currency_code)                                AS currency,
        COUNT(*)                                            AS orders,
        SUM(o.status = 'delivered')                         AS delivered,
        SUM(o.status = 'returned')                          AS returned,
        SUM(${SHIPPED_IN})                         AS denom,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(CASE WHEN o.status = 'delivered' THEN ${LIFT_LOCAL_EXPR} ELSE 0 END) AS lift_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${LIFT_BASE_EXPR}  ELSE 0 END) AS lift_base,
        SUM(${MARGIN_LOCAL_EXPR}) AS margin_local,
        SUM(${MARGIN_BASE_EXPR}) AS margin_base
      FROM orders o
      ${ORDER_FEES_JOIN}
      WHERE ${scopeWhere(scope)}
      GROUP BY o.country_id
      ORDER BY revenue_base DESC
    `);
  }

  private async queryTopProducts(scope: ReportScope): Promise<ProductRow[]> {
    return this.db.$queryRaw<ProductRow[]>(Prisma.sql`
      SELECT
        oi.product_id                                       AS product_id,
        COUNT(DISTINCT o.id)                                AS orders,
        COUNT(DISTINCT CASE WHEN o.status = 'delivered' THEN o.id END) AS delivered,
        COUNT(DISTINCT CASE WHEN ${SHIPPED_IN} THEN o.id END) AS denom,
        SUM(oi.w * CASE WHEN o.status = 'delivered' THEN ${REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(oi.w * CASE WHEN o.status = 'delivered' THEN ${REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(oi.w * CASE WHEN o.status = 'delivered' THEN ${LIFT_LOCAL_EXPR} ELSE 0 END) AS lift_local,
        SUM(oi.w * CASE WHEN o.status = 'delivered' THEN ${LIFT_BASE_EXPR}  ELSE 0 END) AS lift_base,
        SUM(oi.w * ${MARGIN_LOCAL_EXPR}) AS margin_local,
        SUM(oi.w * ${MARGIN_BASE_EXPR}) AS margin_base
      FROM (
        -- One row per (order, product) with that product's SHARE of the order
        -- (1 ÷ distinct products in it). An order's money is split across its
        -- products instead of being counted whole in every row, so the product
        -- rows add up to exactly the order totals (wallet / Margin profit).
        SELECT d.order_id, d.product_id, 1 / c.n AS w
          FROM (SELECT DISTINCT order_id, product_id FROM order_items) d
          JOIN (SELECT order_id, COUNT(DISTINCT product_id) AS n FROM order_items GROUP BY order_id) c
            ON c.order_id = d.order_id
      ) oi
      JOIN orders o ON o.id = oi.order_id
      ${ORDER_FEES_JOIN}
      WHERE ${scopeWhere(scope)}
      GROUP BY oi.product_id
      ORDER BY orders DESC, revenue_base DESC
      LIMIT ${TOP_PRODUCTS_LIMIT}
    `);
  }

  // ── label lookups ────────────────────────────────────────────────────────

  private async countryLabels(
    ids: number[],
  ): Promise<
    Map<number, { name: string; code: string; currencySymbol: string | null }>
  > {
    if (ids.length === 0) return new Map();
    const rows = await this.db.country.findMany({
      where: { id: { in: ids } },
      select: { id: true, nameEn: true, code: true, currencySymbol: true },
    });
    return new Map(
      rows.map((c) => [
        c.id,
        { name: c.nameEn, code: c.code, currencySymbol: c.currencySymbol },
      ]),
    );
  }

  /**
   * Symbol for an ISO currency code, read from whichever `country` row carries
   * it (the code→symbol pairing is 1:1 in this data set). One indexed lookup per
   * report build, itself cached 6h — a cold path.
   */
  private async currencySymbolFor(code: string): Promise<string | null> {
    if (!code) return null;
    const row = await this.db.country.findFirst({
      where: { currencyCode: code, currencySymbol: { not: null } },
      select: { currencySymbol: true },
    });
    return row?.currencySymbol ?? null;
  }

  private async productInfo(
    ids: number[],
  ): Promise<
    Map<
      number,
      {
        title: string;
        thumbnail: string | null;
        category: string | null;
        slug: string;
        storefront: 'public' | 'private' | null;
      }
    >
  > {
    const uniq = [...new Set(ids)];
    if (uniq.length === 0) return new Map();
    const rows = await this.db.product.findMany({
      where: { id: { in: uniq } },
      select: {
        id: true,
        titleEn: true,
        thumbnail: true,
        category: { select: { nameEn: true } },
        slug: true,
        status: true,
        availability: true,
      },
    });
    return new Map(
      rows.map((p) => [
        p.id,
        {
          title: p.titleEn,
          thumbnail: p.thumbnail ?? null,
          category: p.category?.nameEn ?? null,
          slug: p.slug,
          // Same rule as the /products "View" action: only an approved product
          // has a storefront page; hidden ones open the unlisted private link.
          storefront:
            p.status !== 'accepted_admin'
              ? null
              : p.availability
                ? 'public'
                : 'private',
        },
      ]),
    );
  }
}
