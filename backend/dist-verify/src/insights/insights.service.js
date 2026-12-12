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
var InsightsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.InsightsService = exports.STATUS_GROUPS = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const public_urls_1 = require("../common/public-urls");
const order_status_1 = require("../orders/order-status");
const reports_range_1 = require("../reports/reports.range");
const reports_sql_1 = require("../reports/reports.sql");
const D = generated_1.Prisma.Decimal;
const num = (v) => Number(v ?? 0) || 0;
const money = (v) => new D((v ?? 0)).toFixed(2);
const rate = (a, b) => (b > 0 ? a / b : 0);
const AGENT_LIMIT = 50;
const MERCHANT_LIMIT = 100;
const MASKED_NAME = '*******';
const EXPECTED_IN = generated_1.Prisma.raw(`o.status IN ('confirmed','wfd','dip','delivered','returned')`);
exports.STATUS_GROUPS = [
    {
        key: 'on_hold',
        label: 'On Hold',
        statuses: ['pending', 'processing', 'no_answer'],
        children: [
            { key: 'pending', label: 'Pending', statuses: ['pending'] },
            { key: 'processing', label: 'Processing', statuses: ['processing'] },
            { key: 'no_answer', label: 'No answer', statuses: ['no_answer'] },
        ],
    },
    { key: 'delayed', label: 'Delayed', statuses: ['delayed'] },
    { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled', 'duplicated'] },
    { key: 'confirmed', label: 'Confirmed', statuses: ['confirmed'] },
    {
        key: 'in_transit',
        label: 'In transit',
        statuses: ['wfd', 'dip'],
        children: [
            { key: 'wfd', label: 'Waiting for delivery', statuses: ['wfd'] },
            { key: 'dip', label: 'Delivery in progress', statuses: ['dip'] },
        ],
    },
    { key: 'delivered', label: 'Delivered', statuses: ['delivered'] },
    { key: 'returned', label: 'Returned', statuses: ['returned'] },
];
const holdIn = generated_1.Prisma.raw(`o.status IN (${exports.STATUS_GROUPS[0].statuses.map((x) => `'${x}'`).join(',')})`);
let InsightsService = class InsightsService {
    static { InsightsService_1 = this; }
    db;
    cache;
    static TTL = 6 * 60 * 60;
    static PRODUCT_TTL = 7 * 24 * 60 * 60;
    static NS = 'insights';
    logger = new common_1.Logger(InsightsService_1.name);
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    async insights(input, viewNames = false) {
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
        const ver = await this.cache.version(InsightsService_1.NS);
        const [payload, counts] = await Promise.all([
            this.cache.getOrLoad(`ins5:v${ver}:${sig}`, InsightsService_1.TTL, () => this.build(scope, grain)),
            this.marketplaceCounts(scope),
        ]);
        const merchants = viewNames
            ? payload.merchants
            : payload.merchants.map((m) => ({ ...m, name: MASKED_NAME }));
        return { ...payload, merchants, summary: { ...payload.summary, ...counts } };
    }
    async marketplaceCounts(scope) {
        const cver = await this.cache.version('catalog');
        const csig = (0, node_crypto_1.createHash)('sha1')
            .update(JSON.stringify({
            cc: scope.countryIds ?? null,
            p: scope.productId?.toString() ?? null,
            m: scope.merchantId?.toString() ?? null,
            ag: scope.agencyScope?.token ?? null,
        }))
            .digest('hex');
        return this.cache.getOrLoad(`ins:mp:v${cver}:${csig}`, InsightsService_1.PRODUCT_TTL, async () => {
            if (scope.merchantId != null) {
                const myProductsCount = await this.countMerchantOwnProducts(scope.merchantId);
                return { marketplaceProducts: 0, productsTotal: 0, myProductsCount };
            }
            const [marketplaceProducts, productsTotal] = await Promise.all([
                this.countMarketplaceProducts(scope),
                this.countProducts(scope),
            ]);
            return { marketplaceProducts, productsTotal, myProductsCount: null };
        });
    }
    async countMerchantOwnProducts(merchantId) {
        const [touched, own] = await Promise.all([
            this.db.myProductsSku.findMany({
                where: { merchantId },
                select: { productId: true },
                distinct: ['productId'],
            }),
            this.db.productSku.findMany({
                where: { merchantId, saleType: 'wholesale', deletedAt: null },
                select: { productId: true },
                distinct: ['productId'],
            }),
        ]);
        return new Set([
            ...touched.map((r) => r.productId),
            ...own.map((r) => r.productId),
        ]).size;
    }
    async invalidate() {
        await this.cache.bumpVersion(InsightsService_1.NS);
    }
    async build(scope, grain) {
        const prevScope = {
            ...scope,
            window: (0, reports_range_1.previousWindow)(scope.window),
        };
        const [core, prevCore, statuses, trend, contactsTrend, contacts, prevContacts, agentOrders, agentCalls, callLoad, merchantRows,] = await Promise.all([
            this.queryCore(scope),
            this.queryCore(prevScope),
            this.queryStatusCounts(scope),
            this.queryTrend(scope, grain),
            this.queryContactsTrend(scope, grain),
            this.queryContacts(scope),
            this.queryContacts(prevScope),
            this.queryAgentOrders(scope),
            this.queryAgentCalls(scope),
            this.queryCallLoad(scope),
            this.queryMerchants(scope),
        ]);
        const deliveredCurrencies = num(core.delivered_currencies);
        const allCurrencies = num(core.all_currencies);
        const converted = deliveredCurrencies >= 2 ||
            (deliveredCurrencies === 0 && allCurrencies >= 2);
        const displayCurrency = converted
            ? 'USD'
            : (core.delivered_currency ?? core.any_currency ?? 'USD');
        const displayCurrencySymbol = converted
            ? '$'
            : ((await this.currencySymbolFor(displayCurrency)) ?? displayCurrency);
        const pick = (local, base) => money(converted ? base : local);
        const handled = num(core.handled);
        const handledPrev = num(prevCore.handled);
        const delivered = num(core.delivered);
        const returned = num(core.returned);
        const shipDenom = num(core.ship_denom);
        const shipDenomPrev = num(prevCore.ship_denom);
        const confirmDenom = num(core.confirm_denom);
        const calls = this.foldContacts(contacts);
        const prevCalls = this.foldContacts(prevContacts);
        const byStatus = new Map(statuses.map((r) => [r.status, num(r.c)]));
        const totalOrders = num(core.orders);
        const statusGroups = exports.STATUS_GROUPS.map((g) => {
            const sum = (sts) => sts.reduce((a, s) => a + (byStatus.get(s) ?? 0), 0);
            const count = sum(g.statuses);
            return {
                key: g.key,
                label: g.label,
                statuses: [...g.statuses],
                count,
                share: rate(count, totalOrders),
                children: (g.children ?? []).map((c) => {
                    const cc = sum(c.statuses);
                    return {
                        key: c.key,
                        label: c.label,
                        statuses: [...c.statuses],
                        count: cc,
                        share: rate(cc, count),
                    };
                }),
            };
        });
        const byBucket = new Map(trend.map((r) => [r.bucket, r]));
        const callsByBucket = new Map(contactsTrend.map((r) => [r.bucket, num(r.c)]));
        const trendOut = (0, reports_range_1.bucketGrid)(scope.window, grain).map(({ key, label }) => {
            const r = byBucket.get(key);
            return {
                key,
                label,
                orders: num(r?.orders),
                handled: num(r?.handled),
                confirmed: num(r?.confirmed),
                confirmDenom: num(r?.confirm_denom),
                delivered: num(r?.delivered),
                returned: num(r?.returned),
                deliveryDenom: num(r?.ship_denom),
                inTransit: num(r?.in_transit),
                calls: callsByBucket.get(key) ?? 0,
            };
        });
        const agents = await this.buildAgents(agentOrders, agentCalls, pick);
        const merchants = await this.buildMerchants(merchantRows, pick);
        return {
            displayCurrency,
            displayCurrencySymbol,
            converted,
            grain,
            summary: {
                marketplaceProducts: 0,
                productsTotal: 0,
                handled,
                handledPrev,
                deliveryDenom: shipDenom,
                delivered,
                deliveryRate: rate(delivered, shipDenom),
                deliveryRatePrev: rate(num(prevCore.delivered), shipDenomPrev),
                returned,
                returnRate: rate(returned, shipDenom),
                returnRatePrev: rate(num(prevCore.returned), shipDenomPrev),
                calls: calls.total,
                callsPrev: prevCalls.total,
                callsPhone: calls.phone,
                callsWhatsapp: calls.whatsapp,
                callsEmail: calls.email,
                confirmDenom,
                confirmationRate: rate(num(core.confirmed), confirmDenom),
                answerRate: rate(calls.answered, calls.answered + calls.noAnswer),
                answered: calls.answered,
                noAnswer: calls.noAnswer,
                sent: calls.sent,
                pending: num(core.pending),
            },
            trend: trendOut,
            statusGroups,
            agents,
            merchants,
            callLoad: callLoad.map((r) => ({
                weekday: num(r.weekday),
                hour: num(r.hour),
                calls: num(r.c),
                answered: num(r.answered),
                noAnswer: num(r.no_answer),
                sent: num(r.sent),
            })),
        };
    }
    foldContacts(rows) {
        const out = {
            total: 0,
            phone: 0,
            whatsapp: 0,
            email: 0,
            answered: 0,
            noAnswer: 0,
            sent: 0,
        };
        for (const r of rows) {
            const c = num(r.c);
            out.total += c;
            if (r.channel === 'phone')
                out.phone += c;
            else if (r.channel === 'whatsapp')
                out.whatsapp += c;
            else if (r.channel === 'email')
                out.email += c;
            if (r.result === 'answered')
                out.answered += c;
            else if (r.result === 'no_answer')
                out.noAnswer += c;
            else if (r.result === 'sent')
                out.sent += c;
        }
        return out;
    }
    async buildAgents(orders, calls, pick) {
        const orderBy = new Map(orders.map((r) => [String(r.agent_id), r]));
        const callBy = new Map(calls.map((r) => [String(r.agent_id), r]));
        const ids = [...new Set([...orderBy.keys(), ...callBy.keys()])].filter((id) => id && id !== 'null');
        if (ids.length === 0)
            return [];
        const people = await this.db.users.findMany({
            where: { id: { in: ids.map((i) => BigInt(i)) } },
            select: {
                id: true,
                first_name: true,
                last_name: true,
                username: true,
                avatar: true,
            },
        });
        const person = new Map(people.map((u) => [String(u.id), u]));
        return ids
            .map((id) => {
            const o = orderBy.get(id);
            const c = callBy.get(id);
            const u = person.get(id);
            const answered = num(c?.answered);
            const noAnswer = num(c?.no_answer);
            const reachable = answered + noAnswer;
            const handled = num(o?.handled);
            const confirmed = num(o?.confirmed);
            const confirmDenom = num(o?.confirm_denom);
            const delivered = num(o?.delivered);
            const deliveryDenom = num(o?.ship_denom);
            const name = u
                ? `${u.first_name} ${u.last_name}`.trim() || u.username
                : `#${id}`;
            return {
                agentId: id,
                name,
                username: u?.username ?? `user-${id}`,
                avatar: (0, public_urls_1.absoluteMediaUrl)(u?.avatar),
                answered,
                noAnswer,
                calls: reachable,
                answerRate: rate(answered, reachable),
                orders: num(o?.orders),
                handled,
                confirmed,
                confirmDenom,
                confirmRate: rate(confirmed, confirmDenom),
                delivered,
                deliveryDenom,
                deliveryRate: rate(delivered, deliveryDenom),
                hold: num(o?.hold),
                delayed: num(o?.delayed_n),
                liftOrders: num(o?.lift_orders),
                upPcs: num(o?.up_pcs),
                crossPcs: num(o?.cross_pcs),
                expectedRevenue: pick(o?.expected_local, o?.expected_base),
                expectedLift: pick(o?.expected_lift_local, o?.expected_lift_base),
                sales: pick(o?.revenue_local, o?.revenue_base),
                salesLift: pick(o?.sales_lift_local, o?.sales_lift_base),
            };
        })
            .sort((a, b) => b.confirmed - a.confirmed || b.calls - a.calls)
            .slice(0, AGENT_LIMIT);
    }
    async buildMerchants(rows, pick) {
        const ids = rows
            .map((r) => String(r.merchant_id))
            .filter((i) => i && i !== 'null');
        if (ids.length === 0)
            return [];
        const people = await this.db.users.findMany({
            where: { id: { in: ids.map((i) => BigInt(i)) } },
            select: { id: true, first_name: true, last_name: true, username: true },
        });
        const person = new Map(people.map((u) => [String(u.id), u]));
        return rows
            .filter((r) => r.merchant_id != null)
            .map((r) => {
            const id = String(r.merchant_id);
            const u = person.get(id);
            const leads = num(r.leads);
            const confirmed = num(r.confirmed);
            const confirmDenom = num(r.confirm_denom);
            const cancelled = num(r.cancelled);
            const delivered = num(r.delivered);
            const returned = num(r.returned);
            const deliveryDenom = num(r.ship_denom);
            return {
                merchantId: id,
                name: u
                    ? `${u.first_name} ${u.last_name}`.trim() || u.username
                    : `#${id}`,
                leads,
                hold: num(r.hold),
                delayed: num(r.delayed_n),
                confirmed,
                confirmDenom,
                confirmRate: rate(confirmed, confirmDenom),
                cancelled,
                cancelRate: rate(cancelled, leads),
                delivered,
                deliveryDenom,
                deliveryRate: rate(delivered, deliveryDenom),
                returned,
                returnRate: rate(returned, deliveryDenom),
                liftOrders: num(r.lift_orders),
                upPcs: num(r.up_pcs),
                crossPcs: num(r.cross_pcs),
                expectedRevenue: pick(r.expected_local, r.expected_base),
                expectedLift: pick(r.expected_lift_local, r.expected_lift_base),
                sales: pick(r.revenue_local, r.revenue_base),
                salesLift: pick(r.sales_lift_local, r.sales_lift_base),
            };
        })
            .sort((a, b) => b.leads - a.leads || b.delivered - a.delivered)
            .slice(0, MERCHANT_LIMIT);
    }
    async queryMerchants(scope) {
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        o.merchant_id                             AS merchant_id,
        COUNT(*)                                  AS leads,
        SUM(${holdIn})                            AS hold,
        SUM(o.status = 'delayed')                 AS delayed_n,
        SUM(${reports_sql_1.DENOM_IN})                          AS confirmed,
        SUM(${reports_sql_1.CONFIRMATION_ELIGIBLE})             AS confirm_denom,
        SUM(o.status IN ('cancelled','duplicated')) AS cancelled,
        SUM(o.status = 'delivered')               AS delivered,
        SUM(o.status = 'returned')                AS returned,
        SUM(${reports_sql_1.SHIPPED_IN})                        AS ship_denom,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS expected_local,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS expected_base,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.LIFT_LOCAL_EXPR} ELSE 0 END) AS expected_lift_local,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.LIFT_BASE_EXPR}  ELSE 0 END) AS expected_lift_base,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_LOCAL_EXPR} ELSE 0 END) AS sales_lift_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_BASE_EXPR}  ELSE 0 END) AS sales_lift_base,
        SUM(${reports_sql_1.HAS_UPCROSS_EXPR})                  AS lift_orders,
        SUM(${reports_sql_1.UP_PCS_EXPR})                       AS up_pcs,
        SUM(${reports_sql_1.CROSS_PCS_EXPR})                    AS cross_pcs
      FROM orders o
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)} AND o.merchant_id IS NOT NULL
      GROUP BY o.merchant_id
    `);
    }
    async queryCore(scope) {
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        COUNT(*)                                                        AS orders,
        SUM(o.status <> 'pending')                                      AS handled,
        SUM(${reports_sql_1.DENOM_IN})                                                AS confirmed,
        SUM(${reports_sql_1.CONFIRMATION_ELIGIBLE})                                   AS confirm_denom,
        SUM(o.status = 'delivered')                                     AS delivered,
        SUM(o.status = 'returned')                                      AS returned,
        SUM(${reports_sql_1.SHIPPED_IN})                                              AS ship_denom,
        SUM(o.status = 'pending')                                       AS pending,
        COUNT(DISTINCT CASE WHEN o.status = 'delivered' THEN o.currency_code END) AS delivered_currencies,
        COUNT(DISTINCT o.currency_code)                                 AS all_currencies,
        MAX(o.currency_code)                                            AS any_currency,
        MAX(CASE WHEN o.status = 'delivered' THEN o.currency_code END)  AS delivered_currency
      FROM orders o
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
    `);
        return rows[0];
    }
    async queryStatusCounts(scope) {
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT o.status AS status, COUNT(*) AS c
      FROM orders o
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
      GROUP BY o.status
    `);
    }
    async queryTrend(scope, grain) {
        const dcol = generated_1.Prisma.raw(`o.\`${(0, reports_sql_1.dateColumn)(scope.dateField)}\``);
        const mask = generated_1.Prisma.raw(`'${(0, reports_range_1.grainSql)(grain).format}'`);
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        DATE_FORMAT(${dcol}, ${mask})            AS bucket,
        COUNT(*)                                 AS orders,
        SUM(o.status <> 'pending')               AS handled,
        SUM(${reports_sql_1.DENOM_IN})                         AS confirmed,
        SUM(${reports_sql_1.CONFIRMATION_ELIGIBLE})            AS confirm_denom,
        SUM(o.status = 'delivered')              AS delivered,
        SUM(o.status = 'returned')               AS returned,
        SUM(${reports_sql_1.SHIPPED_IN})                       AS ship_denom,
        SUM(o.status IN ('wfd','dip'))           AS in_transit
      FROM orders o
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
      GROUP BY bucket
    `);
    }
    async queryContactsTrend(scope, grain) {
        const dcol = generated_1.Prisma.raw(`o.\`${(0, reports_sql_1.dateColumn)(scope.dateField)}\``);
        const mask = generated_1.Prisma.raw(`'${(0, reports_range_1.grainSql)(grain).format}'`);
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        DATE_FORMAT(${dcol}, ${mask}) AS bucket,
        COUNT(*)                      AS c
      FROM order_contacts oc
      JOIN orders o ON o.id = oc.order_id
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
      GROUP BY bucket
    `);
    }
    async queryContacts(scope) {
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT oc.channel AS channel, oc.result AS result, COUNT(*) AS c
      FROM order_contacts oc
      JOIN orders o ON o.id = oc.order_id
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
      GROUP BY oc.channel, oc.result
    `);
    }
    async queryAgentOrders(scope) {
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        o.agent_id                                AS agent_id,
        COUNT(*)                                  AS orders,
        SUM(o.status <> 'pending')                AS handled,
        SUM(${reports_sql_1.DENOM_IN})                          AS confirmed,
        SUM(${reports_sql_1.CONFIRMATION_ELIGIBLE})             AS confirm_denom,
        SUM(o.status = 'delivered')               AS delivered,
        SUM(${reports_sql_1.SHIPPED_IN})                        AS ship_denom,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.REVENUE_LOCAL_EXPR} ELSE 0 END) AS expected_local,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.REVENUE_BASE_EXPR}  ELSE 0 END) AS expected_base,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.LIFT_LOCAL_EXPR} ELSE 0 END) AS expected_lift_local,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${reports_sql_1.LIFT_BASE_EXPR}  ELSE 0 END) AS expected_lift_base,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_LOCAL_EXPR} ELSE 0 END) AS sales_lift_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${reports_sql_1.LIFT_BASE_EXPR}  ELSE 0 END) AS sales_lift_base,
        SUM(${holdIn})                            AS hold,
        SUM(o.status = 'delayed')                 AS delayed_n,
        SUM(${reports_sql_1.HAS_UPCROSS_EXPR})                  AS lift_orders,
        SUM(${reports_sql_1.UP_PCS_EXPR})                       AS up_pcs,
        SUM(${reports_sql_1.CROSS_PCS_EXPR})                    AS cross_pcs
      FROM orders o
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)} AND o.agent_id IS NOT NULL
      GROUP BY o.agent_id
    `);
    }
    async queryAgentCalls(scope) {
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        oc.agent_id                               AS agent_id,
        SUM(oc.result = 'answered')               AS answered,
        SUM(oc.result = 'no_answer')              AS no_answer
      FROM order_contacts oc
      JOIN orders o ON o.id = oc.order_id
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)} AND oc.agent_id IS NOT NULL
      GROUP BY oc.agent_id
    `);
    }
    async queryCallLoad(scope) {
        return this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        DAYOFWEEK(oc.occurred_at) - 1             AS weekday,
        HOUR(oc.occurred_at)                      AS hour,
        COUNT(*)                                  AS c,
        SUM(oc.result = 'answered')               AS answered,
        SUM(oc.result = 'no_answer')              AS no_answer,
        SUM(oc.result = 'sent')                   AS sent
      FROM order_contacts oc
      JOIN orders o ON o.id = oc.order_id
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}
      GROUP BY weekday, hour
    `);
    }
    async countMarketplaceProducts(scope) {
        return this.db.product.count({
            where: {
                deletedAt: null,
                availability: true,
                status: 'accepted_admin',
                ...(scope.productId ? { id: Number(scope.productId) } : {}),
                ...(scope.countryIds
                    ? { offers: { some: { countryId: { in: scope.countryIds } } } }
                    : {}),
            },
        });
    }
    async countProducts(scope) {
        return this.db.product.count({
            where: {
                deletedAt: null,
                ...(scope.productId ? { id: Number(scope.productId) } : {}),
                ...(scope.countryIds
                    ? { offers: { some: { countryId: { in: scope.countryIds } } } }
                    : {}),
            },
        });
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
};
exports.InsightsService = InsightsService;
exports.InsightsService = InsightsService = InsightsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], InsightsService);
//# sourceMappingURL=insights.service.js.map