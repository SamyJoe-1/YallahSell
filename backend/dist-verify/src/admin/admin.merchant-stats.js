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
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminMerchantStatsService = void 0;
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const orders_cache_1 = require("../orders/orders.cache");
const reports_sql_1 = require("../reports/reports.sql");
const HOUR = 3_600_000;
let AdminMerchantStatsService = class AdminMerchantStatsService {
    db;
    cache;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    async stats(ids) {
        const wanted = [...new Set(ids)].sort();
        if (wanted.length === 0)
            return [];
        const hour = Math.floor(Date.now() / HOUR);
        const version = await this.cache.version(orders_cache_1.REPORTS_CACHE_NS);
        const digest = (0, node_crypto_1.createHash)('sha1').update(wanted.join(',')).digest('base64url').slice(0, 22);
        return this.cache.getOrLoad(`rpt:v${version}:mst:${hour}:${digest}`, 3600, () => this.load(wanted, hour * HOUR));
    }
    async load(ids, now) {
        const since48h = new Date(now - 48 * HOUR);
        const day = 24 * HOUR;
        const since30d = new Date(Math.floor(now / day) * day - 29 * day);
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT
        o.merchant_id                              AS merchant_id,
        SUM(o.created_at >= ${since48h})           AS orders48h,
        COUNT(*)                                   AS orders30d,
        SUM(${reports_sql_1.CONFIRMATION_ELIGIBLE})              AS confirm_denom,
        SUM(${reports_sql_1.DENOM_IN})                           AS confirmed,
        SUM(o.status IN ('cancelled','duplicated')) AS cancelled,
        SUM(${reports_sql_1.SHIPPED_IN})                         AS ship_denom,
        SUM(o.status = 'delivered')                AS delivered,
        SUM(o.status = 'returned')                 AS returned
      FROM orders o
      WHERE o.deleted_at IS NULL
        AND o.merchant_id IN (${generated_1.Prisma.join(ids.map((i) => BigInt(i)))})
        AND o.created_at >= ${since30d}
      GROUP BY o.merchant_id
    `);
        const found = new Map(rows.map((r) => [String(r.merchant_id), r]));
        return ids.map((id) => {
            const r = found.get(id);
            return {
                merchantId: id,
                orders48h: Number(r?.orders48h ?? 0),
                orders30d: Number(r?.orders30d ?? 0),
                confirmDenom: Number(r?.confirm_denom ?? 0),
                confirmed: Number(r?.confirmed ?? 0),
                cancelled: Number(r?.cancelled ?? 0),
                shipDenom: Number(r?.ship_denom ?? 0),
                delivered: Number(r?.delivered ?? 0),
                returned: Number(r?.returned ?? 0),
            };
        });
    }
};
exports.AdminMerchantStatsService = AdminMerchantStatsService;
exports.AdminMerchantStatsService = AdminMerchantStatsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], AdminMerchantStatsService);
//# sourceMappingURL=admin.merchant-stats.js.map