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
var PerishableTickService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PerishableTickService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const activity_service_1 = require("../activity/activity.service");
const stock_band_service_1 = require("../notifications/stock-band.service");
const sku_list_store_1 = require("../sku-list/sku-list.store");
const perishable_service_1 = require("./perishable.service");
const perishable_math_1 = require("./perishable.math");
let PerishableTickService = class PerishableTickService {
    static { PerishableTickService_1 = this; }
    db;
    cache;
    storefront;
    activity;
    stockBands;
    perishable;
    logger = new common_1.Logger(PerishableTickService_1.name);
    static TICK_MS = 60_000;
    static LOCK_KEY = 'perishable:tick:lock';
    static LOCK_TTL_S = 55;
    static PAGE = 500;
    timer;
    running = false;
    constructor(db, cache, storefront, activity, stockBands, perishable) {
        this.db = db;
        this.cache = cache;
        this.storefront = storefront;
        this.activity = activity;
        this.stockBands = stockBands;
        this.perishable = perishable;
    }
    onModuleInit() {
        this.timer = setInterval(() => void this.tick(), PerishableTickService_1.TICK_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async tick(now = new Date()) {
        if (this.running)
            return false;
        this.running = true;
        try {
            let got;
            try {
                got = await this.cache.setNx(PerishableTickService_1.LOCK_KEY, now.toISOString(), PerishableTickService_1.LOCK_TTL_S);
            }
            catch (e) {
                this.logger.error(`Perishable tick SKIPPED — Redis unavailable: ${e.message}`);
                return false;
            }
            if (!got)
                return false;
            await this.sweep(new Date(Math.floor(now.getTime() / 1000) * 1000));
            return true;
        }
        catch (e) {
            this.logger.error(`Perishable tick FAILED: ${e.message}`, e.stack);
            return false;
        }
        finally {
            this.running = false;
        }
    }
    async sweep(cut) {
        let anyExpired = false;
        try {
            await this.sweepPages(cut, () => {
                anyExpired = true;
            });
        }
        finally {
            if (anyExpired) {
                await Promise.all(['catalog', 'admincount', 'export', 'reports', 'insights', 'lp', 'sellcfg'].map((ns) => this.cache.bumpVersion(ns)));
                this.storefront.publish(['catalog']);
            }
        }
    }
    async sweepPages(cut, onExpired) {
        let afterId = 0n;
        for (;;) {
            const page = await this.db.$queryRaw `
        SELECT s.id FROM product_skus s
          JOIN products p ON p.id = s.product_id
          LEFT JOIN perishable_trackers t ON t.product_sku_id = s.id
         WHERE p.perishable = 1 AND s.owner_key = 0 AND s.deleted_at IS NULL
           AND s.id > ${afterId}
           AND (t.product_sku_id IS NULL
                OR s.stock <> t.last_stock
                OR EXISTS (SELECT 1 FROM order_stock_moves m
                            WHERE m.sku_id = s.id AND m.created_at > t.last_tick_at)
                OR EXISTS (SELECT 1 FROM stock_batches b
                            WHERE b.product_sku_id = s.id AND b.closed_at IS NULL
                              AND b.expires_at <= ${cut}))
         ORDER BY s.id
         LIMIT ${PerishableTickService_1.PAGE}`;
            for (const { id } of page) {
                try {
                    const res = await this.db.$transaction((tx) => this.processSku(tx, BigInt(id), cut));
                    if (res && (await this.afterCommit(res)))
                        onExpired();
                }
                catch (e) {
                    this.logger.error(`Perishable tick failed for SKU ${String(id)}: ${e.message}`);
                }
            }
            if (page.length < PerishableTickService_1.PAGE)
                break;
            afterId = BigInt(page[page.length - 1].id);
        }
    }
    async processSku(tx, skuId, cut) {
        const locked = await tx.$queryRaw `
      SELECT s.stock, s.product_id, s.sku_list_id, l.code
        FROM product_skus s
        JOIN products p ON p.id = s.product_id
        JOIN sku_list l ON l.id = s.sku_list_id
       WHERE s.id = ${skuId} AND s.owner_key = 0 AND s.deleted_at IS NULL AND p.perishable = 1
         FOR UPDATE OF s`;
        if (locked.length === 0)
            return null;
        const row = locked[0];
        const stockNow = Number(row.stock);
        const skuListId = BigInt(row.sku_list_id);
        await tx.$queryRaw `SELECT id FROM sku_list WHERE id = ${skuListId} FOR UPDATE`;
        const tracker = await tx.perishableTracker.findUnique({ where: { productSkuId: skuId } });
        if (tracker && tracker.lastTickAt.getTime() >= cut.getTime())
            return null;
        let consumed = 0;
        let stockAtCut = stockNow;
        if (tracker) {
            const [m] = await tx.$queryRaw `
        SELECT COALESCE(SUM(CASE WHEN qty < 0 AND created_at <= ${cut} THEN -qty ELSE 0 END), 0) AS out_q,
               COALESCE(SUM(CASE WHEN qty > 0 AND created_at <= ${cut} THEN qty ELSE 0 END), 0) AS in_q,
               COALESCE(SUM(CASE WHEN created_at > ${cut} THEN qty ELSE 0 END), 0) AS after_q
          FROM order_stock_moves
         WHERE sku_id = ${skuId} AND created_at > ${tracker.lastTickAt}`;
            stockAtCut = stockNow - Number(m.after_q);
            consumed = (0, perishable_math_1.reconcile)({
                lastStock: tracker.lastStock,
                stockNow: stockAtCut,
                orderOut: Number(m.out_q),
                orderIn: Number(m.in_q),
            }).consumed;
        }
        else {
            const [m] = await tx.$queryRaw `
        SELECT COALESCE(SUM(qty), 0) AS after_q
          FROM order_stock_moves
         WHERE sku_id = ${skuId} AND created_at > ${cut}`;
            stockAtCut = stockNow - Number(m.after_q);
        }
        const open = await tx.stockBatch.findMany({
            where: { productSkuId: skuId, closedAt: null },
            select: { id: true, remaining: true, expiresAt: true },
        });
        const before = open.map((b) => ({ id: b.id, remaining: b.remaining, expiresAt: b.expiresAt }));
        const after = (0, perishable_math_1.capToStock)((0, perishable_math_1.consume)(before, consumed), stockAtCut);
        const expired = [];
        let left = stockNow;
        const due = after
            .filter((b) => b.expiresAt.getTime() <= cut.getTime())
            .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());
        for (const b of due) {
            const n = (0, perishable_math_1.expiringN)(b, left);
            left -= n;
            expired.push({ batchId: b.id, n });
        }
        const total = stockNow - left;
        let batchesChanged = expired.length > 0;
        for (let i = 0; i < after.length; i++) {
            const b = after[i];
            const exp = expired.find((e) => e.batchId === b.id);
            if (exp) {
                await tx.stockBatch.update({
                    where: { id: b.id },
                    data: { remaining: 0, closedAt: cut, closedReason: 'expired', expiredQty: exp.n },
                });
            }
            else if (b.remaining !== before[i].remaining) {
                batchesChanged = true;
                await tx.stockBatch.update({ where: { id: b.id }, data: { remaining: b.remaining } });
            }
        }
        if (total > 0) {
            const affected = await tx.$executeRaw `
        UPDATE product_skus
           SET stock = stock - ${total},
               virtual_stock = GREATEST(CAST(virtual_stock AS SIGNED) - ${total}, 0),
               expired_stock = expired_stock + ${total}
         WHERE id = ${skuId} AND stock >= ${total}`;
            if (affected === 0)
                throw new Error(`locked SKU ${skuId} refused its expiry decrement`);
            await (0, sku_list_store_1.moveTotals)(tx, [[skuListId, -total]]);
            await (0, sku_list_store_1.moveOfferUnits)(tx, [[skuId, -total]]);
        }
        if (tracker) {
            const w = await tx.perishableTracker.updateMany({
                where: { productSkuId: skuId, lastTickAt: { lt: cut } },
                data: { lastStock: stockAtCut - total, lastTickAt: cut },
            });
            if (w.count === 0)
                throw new Error(`tracker for SKU ${skuId} moved past cut — rolled back`);
        }
        else {
            await tx.perishableTracker.create({
                data: { productSkuId: skuId, lastStock: stockAtCut - total, lastTickAt: cut },
            });
        }
        return {
            productId: row.product_id,
            skuId,
            code: row.code,
            stockBefore: stockNow,
            batchesChanged,
            expired: expired.filter((e) => e.n > 0),
        };
    }
    async afterCommit(r) {
        if (r.batchesChanged)
            await this.perishable.invalidate(r.productId);
        if (r.expired.length === 0)
            return false;
        let stock = r.stockBefore;
        for (const e of r.expired) {
            const to = stock - e.n;
            this.activity.record({
                action: 'sku.stock_changed',
                entityType: 'sku',
                entityId: r.skuId.toString(),
                entityLabel: r.code,
                summary: `${r.code}: ${stock} → ${to} units (-${e.n}) — Expired batch #${e.batchId}`,
                actorId: null,
                diff: { stock: [stock, to] },
            });
            stock = to;
        }
        void this.stockBands.applyAndPublish([r.skuId], null);
        return true;
    }
};
exports.PerishableTickService = PerishableTickService;
exports.PerishableTickService = PerishableTickService = PerishableTickService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        storefront_publisher_service_1.StorefrontPublisherService,
        activity_service_1.ActivityService,
        stock_band_service_1.StockBandService,
        perishable_service_1.PerishableService])
], PerishableTickService);
//# sourceMappingURL=perishable.tick.js.map