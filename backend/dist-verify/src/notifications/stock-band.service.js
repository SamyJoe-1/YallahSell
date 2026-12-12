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
var StockBandService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockBandService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const notifications_service_1 = require("./notifications.service");
let StockBandService = class StockBandService {
    static { StockBandService_1 = this; }
    db;
    notifications;
    static logger = new common_1.Logger(StockBandService_1.name);
    static SEVERITY = {
        ok: 0,
        low: 1,
        critical: 2,
        out: 3,
    };
    static bandOf(stock) {
        if (stock <= 0)
            return 'out';
        if (stock <= 15)
            return 'critical';
        if (stock <= 30)
            return 'low';
        return 'ok';
    }
    static TYPE = {
        ok: null,
        low: 'sku.stock_low',
        critical: 'sku.stock_critical',
        out: 'sku.stock_out',
    };
    constructor(db, notifications) {
        this.db = db;
        this.notifications = notifications;
    }
    async apply(tx, skuIds, actorId) {
        if (skuIds.length === 0)
            return [];
        const placeholders = skuIds.map(() => '?').join(',');
        const rows = await tx.$queryRawUnsafe(`SELECT s.id, l.code, s.stock, s.stock_band, s.merchant_key, s.product_id
         FROM product_skus s
         JOIN sku_list l ON l.id = s.sku_list_id
        WHERE s.id IN (${placeholders})`, ...skuIds);
        const staged = [];
        for (const raw of rows) {
            const row = {
                ...raw,
                stock: Number(raw.stock),
                product_id: Number(raw.product_id),
                merchant_key: BigInt(raw.merchant_key),
            };
            const next = StockBandService_1.bandOf(row.stock);
            if (next === row.stock_band)
                continue;
            await tx.$executeRawUnsafe(`UPDATE product_skus SET stock_band = ? WHERE id = ?`, next, row.id);
            const worse = StockBandService_1.SEVERITY[next] >
                StockBandService_1.SEVERITY[row.stock_band];
            if (!worse)
                continue;
            const type = StockBandService_1.TYPE[next];
            if (!type)
                continue;
            const ownerId = row.merchant_key === 0n ? null : row.merchant_key;
            staged.push(await this.notifications.stage(tx, {
                type,
                entityType: 'sku',
                entityId: row.id,
                audienceOwnerId: ownerId,
                targets: ownerId ? [ownerId] : [],
                title: next === 'out'
                    ? `Out of stock · ${row.code}`
                    : next === 'critical'
                        ? `Critically low · ${row.code}`
                        : `Running low · ${row.code}`,
                body: next === 'out'
                    ? 'No units left — sales paused.'
                    : `${row.stock} unit${row.stock === 1 ? '' : 's'} left.`,
                data: {
                    skuId: row.id.toString(),
                    productId: row.product_id,
                    code: row.code,
                    stock: row.stock,
                    band: next,
                    from: row.stock_band,
                },
                actorId,
            }));
        }
        if (staged.length > 0) {
            StockBandService_1.logger.debug?.(`stock band alerts staged: ${staged.length}`);
        }
        return staged;
    }
    async applyAndPublish(skuIds, actorId) {
        try {
            const staged = await this.db.$transaction((tx) => this.apply(tx, skuIds, actorId));
            this.notifications.publish(staged);
        }
        catch (e) {
            StockBandService_1.logger.error(`stock band update failed (stock itself is unaffected): ${e.message}`);
        }
    }
};
exports.StockBandService = StockBandService;
exports.StockBandService = StockBandService = StockBandService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        notifications_service_1.NotificationsService])
], StockBandService);
//# sourceMappingURL=stock-band.service.js.map