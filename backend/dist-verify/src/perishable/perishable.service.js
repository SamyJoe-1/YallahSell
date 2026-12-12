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
var PerishableService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PerishableService = exports.EXPIRED_VISIBLE_MS = exports.PERISHABLE_DATE_REQUIRED = exports.PERISHABLE_EXPIRY_RULE = void 0;
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
exports.PERISHABLE_EXPIRY_RULE = 'perishable.expiry_required';
exports.PERISHABLE_DATE_REQUIRED = 'This product is perishable — set the expiry date of the added units.';
exports.EXPIRED_VISIBLE_MS = 7 * 86_400_000;
let PerishableService = PerishableService_1 = class PerishableService {
    db;
    cache;
    storefront;
    activity;
    log = new common_1.Logger(PerishableService_1.name);
    constructor(db, cache, storefront, activity) {
        this.db = db;
        this.cache = cache;
        this.storefront = storefront;
        this.activity = activity;
    }
    key(productId) {
        return `perishable:batches:${productId}`;
    }
    async invalidate(productId) {
        await this.cache.del(this.key(productId));
    }
    static validDate(d) {
        return d instanceof Date && !Number.isNaN(d.getTime()) && d.getTime() > Date.now();
    }
    async assertAndRecordIncrease(tx, args) {
        if (!Number.isInteger(args.delta)) {
            throw app_exception_1.AppException.validation('The stock change must be a whole number.');
        }
        if (args.delta <= 0)
            return;
        const sku = await tx.productSku.findFirst({
            where: { id: args.skuId, productId: args.productId, ownerKey: 0 },
            select: { products: { select: { perishable: true } } },
        });
        if (!sku?.products.perishable)
            return;
        if (!PerishableService_1.validDate(args.expiresAt)) {
            throw app_exception_1.AppException.validation(exports.PERISHABLE_DATE_REQUIRED, { rule: exports.PERISHABLE_EXPIRY_RULE });
        }
        await tx.stockBatch.create({
            data: {
                productSkuId: args.skuId,
                qty: args.delta,
                remaining: args.delta,
                expiresAt: args.expiresAt,
                source: 'manual',
                createdBy: args.actorId,
            },
        });
        await tx.$executeRaw `
      INSERT INTO perishable_trackers (product_sku_id, last_stock, last_tick_at)
      SELECT id, stock, NOW(3) FROM product_skus WHERE id = ${args.skuId}
      ON DUPLICATE KEY UPDATE last_stock = last_stock + ${args.delta}`;
    }
    async lockSku(tx, productId, skuId) {
        const rows = await tx.$queryRaw `
      SELECT stock FROM product_skus
       WHERE id = ${skuId} AND product_id = ${productId}
         AND owner_key = 0 AND deleted_at IS NULL
       FOR UPDATE`;
        if (rows.length === 0)
            throw app_exception_1.AppException.notFound('SKU not found.');
        return Number(rows[0].stock);
    }
    closeOpen(tx, skuId) {
        return tx.stockBatch.updateMany({
            where: { productSkuId: skuId, closedAt: null },
            data: { closedAt: new Date(), closedReason: 'reset' },
        });
    }
    async reset(productId, skuId, actorId) {
        await this.db.$transaction(async (tx) => {
            await this.lockSku(tx, productId, skuId);
            await this.closeOpen(tx, skuId);
        });
        await this.invalidate(productId);
        this.activity.record({
            action: 'stock_batch.updated',
            entityType: 'product',
            entityId: productId,
            summary: `Reset perishable batches of SKU #${skuId}`,
            actorId,
        });
    }
    async split(productId, skuId, parts, actorId) {
        if (parts.length === 0)
            throw app_exception_1.AppException.validation('Add at least one batch.');
        for (const p of parts) {
            if (!Number.isInteger(p.qty) || p.qty <= 0) {
                throw app_exception_1.AppException.validation('Each batch needs a whole quantity above zero.');
            }
            if (!PerishableService_1.validDate(p.expiresAt)) {
                throw app_exception_1.AppException.validation('Every expiry date must be in the future.');
            }
        }
        const total = parts.reduce((a, p) => a + p.qty, 0);
        await this.db.$transaction(async (tx) => {
            const stock = await this.lockSku(tx, productId, skuId);
            if (total > stock) {
                throw app_exception_1.AppException.validation(`The batches add up to ${total} but only ${stock} units are in stock.`);
            }
            await this.closeOpen(tx, skuId);
            await tx.$executeRaw `
        INSERT INTO perishable_trackers (product_sku_id, last_stock, last_tick_at)
        VALUES (${skuId}, ${stock}, NOW(3))
        ON DUPLICATE KEY UPDATE last_stock = VALUES(last_stock), last_tick_at = VALUES(last_tick_at)`;
            await tx.stockBatch.createMany({
                data: parts.map((p) => ({
                    productSkuId: skuId,
                    qty: p.qty,
                    remaining: p.qty,
                    expiresAt: p.expiresAt,
                    source: 'split',
                    createdBy: actorId,
                })),
            });
        });
        await this.invalidate(productId);
    }
    async batchesFor(productId, now = new Date()) {
        const cutoff = now.getTime() - exports.EXPIRED_VISIBLE_MS;
        const all = await this.loadBatches(productId);
        return all.filter((b) => b.closedAt === null || new Date(b.closedAt).getTime() > cutoff);
    }
    async statusFor(productIds, now = new Date()) {
        const ids = [...new Set(productIds.filter((n) => Number.isInteger(n) && n > 0))];
        if (ids.length === 0)
            return [];
        const rows = await this.db.product.findMany({
            where: { id: { in: ids }, deletedAt: null },
            select: {
                id: true,
                perishable: true,
                product_skus: {
                    where: { ownerKey: 0, deletedAt: null },
                    orderBy: { id: 'asc' },
                    select: { id: true, expiredStock: true },
                },
            },
        });
        return Promise.all(rows.map(async (p) => {
            let nextExpiryAt = null;
            let lastExpiredAt = null;
            if (p.perishable) {
                for (const b of await this.batchesFor(p.id, now)) {
                    if (b.closedAt === null) {
                        const e = new Date(b.expiresAt);
                        if (!nextExpiryAt || e < nextExpiryAt)
                            nextExpiryAt = e;
                    }
                    else {
                        const c = new Date(b.closedAt);
                        if (!lastExpiredAt || c > lastExpiredAt)
                            lastExpiredAt = c;
                    }
                }
            }
            return {
                productId: p.id,
                perishable: p.perishable,
                nextExpiryAt,
                lastExpiredAt,
                skus: p.product_skus.map((s) => ({ skuId: s.id.toString(), expiredStock: s.expiredStock })),
            };
        }));
    }
    loadBatches(productId) {
        return this.cache.getOrLoad(this.key(productId), 604_800, async () => {
            const since = new Date(Date.now() - exports.EXPIRED_VISIBLE_MS);
            const rows = await this.db.stockBatch.findMany({
                where: {
                    sku: { productId, ownerKey: 0 },
                    OR: [{ closedAt: null }, { closedReason: 'expired', closedAt: { gte: since } }],
                },
                orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
                select: {
                    id: true,
                    productSkuId: true,
                    sku: { select: { skuList: { select: { code: true } } } },
                    qty: true,
                    remaining: true,
                    expiresAt: true,
                    source: true,
                    closedAt: true,
                    closedReason: true,
                    expiredQty: true,
                },
            });
            return rows.map((r) => ({
                id: r.id.toString(),
                skuId: r.productSkuId.toString(),
                skuCode: r.sku.skuList.code,
                qty: r.qty,
                remaining: r.remaining,
                expiresAt: r.expiresAt.toISOString(),
                source: r.source,
                closedAt: r.closedAt ? r.closedAt.toISOString() : null,
                closedReason: r.closedReason === 'expired' ? 'expired' : null,
                expiredQty: r.expiredQty ?? null,
            }));
        });
    }
    async setPerishable(productIds, on, actorId = null) {
        const ids = [...new Set(productIds.filter((n) => Number.isInteger(n) && n > 0))];
        if (ids.length === 0)
            return;
        await this.db.$transaction(async (tx) => {
            const flipping = on
                ? await tx.$queryRaw `
            SELECT id FROM products WHERE id IN (${generated_1.Prisma.join(ids)}) AND perishable = 0
             ORDER BY id FOR UPDATE`
                : [];
            await tx.product.updateMany({ where: { id: { in: ids } }, data: { perishable: on } });
            if (flipping.length > 0) {
                const fids = flipping.map((r) => Number(r.id));
                await tx.stockBatch.updateMany({
                    where: { closedAt: null, sku: { productId: { in: fids }, ownerKey: 0 } },
                    data: { closedAt: new Date(), closedReason: 'reset' },
                });
                await tx.$executeRaw `
          INSERT INTO perishable_trackers (product_sku_id, last_stock, last_tick_at)
          SELECT id, stock, NOW(3) FROM product_skus
           WHERE product_id IN (${generated_1.Prisma.join(fids)}) AND owner_key = 0 AND deleted_at IS NULL
          ON DUPLICATE KEY UPDATE last_stock = VALUES(last_stock), last_tick_at = VALUES(last_tick_at)`;
            }
        });
        await Promise.all([
            this.cache.del(...ids.map((id) => this.key(id))),
            this.cache.bumpVersion('catalog'),
            this.cache.bumpVersion('admincount'),
        ]);
        this.storefront.publish(['catalog']);
        this.activity.record({
            action: 'product.updated',
            entityType: 'product',
            entityId: ids.length === 1 ? ids[0] : null,
            summary: `Perishable ${on ? 'ON' : 'OFF'} for ${ids.length} product${ids.length === 1 ? '' : 's'} (#${ids.slice(0, 20).join(', #')}${ids.length > 20 ? ', …' : ''})`,
            actorId,
            diff: { perishable: [!on, on] },
        });
    }
    async setExpiredStock(skuId, value, expectedValue, actorId) {
        if (!Number.isInteger(value) || value < 0 || !Number.isInteger(expectedValue) || expectedValue < 0) {
            throw app_exception_1.AppException.validation('Expired stock must be a whole number, zero or more.');
        }
        const sku = await this.db.productSku.findFirst({
            where: { id: skuId, ownerKey: 0, deletedAt: null },
            select: { productId: true, skuList: { select: { code: true } } },
        });
        if (!sku)
            throw app_exception_1.AppException.notFound('SKU not found.');
        const done = await this.db.productSku.updateMany({
            where: { id: skuId, ownerKey: 0, deletedAt: null, expiredStock: expectedValue },
            data: { expiredStock: value },
        });
        if (done.count === 0) {
            throw app_exception_1.AppException.conflict(`Expired stock for ${sku.skuList.code} moved while this page was open. Reload to see the current figure.`);
        }
        await Promise.all([
            this.cache.bumpVersion('catalog'),
            this.cache.bumpVersion('admincount'),
            this.cache.bumpVersion('reports'),
            this.invalidate(sku.productId),
        ]);
        this.activity.record({
            action: 'sku.stock_changed',
            entityType: 'sku',
            entityId: skuId.toString(),
            entityLabel: sku.skuList.code,
            summary: `${sku.skuList.code}: expired stock ${expectedValue} → ${value}`,
            actorId,
            diff: { expiredStock: [expectedValue, value] },
        });
        return { skuId: skuId.toString(), expiredStock: value };
    }
};
exports.PerishableService = PerishableService;
exports.PerishableService = PerishableService = PerishableService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        storefront_publisher_service_1.StorefrontPublisherService,
        activity_service_1.ActivityService])
], PerishableService);
//# sourceMappingURL=perishable.service.js.map