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
var AgentsPerformanceService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentsPerformanceService = void 0;
const order_status_1 = require("../orders/order-status");
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const public_urls_1 = require("../common/public-urls");
const reports_range_1 = require("../reports/reports.range");
const reports_sql_1 = require("../reports/reports.sql");
const D = generated_1.Prisma.Decimal;
const num = (v) => Number(v ?? 0) || 0;
const money = (v) => new D((v ?? 0)).toFixed(2);
const rate = (a, b) => (b > 0 ? a / b : 0);
const EXPECTED_IN = generated_1.Prisma.raw(`o.status IN ('confirmed','wfd','dip','delivered','returned')`);
let AgentsPerformanceService = class AgentsPerformanceService {
    static { AgentsPerformanceService_1 = this; }
    db;
    cache;
    static TTL = 6 * 60 * 60;
    static NS = 'agentperf';
    logger = new common_1.Logger(AgentsPerformanceService_1.name);
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    async agentsPerformance(input) {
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
        const ver = await this.cache.version(AgentsPerformanceService_1.NS);
        return this.cache.getOrLoad(`agp4:v${ver}:${sig}`, AgentsPerformanceService_1.TTL, () => this.build(scope, grain));
    }
    async invalidate() {
        await this.cache.bumpVersion(AgentsPerformanceService_1.NS);
    }
    async build(scope, grain) {
        const prevScope = { ...scope, window: (0, reports_range_1.previousWindow)(scope.window) };
        const [orderDays, contactDays, prevOrderDays, prevContactDays] = await Promise.all([
            this.queryOrderDays(scope),
            this.queryContactDays(scope),
            this.queryOrderDays(prevScope),
            this.queryContactDays(prevScope),
        ]);
        const { displayCurrency, displayCurrencySymbol, converted } = await this.resolveCurrency(scope);
        const pick = (local, base) => (converted ? base : local);
        const cells = this.mergeCells(orderDays, contactDays);
        const prevCells = this.mergeCells(prevOrderDays, prevContactDays);
        const agentIds = [...new Set(cells.map((c) => c.agentId))];
        const people = await this.people(agentIds);
        const byAgentMap = new Map();
        for (const c of cells) {
            (byAgentMap.get(c.agentId) ?? byAgentMap.set(c.agentId, []).get(c.agentId)).push(c);
        }
        const byAgent = [...byAgentMap.entries()]
            .map(([agentId, rows]) => {
            const t = this.sumCells(rows);
            const p = people.get(agentId);
            const name = p
                ? `${p.first_name} ${p.last_name}`.trim() || p.username
                : `#${agentId}`;
            return {
                agentId,
                name,
                username: p?.username ?? `user-${agentId}`,
                avatar: (0, public_urls_1.absoluteMediaUrl)(p?.avatar),
                daysActive: new Set(rows.map((r) => r.bucket)).size,
                orders: t.orders,
                handled: t.handled,
                confirmed: t.confirmed,
                confirmDenom: t.confirmDenom,
                confirmRate: rate(t.confirmed, t.confirmDenom),
                delivered: t.delivered,
                deliveryDenom: t.shipDenom,
                deliveryRate: rate(t.delivered, t.shipDenom),
                answered: t.answered,
                noAnswer: t.noAnswer,
                answerRate: rate(t.answered, t.answered + t.noAnswer),
                hold: t.hold,
                delayed: t.delayed,
                cancelled: t.cancelled,
                returned: t.returned,
                expectedRevenue: money(pick(t.expectedLocal, t.expectedBase)),
                expectedLift: money(pick(t.expLiftLocal, t.expLiftBase)),
                sales: money(pick(t.revenueLocal, t.revenueBase)),
                salesLift: money(pick(t.salesLiftLocal, t.salesLiftBase)),
            };
        })
            .sort((a, b) => b.confirmed - a.confirmed);
        const byDateMap = new Map();
        for (const c of cells) {
            (byDateMap.get(c.bucket) ?? byDateMap.set(c.bucket, []).get(c.bucket)).push(c);
        }
        const byDate = [...byDateMap.entries()]
            .map(([date, rows]) => {
            const t = this.sumCells(rows);
            return {
                date,
                activeAgents: new Set(rows.map((r) => r.agentId)).size,
                orders: t.orders,
                handled: t.handled,
                confirmed: t.confirmed,
                confirmDenom: t.confirmDenom,
                confirmRate: rate(t.confirmed, t.confirmDenom),
                delivered: t.delivered,
                deliveryDenom: t.shipDenom,
                deliveryRate: rate(t.delivered, t.shipDenom),
                answered: t.answered,
                noAnswer: t.noAnswer,
                answerRate: rate(t.answered, t.answered + t.noAnswer),
                hold: t.hold,
                delayed: t.delayed,
                cancelled: t.cancelled,
                returned: t.returned,
                expectedRevenue: money(pick(t.expectedLocal, t.expectedBase)),
                expectedLift: money(pick(t.expLiftLocal, t.expLiftBase)),
                sales: money(pick(t.revenueLocal, t.revenueBase)),
                salesLift: money(pick(t.salesLiftLocal, t.salesLiftBase)),
            };
        })
            .sort((a, b) => (a.date < b.date ? 1 : -1));
        const detail = cells
            .map((c) => {
            const p = people.get(c.agentId);
            const name = p
                ? `${p.first_name} ${p.last_name}`.trim() || p.username
                : `#${c.agentId}`;
            return {
                date: c.bucket,
                agentId: c.agentId,
                name,
                username: p?.username ?? `user-${c.agentId}`,
                avatar: (0, public_urls_1.absoluteMediaUrl)(p?.avatar),
                orders: c.orders,
                handled: c.handled,
                confirmed: c.confirmed,
                confirmDenom: c.confirmDenom,
                confirmRate: rate(c.confirmed, c.confirmDenom),
                delivered: c.delivered,
                deliveryDenom: c.shipDenom,
                deliveryRate: rate(c.delivered, c.shipDenom),
                answered: c.answered,
                noAnswer: c.noAnswer,
                answerRate: rate(c.answered, c.answered + c.noAnswer),
                hold: c.hold,
                delayed: c.delayed,
                cancelled: c.cancelled,
                returned: c.returned,
                expectedRevenue: money(pick(c.expectedLocal, c.expectedBase)),
                expectedLift: money(pick(c.expLiftLocal, c.expLiftBase)),
                sales: money(pick(c.revenueLocal, c.revenueBase)),
                salesLift: money(pick(c.salesLiftLocal, c.salesLiftBase)),
            };
        })
            .sort((a, b) => (a.date < b.date ? 1 : -1));
        const bucketOf = (c) => grainBucketFromDay(c.bucket, grain);
        const byBucket = new Map();
        for (const c of cells) {
            const k = bucketOf(c);
            (byBucket.get(k) ?? byBucket.set(k, []).get(k)).push(c);
        }
        const trend = (0, reports_range_1.bucketGrid)(scope.window, grain).map(({ key, label }) => {
            const rows = byBucket.get(key) ?? [];
            const t = this.sumCells(rows);
            return {
                key,
                label,
                activeAgents: new Set(rows.map((r) => r.agentId)).size,
                handled: t.handled,
                confirmed: t.confirmed,
                confirmDenom: t.confirmDenom,
                delivered: t.delivered,
                deliveryDenom: t.shipDenom,
                answered: t.answered,
                noAnswer: t.noAnswer,
                revenue: money(pick(t.revenueLocal, t.revenueBase)),
            };
        });
        const cur = this.sumCells(cells);
        const prev = this.sumCells(prevCells);
        const curActive = new Set(cells.map((c) => c.agentId)).size;
        const prevActive = new Set(prevCells.map((c) => c.agentId)).size;
        return {
            displayCurrency,
            displayCurrencySymbol,
            converted,
            grain,
            summary: {
                activeAgents: curActive,
                activeAgentsPrev: prevActive,
                handled: cur.handled,
                confirmed: cur.confirmed,
                confirmDenom: cur.confirmDenom,
                confirmRate: rate(cur.confirmed, cur.confirmDenom),
                confirmRatePrev: rate(prev.confirmed, prev.confirmDenom),
                delivered: cur.delivered,
                deliveryDenom: cur.shipDenom,
                deliveryRate: rate(cur.delivered, cur.shipDenom),
                deliveryRatePrev: rate(prev.delivered, prev.shipDenom),
                answered: cur.answered,
                noAnswer: cur.noAnswer,
                answerRate: rate(cur.answered, cur.answered + cur.noAnswer),
                answerRatePrev: rate(prev.answered, prev.answered + prev.noAnswer),
                revenue: money(pick(cur.revenueLocal, cur.revenueBase)),
                revenuePrev: money(pick(prev.revenueLocal, prev.revenueBase)),
                revenueLift: money(pick(cur.salesLiftLocal, cur.salesLiftBase)),
            },
            trend,
            byAgent,
            byDate,
            detail,
        };
    }
    sumCells(rows) {
        return rows.reduce((a, c) => {
            a.orders += c.orders;
            a.handled += c.handled;
            a.confirmed += c.confirmed;
            a.confirmDenom += c.confirmDenom;
            a.delivered += c.delivered;
            a.shipDenom += c.shipDenom;
            a.revenueLocal += c.revenueLocal;
            a.revenueBase += c.revenueBase;
            a.expectedLocal += c.expectedLocal;
            a.expectedBase += c.expectedBase;
            a.expLiftLocal += c.expLiftLocal;
            a.expLiftBase += c.expLiftBase;
            a.salesLiftLocal += c.salesLiftLocal;
            a.salesLiftBase += c.salesLiftBase;
            a.hold += c.hold;
            a.delayed += c.delayed;
            a.cancelled += c.cancelled;
            a.returned += c.returned;
            a.answered += c.answered;
            a.noAnswer += c.noAnswer;
            return a;
        }, {
            orders: 0,
            handled: 0,
            confirmed: 0,
            confirmDenom: 0,
            delivered: 0,
            shipDenom: 0,
            revenueLocal: 0,
            revenueBase: 0,
            expectedLocal: 0,
            expectedBase: 0,
            expLiftLocal: 0,
            expLiftBase: 0,
            salesLiftLocal: 0,
            salesLiftBase: 0,
            hold: 0,
            delayed: 0,
            cancelled: 0,
            returned: 0,
            answered: 0,
            noAnswer: 0,
        });
    }
    mergeCells(orderDays, contactDays) {
        const byKey = new Map();
        const keyOf = (bucket, agentId) => `${bucket}|${agentId}`;
        for (const r of orderDays) {
            const agentId = String(r.agent_id);
            if (!agentId || agentId === 'null')
                continue;
            const key = keyOf(r.bucket, agentId);
            byKey.set(key, {
                key,
                bucket: r.bucket,
                agentId,
                orders: num(r.orders),
                handled: num(r.handled),
                confirmed: num(r.confirmed),
                confirmDenom: num(r.confirm_denom),
                delivered: num(r.delivered),
                shipDenom: num(r.ship_denom),
                revenueLocal: Number(new D((r.revenue_local ?? 0))),
                revenueBase: Number(new D((r.revenue_base ?? 0))),
                expectedLocal: Number(new D((r.expected_local ?? 0))),
                expectedBase: Number(new D((r.expected_base ?? 0))),
                expLiftLocal: Number(new D((r.expected_lift_local ?? 0))),
                expLiftBase: Number(new D((r.expected_lift_base ?? 0))),
                salesLiftLocal: Number(new D((r.sales_lift_local ?? 0))),
                salesLiftBase: Number(new D((r.sales_lift_base ?? 0))),
                hold: num(r.hold),
                delayed: num(r.delayed_n),
                cancelled: num(r.cancelled),
                returned: num(r.returned),
                answered: 0,
                noAnswer: 0,
            });
        }
        for (const r of contactDays) {
            const agentId = String(r.agent_id);
            if (!agentId || agentId === 'null')
                continue;
            const key = keyOf(r.bucket, agentId);
            const existing = byKey.get(key);
            if (existing) {
                existing.answered = num(r.answered);
                existing.noAnswer = num(r.no_answer);
            }
            else {
                byKey.set(key, {
                    key,
                    bucket: r.bucket,
                    agentId,
                    orders: 0,
                    handled: 0,
                    confirmed: 0,
                    confirmDenom: 0,
                    delivered: 0,
                    shipDenom: 0,
                    revenueLocal: 0,
                    revenueBase: 0,
                    expectedLocal: 0,
                    expectedBase: 0,
                    expLiftLocal: 0,
                    expLiftBase: 0,
                    salesLiftLocal: 0,
                    salesLiftBase: 0,
                    hold: 0,
                    delayed: 0,
                    cancelled: 0,
                    returned: 0,
                    answered: num(r.answered),
                    noAnswer: num(r.no_answer),
                });
            }
        }
        return [...byKey.values()];
    }
    async people(ids) {
        if (ids.length === 0)
            return new Map();
        const rows = await this.db.users.findMany({
            where: { id: { in: ids.map((i) => BigInt(i)) } },
            select: { id: true, first_name: true, last_name: true, username: true, avatar: true },
        });
        return new Map(rows.map((u) => [String(u.id), u]));
    }
    async resolveCurrency(scope) {
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        COUNT(DISTINCT CASE WHEN o.status = 'delivered' THEN o.currency_code END) AS delivered_currencies,
        COUNT(DISTINCT o.currency_code)                                     AS all_currencies,
        MAX(o.currency_code)                                                AS any_currency,
        MAX(CASE WHEN o.status = 'delivered' THEN o.currency_code END)      AS delivered_currency
      FROM orders o
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)} AND o.agent_id IS NOT NULL
    `);
        const r = rows[0];
        const deliveredCurrencies = num(r?.delivered_currencies);
        const allCurrencies = num(r?.all_currencies);
        const converted = deliveredCurrencies >= 2 || (deliveredCurrencies === 0 && allCurrencies >= 2);
        const displayCurrency = converted
            ? 'USD'
            : (r?.delivered_currency ?? r?.any_currency ?? 'USD');
        const displayCurrencySymbol = converted
            ? '$'
            : ((await this.currencySymbolFor(displayCurrency)) ?? displayCurrency);
        return { displayCurrency, displayCurrencySymbol, converted };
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
    async queryOrderDays(scope) {
        const dcol = generated_1.Prisma.raw(`o.\`${(0, reports_sql_1.dateColumn)(scope.dateField)}\``);
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        DATE_FORMAT(${dcol}, '%Y-%m-%d')                AS bucket,
        o.agent_id                                       AS agent_id,
        COUNT(*)                                         AS orders,
        SUM(o.status <> 'pending')                       AS handled,
        SUM(${reports_sql_1.DENOM_IN})                                 AS confirmed,
        SUM(${reports_sql_1.CONFIRMATION_ELIGIBLE})                    AS confirm_denom,
        SUM(o.status = 'delivered')                      AS delivered,
        SUM(${reports_sql_1.SHIPPED_IN})                                AS ship_denom,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS expected_local,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS expected_base,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.LIFT_LOCAL_EXPR} ELSE 0 END) AS expected_lift_local,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.LIFT_BASE_EXPR}  ELSE 0 END) AS expected_lift_base,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_LOCAL_EXPR} ELSE 0 END) AS sales_lift_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_BASE_EXPR}  ELSE 0 END) AS sales_lift_base,
        SUM(o.status IN ('pending','processing','no_answer')) AS hold,
        SUM(o.status = 'delayed')                        AS delayed_n,
        SUM(o.status IN ('cancelled','duplicated'))      AS cancelled,
        SUM(o.status = 'returned')                       AS returned
      FROM orders o
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)} AND o.agent_id IS NOT NULL
      GROUP BY bucket, o.agent_id
    `);
    }
    async queryContactDays(scope) {
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        DATE_FORMAT(oc.occurred_at, '%Y-%m-%d')          AS bucket,
        oc.agent_id                                      AS agent_id,
        SUM(oc.result = 'answered')                      AS answered,
        SUM(oc.result = 'no_answer')                     AS no_answer
      FROM order_contacts oc
      JOIN orders o ON o.id = oc.order_id
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)} AND oc.agent_id IS NOT NULL
      GROUP BY bucket, oc.agent_id
    `);
    }
};
exports.AgentsPerformanceService = AgentsPerformanceService;
exports.AgentsPerformanceService = AgentsPerformanceService = AgentsPerformanceService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], AgentsPerformanceService);
function grainBucketFromDay(day, grain) {
    if (grain === 'day')
        return day;
    const d = new Date(`${day}T00:00:00Z`);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    if (grain === 'month')
        return `${y}-${String(m + 1).padStart(2, '0')}`;
    if (grain === 'year')
        return `${y}`;
    const t = new Date(Date.UTC(y, m, d.getUTCDate()));
    const dow = (t.getUTCDay() + 6) % 7;
    t.setUTCDate(t.getUTCDate() - dow + 3);
    const firstThursday = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
    const week = 1 +
        Math.round(((t.getTime() - firstThursday.getTime()) / 86_400_000 -
            3 +
            ((firstThursday.getUTCDay() + 6) % 7)) /
            7);
    return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
//# sourceMappingURL=agents-performance.service.js.map