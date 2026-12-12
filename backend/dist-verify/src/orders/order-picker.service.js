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
var OrderPickerService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderPickerService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const cache_service_1 = require("../cache/cache.service");
const sell_price_service_1 = require("../pricing/sell-price.service");
let OrderPickerService = class OrderPickerService {
    static { OrderPickerService_1 = this; }
    db;
    cache;
    sellPrices;
    static TTL = 6 * 60 * 60;
    static DEFAULT_LIMIT = 24;
    static MAX_LIMIT = 50;
    constructor(db, cache, sellPrices) {
        this.db = db;
        this.cache = cache;
        this.sellPrices = sellPrices;
    }
    static varietyLabel(json) {
        if (!json)
            return null;
        try {
            const parsed = JSON.parse(json);
            if (!parsed || typeof parsed !== 'object')
                return null;
            const parts = Object.values(parsed)
                .filter((v) => typeof v === 'string' && v.trim() !== '')
                .map((v) => v.trim());
            return parts.length ? parts.join(' / ') : null;
        }
        catch {
            return null;
        }
    }
    async eligibleProductIds(orderId, merchantKey, kind, sourceSkuId) {
        if (kind === 'primary')
            return null;
        if (kind === 'up_sell') {
            const rows = await this.db.orderItem.findMany({
                where: { orderId, kind: 'primary' },
                select: { productId: true },
                distinct: ['productId'],
            });
            return rows.map((r) => r.productId);
        }
        if (kind === 'cross_sell') {
            if (sourceSkuId == null)
                return [];
            const onOrder = await this.db.orderItem.findFirst({
                where: { orderId, kind: 'primary', skuId: sourceSkuId },
                select: { id: true },
            });
            if (!onOrder) {
                throw app_exception_1.AppException.validation('That variant is not a primary line on this order');
            }
            const edges = await this.db.skuCrossSell.findMany({
                where: { merchantKey, sourceSkuId, active: true, deletedAt: null },
                select: { targetSkuId: true },
            });
            if (edges.length === 0)
                return [];
            const targetSkus = await this.db.productSku.findMany({
                where: { id: { in: edges.map((e) => e.targetSkuId) } },
                select: { productId: true },
                distinct: ['productId'],
            });
            return targetSkus.map((s) => s.productId);
        }
        return null;
    }
    async giftPoolProductIds() {
        const rows = await this.db.productLink.findMany({
            where: {
                type: 'free_gift',
                active: true,
                deletedAt: null,
                merchantKey: 0n,
                sourceProductId: null,
            },
            select: { targetProductId: true },
            distinct: ['targetProductId'],
        });
        return rows.map((r) => r.targetProductId);
    }
    async search(q) {
        const order = await this.db.order.findFirst({
            where: { id: q.orderId, deletedAt: null },
            select: { id: true, countryId: true, merchantKey: true },
        });
        if (!order)
            throw app_exception_1.AppException.notFound('Order not found');
        const search = (q.search ?? '').trim().slice(0, 60);
        const limit = Math.min(Math.max(q.limit ?? OrderPickerService_1.DEFAULT_LIMIT, 1), OrderPickerService_1.MAX_LIMIT);
        const version = await this.cache.version(sell_price_service_1.SELL_CFG_NS);
        const key = [
            'ord:picker:s3',
            `v${version}`,
            order.countryId,
            order.merchantKey.toString(),
            q.orderId.toString(),
            q.kind,
            (q.sourceSkuId ?? 0n).toString(),
            q.categoryId ?? 0,
            limit,
            search.toLowerCase(),
        ].join(':');
        return this.cache.getOrLoad(key, OrderPickerService_1.TTL, () => this.run(order, q.kind, search, q.categoryId ?? null, limit, q.sourceSkuId ?? null));
    }
    async run(order, kind, search, categoryId, limit, sourceSkuId) {
        const openedCross = kind === 'cross_sell' &&
            sourceSkuId != null &&
            (await this.sellPrices.openedSources([sourceSkuId])).has(sourceSkuId);
        const productIds = openedCross
            ? null
            : await this.eligibleProductIds(order.id, order.merchantKey, kind, sourceSkuId);
        if (productIds !== null && productIds.length === 0) {
            return { items: [], categories: [], hasMore: false };
        }
        const where = {
            countryId: order.countryId,
            merchantKey: order.merchantKey,
            active: true,
            deletedAt: null,
            ...(order.merchantKey === 0n ? { traderPrice: { not: null } } : {}),
            products: {
                deletedAt: null,
                ...(categoryId ? { categoryId } : {}),
            },
            ...(productIds ? { productId: { in: productIds } } : {}),
            ...(openedCross ? { id: { not: sourceSkuId } } : {}),
        };
        if (kind === 'free_gift') {
            const poolIds = await this.giftPoolProductIds();
            where.AND = [
                {
                    OR: [
                        { isFreeGift: true },
                        ...(poolIds.length ? [{ productId: { in: poolIds } }] : []),
                    ],
                },
            ];
        }
        if (search) {
            where.OR = [
                { skuList: { code: { contains: search } } },
                { products: { titleEn: { contains: search } } },
                { products: { titleAr: { contains: search } } },
                { products: { code: { contains: search } } },
            ];
        }
        const rows = await this.db.productSku.findMany({
            where,
            orderBy: [{ productId: 'asc' }, { id: 'asc' }],
            take: limit + 1,
            select: {
                id: true,
                productId: true,
                skuList: { select: { code: true } },
                varietyJson: true,
                traderPrice: true,
                stock: true,
                products: {
                    select: {
                        titleEn: true,
                        titleAr: true,
                        thumbnail: true,
                        categoryId: true,
                    },
                },
            },
        });
        const hasMore = rows.length > limit;
        const page = rows.slice(0, limit);
        const isPriced = kind === 'up_sell' || kind === 'cross_sell';
        const priceMap = !isPriced
            ? null
            : kind === 'cross_sell' && !openedCross
                ? await this.sellPrices.crossSellMap(order.merchantKey, sourceSkuId)
                : await this.sellPrices.upSellMap(order.merchantKey, page.map((s) => ({
                    id: s.id,
                    traderPrice: s.traderPrice ?? new generated_1.Prisma.Decimal(0),
                    countryId: order.countryId,
                })));
        let primaryMap = null;
        if (kind === 'primary' && order.merchantKey === 0n) {
            primaryMap = await this.sellPrices.primaryMap(page.map((s) => ({
                id: s.id,
                traderPrice: s.traderPrice ?? new generated_1.Prisma.Decimal(0),
                countryId: order.countryId,
            })));
        }
        else if (kind === 'primary') {
            primaryMap = await this.sellPrices.primaryMap(page.map((s) => ({
                id: s.id,
                traderPrice: s.traderPrice ?? new generated_1.Prisma.Decimal(0),
                countryId: order.countryId,
            })), order.merchantKey);
        }
        const items = [];
        for (const s of page) {
            let offerPrice = null;
            if (isPriced) {
                const resolved = priceMap.get(s.id);
                if (resolved === undefined)
                    continue;
                offerPrice = resolved;
            }
            const pm = primaryMap?.get(s.id) ?? null;
            items.push({
                skuId: s.id.toString(),
                productId: s.productId,
                code: s.skuList.code,
                titleEn: s.products.titleEn,
                titleAr: s.products.titleAr,
                variety: OrderPickerService_1.varietyLabel(s.varietyJson),
                thumbnail: s.products.thumbnail,
                categoryId: s.products.categoryId,
                offerPrice,
                primaryAutoPrice: pm?.suggested ?? null,
                primaryMinPrice: pm?.floor ?? null,
                stock: s.stock,
            });
        }
        return {
            items,
            categories: await this.categories(order, productIds),
            hasMore,
        };
    }
    async categories(order, productIds) {
        const groups = await this.db.productSku.findMany({
            where: {
                countryId: order.countryId,
                merchantKey: order.merchantKey,
                active: true,
                deletedAt: null,
                ...(order.merchantKey === 0n ? { traderPrice: { not: null } } : {}),
                products: { deletedAt: null, categoryId: { not: null } },
                ...(productIds ? { productId: { in: productIds } } : {}),
            },
            select: { products: { select: { categoryId: true } } },
            distinct: ['productId'],
            take: 500,
        });
        const ids = [
            ...new Set(groups
                .map((g) => g.products.categoryId)
                .filter((id) => id != null)),
        ];
        if (ids.length === 0)
            return [];
        const cats = await this.db.category.findMany({
            where: { id: { in: ids }, deletedAt: null, active: true },
            orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
            select: { id: true, nameEn: true, nameAr: true },
        });
        return cats;
    }
};
exports.OrderPickerService = OrderPickerService;
exports.OrderPickerService = OrderPickerService = OrderPickerService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        sell_price_service_1.SellPriceService])
], OrderPickerService);
//# sourceMappingURL=order-picker.service.js.map