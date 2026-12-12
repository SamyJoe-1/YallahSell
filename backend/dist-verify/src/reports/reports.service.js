"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var ReportsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportsService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const order_status_1 = require("../orders/order-status");
const reports_range_1 = require("./reports.range");
const reports_sql_1 = require("./reports.sql");
const D = generated_1.Prisma.Decimal;
const num = (v) => Number(v ?? 0) || 0;
const int = (v) => Number(v ?? 0);
const dec = (v) => new D((v ?? 0));
const money = (v) => dec(v).toFixed(2);
const TOP_PRODUCTS_LIMIT = 50;
let ReportsService = class ReportsService {
    static { ReportsService_1 = this; }
    db;
    cache;
    static TTL = 6 * 60 * 60;
    static NS = 'reports';
    logger = new common_1.Logger(ReportsService_1.name);
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    async report(input) {
        const window = {
            from: (0, reports_range_1.parseWindowBound)(input.from, false),
            to: (0, reports_range_1.parseWindowBound)(input.to, true),
        };
        if (!(window.from < window.to)) {
            window.to = new Date(window.from.getTime() + 86_400_000);
        }
        const grain = input.grain ?? (0, reports_range_1.grainFor)(window);
        const scope = {
            window,
            dateField: input.dateField,
            countryIds: input.countryIds && input.countryIds.length > 0
                ? [...input.countryIds].sort((a, b) => a - b)
                : undefined,
            merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
            agencyScope: input.agencyScope,
            agentId: input.agentId ? BigInt(input.agentId) : undefined,
            productId: input.productId ? BigInt(input.productId) : undefined,
            orderTypes: (0, order_status_1.mergeOrderTypes)(input.type, input.types),
        };
        const sig = (0, node_crypto_1.createHash)('sha1')
            .update(JSON.stringify({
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
        }))
            .digest('hex');
        const ver = await this.cache.version(ReportsService_1.NS);
        return this.cache.getOrLoad(`rpt2:v${ver}:${sig}`, ReportsService_1.TTL, () => this.build(scope, grain));
    }
    async invalidate() {
        await this.cache.bumpVersion(ReportsService_1.NS);
    }
    async build(scope, grain) {
        const prevScope = {
            ...scope,
            window: (0, reports_range_1.previousWindow)(scope.window),
        };
        const [summary, prevSummary, trend, markets, perf, products] = await Promise.all([
            this.querySummary(scope),
            this.querySummary(prevScope),
            this.queryTrend(scope, grain),
            this.queryMarketRevenue(scope),
            this.queryMarketPerformance(scope),
            this.queryTopProducts(scope),
        ]);
        const deliveredCurrencies = num(summary.delivered_currencies);
        const allCurrencies = num(summary.all_currencies);
        const converted = deliveredCurrencies >= 2 || (deliveredCurrencies === 0 && allCurrencies >= 2);
        const displayCurrency = converted
            ? 'USD'
            : (summary.delivered_currency ?? summary.any_currency ?? 'USD');
        const pick = (local, base) => money(converted ? base : local);
        const countryIds = [
            ...new Set([
                ...markets.map((m) => int(m.country_id)),
                ...perf.map((p) => int(p.country_id)),
            ]),
        ];
        const countries = await this.countryLabels(countryIds);
        const displayCurrencySymbol = converted
            ? '$'
            : ((await this.currencySymbolFor(displayCurrency)) ?? displayCurrency);
        const productInfo = await this.productInfo(products.map((p) => int(p.product_id)));
        const byBucket = new Map(trend.map((r) => [r.bucket, r]));
        const trendOut = (0, reports_range_1.bucketGrid)(scope.window, grain).map(({ key, label }) => {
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
                upsellOrders: num(r?.upsell_orders),
                crossSellOrders: num(r?.cross_sell_orders),
            };
        });
        return {
            displayCurrency,
            displayCurrencySymbol,
            converted,
            grain: grain,
            summary: {
                revenue: pick(summary.revenue_local, summary.revenue_base),
                revenuePrev: pick(prevSummary.revenue_local, prevSummary.revenue_base),
                revenueLift: pick(summary.lift_local, summary.lift_base),
                orders: num(summary.orders),
                ordersPrev: num(prevSummary.orders),
                delivered: num(summary.delivered),
                deliveredPrev: num(prevSummary.delivered),
                marginProfit: pick(summary.margin_local, summary.margin_base),
                marginProfitPrev: pick(prevSummary.margin_local, prevSummary.margin_base),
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
    async querySummary(scope) {
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        COUNT(*)                                                             AS orders,
        SUM(o.status = 'delivered')                                          AS delivered,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_LOCAL_EXPR} ELSE 0 END) AS lift_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_BASE_EXPR}  ELSE 0 END) AS lift_base,
        SUM(${reports_sql_1.MARGIN_LOCAL_EXPR}) AS margin_local,
        SUM(${reports_sql_1.MARGIN_BASE_EXPR}) AS margin_base,
        COUNT(DISTINCT CASE WHEN o.status = 'delivered' THEN o.currency_code END)   AS delivered_currencies,
        COUNT(DISTINCT o.currency_code)                                      AS all_currencies,
        MAX(o.currency_code)                                                 AS any_currency,
        MAX(CASE WHEN o.status = 'delivered' THEN o.currency_code END)       AS delivered_currency
      FROM orders o
      ${reports_sql_1.ORDER_FEES_JOIN}
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
    `);
        return rows[0];
    }
    async queryTrend(scope, grain) {
        const dcol = generated_1.Prisma.raw(`o.\`${(0, reports_sql_1.dateColumn)(scope.dateField)}\``);
        const mask = generated_1.Prisma.raw(`'${(0, reports_range_1.grainSql)(grain).format}'`);
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        DATE_FORMAT(${dcol}, ${mask})                       AS bucket,
        COUNT(*)                                            AS orders,
        SUM(${reports_sql_1.CONFIRMED_TREND_IN})                          AS confirmed,
        SUM(o.status = 'delivered')                         AS delivered,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(${reports_sql_1.MARGIN_LOCAL_EXPR}) AS margin_local,
        SUM(${reports_sql_1.MARGIN_BASE_EXPR}) AS margin_base,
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
      ${reports_sql_1.ORDER_FEES_JOIN}
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
      GROUP BY bucket
    `);
    }
    async queryMarketRevenue(scope) {
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        o.country_id                                        AS country_id,
        MAX(o.currency_code)                                AS currency,
        COUNT(*)                                            AS orders,
        SUM(o.status = 'delivered')                         AS delivered,
        SUM(o.status = 'returned')                          AS returned,
        SUM(${reports_sql_1.SHIPPED_IN})                         AS denom,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        0 AS margin_local, 0 AS margin_base
      FROM orders o
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
      GROUP BY o.country_id
      HAVING SUM(o.status = 'delivered') > 0
    `);
    }
    async queryMarketPerformance(scope) {
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        o.country_id                                        AS country_id,
        MAX(o.currency_code)                                AS currency,
        COUNT(*)                                            AS orders,
        SUM(o.status = 'delivered')                         AS delivered,
        SUM(o.status = 'returned')                          AS returned,
        SUM(${reports_sql_1.SHIPPED_IN})                         AS denom,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_LOCAL_EXPR} ELSE 0 END) AS lift_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_BASE_EXPR}  ELSE 0 END) AS lift_base,
        SUM(${reports_sql_1.MARGIN_LOCAL_EXPR}) AS margin_local,
        SUM(${reports_sql_1.MARGIN_BASE_EXPR}) AS margin_base
      FROM orders o
      ${reports_sql_1.ORDER_FEES_JOIN}
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
      GROUP BY o.country_id
      ORDER BY revenue_base DESC
    `);
    }
    async queryTopProducts(scope) {
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        oi.product_id                                       AS product_id,
        COUNT(DISTINCT o.id)                                AS orders,
        COUNT(DISTINCT CASE WHEN o.status = 'delivered' THEN o.id END) AS delivered,
        COUNT(DISTINCT CASE WHEN ${reports_sql_1.SHIPPED_IN} THEN o.id END) AS denom,
        SUM(oi.w * CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(oi.w * CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(oi.w * CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_LOCAL_EXPR} ELSE 0 END) AS lift_local,
        SUM(oi.w * CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_BASE_EXPR}  ELSE 0 END) AS lift_base,
        SUM(oi.w * ${reports_sql_1.MARGIN_LOCAL_EXPR}) AS margin_local,
        SUM(oi.w * ${reports_sql_1.MARGIN_BASE_EXPR}) AS margin_base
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
      ${reports_sql_1.ORDER_FEES_JOIN}
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
      GROUP BY oi.product_id
      ORDER BY orders DESC, revenue_base DESC
      LIMIT ${TOP_PRODUCTS_LIMIT}
    `);
    }
    async countryLabels(ids) {
        if (ids.length === 0)
            return new Map();
        const rows = await this.db.country.findMany({
            where: { id: { in: ids } },
            select: { id: true, nameEn: true, code: true, currencySymbol: true },
        });
        return new Map(rows.map((c) => [
            c.id,
            { name: c.nameEn, code: c.code, currencySymbol: c.currencySymbol },
        ]));
    }
    async currencySymbolFor(code) {
        if (!code)
            return null;
        const row = await this.db.country.findFirst({
            where: { currencyCode: code, currencySymbol: { not: null } },
            select: { currencySymbol: true },
        });
        return row?.currencySymbol ?? null;
    }
    async productInfo(ids) {
        const uniq = [...new Set(ids)];
        if (uniq.length === 0)
            return new Map();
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
        return new Map(rows.map((p) => [
            p.id,
            {
                title: p.titleEn,
                thumbnail: p.thumbnail ?? null,
                category: p.category?.nameEn ?? null,
                slug: p.slug,
                storefront: p.status !== 'accepted_admin'
                    ? null
                    : p.availability
                        ? 'public'
                        : 'private',
            },
        ]));
    }
};
exports.ReportsService = ReportsService;
exports.ReportsService = ReportsService = ReportsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], ReportsService);
//# sourceMappingURL=reports.service.js.map