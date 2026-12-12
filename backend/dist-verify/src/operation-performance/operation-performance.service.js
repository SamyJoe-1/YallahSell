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
var OperationPerformanceService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OperationPerformanceService = void 0;
const common_1 = require("@nestjs/common");
const order_status_1 = require("../orders/order-status");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const reports_range_1 = require("../reports/reports.range");
const reports_sql_1 = require("../reports/reports.sql");
const orders_cache_1 = require("../orders/orders.cache");
const operation_performance_models_1 = require("./operation-performance.models");
const num = (v) => Number(v ?? 0) || 0;
const avg = (v) => v == null ? null : Math.max(0, Number(v));
const rate = (a, b) => (b > 0 ? a / b : 0);
const secs = (a, b) => `GREATEST(0, TIMESTAMPDIFF(SECOND, ${a}, ${b}))`;
const CC_END = `COALESCE(o.confirmed_at, CASE WHEN o.status = 'cancelled' THEN o.cancelled_at END)`;
const LOG_END = `CASE WHEN o.status = 'returned' THEN o.returned_at WHEN o.status = 'delivered' THEN o.delivered_at END`;
const FINISHED = `(
  (o.type = 'call_center' AND o.status IN ('confirmed','cancelled','duplicated'))
  OR (o.type <> 'call_center' AND o.status IN ('delivered','returned','cancelled','duplicated'))
)`;
const COMPLETED = `(
  (o.type = 'call_center' AND o.status = 'confirmed')
  OR (o.type <> 'call_center' AND o.status IN ('delivered','returned'))
)`;
const ENDED_AT = `CASE
  WHEN NOT ${FINISHED} THEN NULL
  WHEN o.status IN ('cancelled','duplicated') THEN COALESCE(o.cancelled_at, o.closed_at, o.updated_at)
  WHEN o.type = 'call_center' THEN o.confirmed_at
  ELSE ${LOG_END}
END`;
function sortExpr(sort, scope) {
    switch (sort) {
        case operation_performance_models_1.OpOrdersSort.ID:
            return 'o.id';
        case operation_performance_models_1.OpOrdersSort.CREATED:
            return 'o.created_at';
        case operation_performance_models_1.OpOrdersSort.UPDATED:
            return 'o.updated_at';
        case operation_performance_models_1.OpOrdersSort.STATUS:
            return 'CAST(o.status AS CHAR)';
        case operation_performance_models_1.OpOrdersSort.HANDLING:
            return scope === operation_performance_models_1.OpOrdersScope.OPEN
                ? '-UNIX_TIMESTAMP(o.created_at)'
                : secs('o.created_at', ENDED_AT);
        case operation_performance_models_1.OpOrdersSort.CONFIRMATION:
            return secs('o.created_at', 'o.confirmed_at');
        case operation_performance_models_1.OpOrdersSort.DELIVERY:
            return secs('o.dip_at', 'o.delivered_at');
        case operation_performance_models_1.OpOrdersSort.PAYMENT:
            return secs('o.delivered_at', 'o.paid_at');
    }
}
let OperationPerformanceService = class OperationPerformanceService {
    static { OperationPerformanceService_1 = this; }
    db;
    cache;
    static TTL = 6 * 60 * 60;
    skew = null;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    toScope(input) {
        const window = {
            from: (0, reports_range_1.parseWindowBound)(input.from, false),
            to: (0, reports_range_1.parseWindowBound)(input.to, true),
        };
        if (!(window.from < window.to)) {
            window.to = new Date(window.from.getTime() + 86_400_000);
        }
        return {
            window,
            dateField: input.dateField,
            countryIds: input.countryIds && input.countryIds.length > 0
                ? [...input.countryIds].sort((a, b) => a - b)
                : undefined,
            merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
            agencyScope: input.agencyScope,
            agentId: input.agentId ? BigInt(input.agentId) : undefined,
            productId: input.productId ? BigInt(input.productId) : undefined,
            orderIds: input.orderIds && input.orderIds.length > 0
                ? [...new Set(input.orderIds)].map((i) => BigInt(i)).sort((a, b) => (a < b ? -1 : 1))
                : undefined,
            orderTypes: (0, order_status_1.mergeOrderTypes)(input.type, input.types),
        };
    }
    signature(scope) {
        return (0, node_crypto_1.createHash)('sha1')
            .update(JSON.stringify({
            f: scope.window.from.getTime(),
            t: scope.window.to.getTime(),
            df: scope.dateField,
            cc: scope.countryIds ?? null,
            m: scope.merchantId?.toString() ?? null,
            ag: scope.agencyScope?.token ?? null,
            p: scope.productId?.toString() ?? null,
            a: scope.agentId?.toString() ?? null,
            ot: scope.orderTypes ?? null,
            o: scope.orderIds
                ? (0, node_crypto_1.createHash)('sha1').update(scope.orderIds.join(',')).digest('hex')
                : null,
        }))
            .digest('hex');
    }
    async versions() {
        const [r, o] = await Promise.all([
            this.cache.version(orders_cache_1.REPORTS_CACHE_NS),
            this.cache.version(orders_cache_1.OPS_PERF_CACHE_NS),
        ]);
        return `${o}:r${r}`;
    }
    async cards(input) {
        const scope = this.toScope(input);
        const ver = await this.versions();
        return this.cache.getOrLoad(`opp:v${ver}:${this.signature(scope)}`, OperationPerformanceService_1.TTL, () => this.buildCards(scope));
    }
    async buildCards(scope) {
        const R = generated_1.Prisma.raw;
        const [row] = await this.db.$queryRaw `
      SELECT
        COUNT(*) AS total,
        SUM(o.status = 'pending') AS pending,
        SUM(o.status IN ('cancelled','duplicated')) AS cancelled,
        SUM(${R(COMPLETED)}) AS completed,

        AVG(CASE WHEN o.type <> 'logistic' AND ${R(CC_END)} IS NOT NULL
                 THEN ${R(secs('o.created_at', CC_END))} END) AS cc_proc_avg,
        SUM(o.type <> 'logistic' AND ${R(CC_END)} IS NOT NULL) AS cc_proc_n,
        AVG(CASE WHEN o.type <> 'logistic' AND ${R(CC_END)} IS NOT NULL
                 THEN ${R(secs('o.created_at', CC_END))} END) AS cc_handle_avg,
        SUM(o.type <> 'logistic' AND ${R(CC_END)} IS NOT NULL) AS cc_handle_n,
        AVG(CASE WHEN o.type <> 'logistic' AND o.confirmed_at IS NOT NULL
                 THEN ${R(secs('o.created_at', 'o.confirmed_at'))} END) AS cc_conf_avg,
        SUM(o.type <> 'logistic' AND o.confirmed_at IS NOT NULL) AS cc_conf_n,
        AVG(CASE WHEN o.type <> 'logistic' AND o.confirmed_at IS NULL
                      AND o.status = 'cancelled' AND o.cancelled_at IS NOT NULL
                 THEN ${R(secs('o.created_at', 'o.cancelled_at'))} END) AS cc_canc_avg,
        SUM(o.type <> 'logistic' AND o.confirmed_at IS NULL AND o.status = 'cancelled') AS cc_canc_n,
        SUM(${reports_sql_1.CONFIRMATION_ELIGIBLE}) AS confirm_denom,
        SUM(${reports_sql_1.DENOM_IN}) AS confirmed_rate_n,

        AVG(CASE WHEN o.type <> 'call_center' AND o.wfd_at IS NOT NULL AND ${R(LOG_END)} IS NOT NULL
                 THEN ${R(secs('o.wfd_at', LOG_END))} END) AS log_proc_avg,
        SUM(o.type <> 'call_center' AND o.wfd_at IS NOT NULL AND ${R(LOG_END)} IS NOT NULL) AS log_proc_n,
        AVG(CASE WHEN o.type <> 'call_center' AND o.ship_handled_at IS NOT NULL AND ${R(LOG_END)} IS NOT NULL
                 THEN ${R(secs('o.ship_handled_at', LOG_END))} END) AS log_handle_avg,
        SUM(o.type <> 'call_center' AND o.ship_handled_at IS NOT NULL AND ${R(LOG_END)} IS NOT NULL) AS log_handle_n,
        AVG(CASE WHEN o.status = 'delivered' AND o.dip_at IS NOT NULL
                 THEN ${R(secs('o.dip_at', 'o.delivered_at'))} END) AS log_dlv_avg,
        SUM(o.status = 'delivered' AND o.dip_at IS NOT NULL) AS log_dlv_n,
        AVG(CASE WHEN o.status = 'returned' AND o.dip_at IS NOT NULL AND o.returned_at IS NOT NULL
                 THEN ${R(secs('o.dip_at', 'o.returned_at'))} END) AS log_ret_avg,
        SUM(o.status = 'returned' AND o.dip_at IS NOT NULL AND o.returned_at IS NOT NULL) AS log_ret_n,
        AVG(CASE WHEN o.status = 'delivered' AND o.payment = 'paid' AND o.paid_at IS NOT NULL
                 THEN ${R(secs('o.delivered_at', 'o.paid_at'))} END) AS log_pay_avg,
        SUM(o.status = 'delivered' AND o.payment = 'paid' AND o.paid_at IS NOT NULL) AS log_pay_n,
        SUM(${reports_sql_1.SHIPPED_IN}) AS ship_denom,
        SUM(o.status = 'delivered') AS delivered,
        SUM(o.status = 'returned') AS returned
      FROM orders o
      WHERE ${(0, reports_sql_1.scopeWhere)(scope)}`;
        const total = num(row?.total);
        const pending = num(row?.pending);
        const cancelled = num(row?.cancelled);
        const completed = num(row?.completed);
        const confirmDenom = num(row?.confirm_denom);
        const shipDenom = num(row?.ship_denom);
        const cancelledCount = num(row?.cc_canc_n);
        return {
            orders: {
                total,
                pending,
                cancelled,
                completed,
                active: Math.max(0, total - pending - cancelled - completed),
            },
            callCenter: {
                processingAvg: avg(row?.cc_proc_avg),
                processingCount: num(row?.cc_proc_n),
                handlingAvg: avg(row?.cc_handle_avg),
                handlingCount: num(row?.cc_handle_n),
                confirmationAvg: avg(row?.cc_conf_avg),
                confirmedCount: num(row?.cc_conf_n),
                cancellationAvg: avg(row?.cc_canc_avg),
                cancelledCount,
                confirmDenom,
                confirmationRate: rate(num(row?.confirmed_rate_n), confirmDenom),
                cancellationRate: rate(cancelledCount, confirmDenom),
            },
            logistic: {
                processingAvg: avg(row?.log_proc_avg),
                processingCount: num(row?.log_proc_n),
                handlingAvg: avg(row?.log_handle_avg),
                handlingCount: num(row?.log_handle_n),
                deliveryAvg: avg(row?.log_dlv_avg),
                deliveredCount: num(row?.log_dlv_n),
                returnAvg: avg(row?.log_ret_avg),
                returnedCount: num(row?.log_ret_n),
                paymentAvg: avg(row?.log_pay_avg),
                paidCount: num(row?.log_pay_n),
                shipDenom,
                deliveryRate: rate(num(row?.delivered), shipDenom),
                returnRate: rate(num(row?.returned), shipDenom),
            },
        };
    }
    async ordersPage(input, pageInput) {
        const scope = this.toScope(input);
        const page = pageInput.page;
        const pageSize = pageInput.pageSize;
        const sort = pageInput.sort ??
            (pageInput.scope === operation_performance_models_1.OpOrdersScope.OPEN ? operation_performance_models_1.OpOrdersSort.UPDATED : operation_performance_models_1.OpOrdersSort.CREATED);
        const dir = pageInput.dir ?? operation_performance_models_1.OpSortDir.DESC;
        const ver = await this.versions();
        const key = `oppt:v${ver}:${this.signature(scope)}:${pageInput.scope}:${page}:${pageSize}:${sort}:${dir}`;
        const [doc, serverNow] = await Promise.all([
            this.cache.getOrLoad(key, OperationPerformanceService_1.TTL, () => this.loadPage(scope, pageInput.scope, page, pageSize, sort, dir)),
            this.dbNow(),
        ]);
        return { ...doc, page, pageSize, serverNow };
    }
    async loadPage(scope, which, page, pageSize, sort, dir) {
        const R = generated_1.Prisma.raw;
        const where = generated_1.Prisma.sql `${(0, reports_sql_1.scopeWhere)(scope)} AND ${R(which === operation_performance_models_1.OpOrdersScope.FINISHED ? FINISHED : `NOT ${FINISHED}`)}`;
        const expr = sortExpr(sort, which);
        const order = R(`(${expr}) IS NULL, ${expr} ${dir === operation_performance_models_1.OpSortDir.ASC ? 'ASC' : 'DESC'}, o.id DESC`);
        const offset = (page - 1) * pageSize;
        const [countRows, rows] = await Promise.all([
            this.db.$queryRaw `
        SELECT COUNT(*) AS c FROM orders o WHERE ${where}`,
            this.db.$queryRaw `
        SELECT o.id, o.type, o.status, o.payment, o.created_at, o.updated_at,
               o.handled_at, ${R(ENDED_AT)} AS ended_at,
               o.confirmed_at, o.cancelled_at, o.wfd_at, o.dip_at,
               o.delivered_at, o.returned_at, o.paid_at
          FROM orders o
         WHERE ${where}
         ORDER BY ${order}
         LIMIT ${pageSize} OFFSET ${offset}`,
        ]);
        return {
            total: num(countRows[0]?.c),
            rows: rows.map((r) => ({
                id: r.id.toString(),
                type: String(r.type),
                status: String(r.status),
                payment: String(r.payment),
                createdAt: r.created_at,
                updatedAt: r.updated_at,
                handledAt: r.handled_at,
                endedAt: r.ended_at,
                confirmedAt: r.confirmed_at,
                cancelledAt: r.cancelled_at,
                wfdAt: r.wfd_at,
                dipAt: r.dip_at,
                deliveredAt: r.delivered_at,
                returnedAt: r.returned_at,
                paidAt: r.paid_at,
            })),
        };
    }
    async dbNow() {
        const fresh = this.skew && Date.now() - this.skew.at < 10 * 60_000;
        if (!fresh) {
            const [r] = await this.db.$queryRaw `SELECT NOW() AS n`;
            this.skew = { ms: r ? new Date(r.n).getTime() - Date.now() : 0, at: Date.now() };
        }
        return new Date(Date.now() + (this.skew?.ms ?? 0));
    }
};
exports.OperationPerformanceService = OperationPerformanceService;
exports.OperationPerformanceService = OperationPerformanceService = OperationPerformanceService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], OperationPerformanceService);
//# sourceMappingURL=operation-performance.service.js.map