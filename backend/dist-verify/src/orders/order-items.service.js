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
exports.OrderItemsService = void 0;
const order_money_rollup_service_1 = require("./order-money-rollup.service");
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const activity_service_1 = require("../activity/activity.service");
const cache_service_1 = require("../cache/cache.service");
const actor_label_service_1 = require("./actor-label.service");
const order_mutations_service_1 = require("./order-mutations.service");
const orders_cache_1 = require("./orders.cache");
const wallet_cache_1 = require("../wallet/wallet.cache");
const order_money_1 = require("./order-money");
const free_gift_ratio_1 = require("./free-gift-ratio");
const sell_price_service_1 = require("../pricing/sell-price.service");
const sell_rules_service_1 = require("../pricing/sell-rules.service");
let OrderItemsService = class OrderItemsService {
    db;
    mutations;
    activity;
    cache;
    actorLabels;
    sellPrices;
    sellRules;
    rollup;
    constructor(db, mutations, activity, cache, actorLabels, sellPrices, sellRules, rollup) {
        this.db = db;
        this.mutations = mutations;
        this.activity = activity;
        this.cache = cache;
        this.actorLabels = actorLabels;
        this.sellPrices = sellPrices;
        this.sellRules = sellRules;
        this.rollup = rollup;
    }
    async recompute(tx, orderId, keepLift = false) {
        const order = await tx.order.findUniqueOrThrow({
            where: { id: orderId },
            select: {
                primaryTotal: true,
                finalTotal: true,
                deductCost: true,
                feeFree: true,
                feePayerId: true,
                liftTotal: true,
            },
        });
        const lines = await tx.orderItem.findMany({
            where: { orderId },
            select: { kind: true, qty: true, unitCost: true, unitPrice: true },
        });
        const t = (0, order_money_1.rollUp)(lines, order.primaryTotal, order.deductCost);
        if (keepLift) {
            t.liftTotal = order.liftTotal;
            t.grandTotal = order.primaryTotal.add(order.liftTotal);
        }
        await tx.order.update({
            where: { id: orderId },
            data: {
                primaryCostTotal: t.primaryCostTotal,
                liftTotal: t.liftTotal,
                liftCostTotal: t.liftCostTotal,
                freeGiftCost: t.freeGiftCost,
                grandTotal: t.grandTotal,
                ...(order.finalTotal !== null ? { finalTotal: t.grandTotal } : {}),
            },
        });
    }
    async repricePrimary(tx, order) {
        const primaries = await tx.orderItem.findMany({
            where: { orderId: order.id, kind: 'primary' },
            select: { skuId: true, qty: true, unitCost: true, sku: { select: { countryId: true } } },
        });
        if (primaries.length === 0) {
            await tx.order.update({ where: { id: order.id }, data: { primaryTotal: new generated_1.Prisma.Decimal(0) } });
            return;
        }
        const upSells = await tx.orderItem.count({ where: { orderId: order.id, kind: 'up_sell' } });
        let total = new generated_1.Prisma.Decimal(0);
        for (const line of primaries) {
            const priced = await this.sellPrices.resolvePrimary(order.merchantKey, line.skuId, line.unitCost, line.sku.countryId);
            if (!priced.offered)
                return;
            let lineTotal = priced.suggested.mul(line.qty);
            if (primaries.length === 1 && upSells === 0 && line.qty > 1) {
                const cfg = await tx.productSellPrice.findFirst({
                    where: { merchantKey: order.merchantKey, skuId: line.skuId, active: true, deletedAt: null },
                    select: { sellPrice: true, upSellPrice: true },
                });
                if (cfg?.sellPrice && cfg.upSellPrice) {
                    lineTotal = cfg.sellPrice.add(cfg.upSellPrice.mul(line.qty - 1));
                }
            }
            total = total.add(lineTotal);
        }
        await tx.order.update({
            where: { id: order.id },
            data: { primaryTotal: total.toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP) },
        });
    }
    async openOrder(tx, orderId) {
        const order = await tx.order.findFirst({
            where: { id: orderId, deletedAt: null },
            select: {
                id: true,
                status: true,
                merchantKey: true,
                countryId: true,
            },
        });
        if (!order)
            throw app_exception_1.AppException.notFound('Order not found');
        this.mutations.assertItemsEditable(order.status);
        return order;
    }
    async resolveSku(tx, skuId, merchantKey, countryId) {
        const sku = await tx.productSku.findFirst({
            where: { id: skuId, deletedAt: null, active: true },
            select: {
                id: true,
                productId: true,
                countryId: true,
                merchantKey: true,
                traderPrice: true,
                skuList: { select: { code: true } },
                isFreeGift: true,
                saleType: true,
            },
        });
        if (!sku)
            throw app_exception_1.AppException.notFound('Product variant not found');
        if (sku.merchantKey !== merchantKey) {
            throw app_exception_1.AppException.forbidden('That product belongs to a different stock pool and cannot be added to this order');
        }
        if (sku.countryId !== countryId) {
            throw app_exception_1.AppException.validation('That product is not sold in this order’s country');
        }
        if (sku.saleType === 'dropshipping' && sku.traderPrice === null) {
            throw app_exception_1.AppException.validation('That variant has no price set and cannot be sold');
        }
        return sku;
    }
    async vetOverride(raw, merchantKey, countryId, traderPrice) {
        if (merchantKey !== 0n) {
            throw app_exception_1.AppException.validation('A Services line is priced by the merchant and cannot be repriced here');
        }
        let value;
        try {
            value = new generated_1.Prisma.Decimal(raw);
        }
        catch {
            throw app_exception_1.AppException.validation('Price is not a number');
        }
        if (!value.isFinite() || value.isNegative()) {
            throw app_exception_1.AppException.validation('Price cannot be negative');
        }
        value = value.toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
        const { floor } = await this.sellRules.bounds(countryId, traderPrice);
        if (floor === null) {
            throw app_exception_1.AppException.validation('This country has no pricing amounts configured, so a price cannot be checked');
        }
        if (value.lessThan(floor)) {
            throw app_exception_1.AppException.validation(`Price cannot be below ${floor.toFixed(2)}`);
        }
        return value;
    }
    async addItem(input, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        await this.db.$transaction(async (tx) => {
            const order = await this.openOrder(tx, input.orderId);
            const sku = await this.resolveSku(tx, input.skuId, order.merchantKey, order.countryId);
            const traderPrice = sku.traderPrice ?? new generated_1.Prisma.Decimal(0);
            if (input.qty <= 0) {
                throw app_exception_1.AppException.validation('Quantity must be at least 1');
            }
            if (input.kind === 'up_sell') {
                const isOnOrder = await tx.orderItem.findFirst({
                    where: { orderId: order.id, skuId: sku.id, kind: 'primary' },
                    select: { id: true },
                });
                if (!isOnOrder) {
                    throw app_exception_1.AppException.validation('An up-sell adds units of a product already on the order');
                }
            }
            let crossSellPrice = null;
            if (input.kind === 'cross_sell') {
                const primarySkuIds = (await tx.orderItem.findMany({
                    where: { orderId: order.id, kind: 'primary' },
                    select: { skuId: true },
                    distinct: ['skuId'],
                })).map((r) => r.skuId);
                const edge = primarySkuIds.length
                    ? await tx.skuCrossSell.findFirst({
                        where: {
                            merchantKey: order.merchantKey,
                            targetSkuId: sku.id,
                            sourceSkuId: { in: primarySkuIds },
                            active: true,
                            deletedAt: null,
                        },
                        select: { unitPrice: true },
                    })
                    : null;
                if (edge) {
                    crossSellPrice = edge.unitPrice;
                }
                else {
                    const opened = primarySkuIds.length
                        ? await tx.productSku.findFirst({
                            where: {
                                id: { in: primarySkuIds },
                                crossSellMode: 'opened',
                                merchantKey: order.merchantKey,
                                countryId: order.countryId,
                            },
                            select: { id: true },
                        })
                        : null;
                    const openedPrice = opened
                        ? await this.sellPrices.openedPrice(order.merchantKey, sku.id, traderPrice, sku.countryId)
                        : null;
                    if (!openedPrice) {
                        throw app_exception_1.AppException.validation('That variant is not offered as a cross-sell for anything on this order');
                    }
                    crossSellPrice = openedPrice;
                }
            }
            if (input.kind === 'free_gift') {
                if (!sku.isFreeGift) {
                    const gift = await tx.productLink.findFirst({
                        where: {
                            type: 'free_gift',
                            active: true,
                            deletedAt: null,
                            sourceProductId: null,
                            targetProductId: sku.productId,
                        },
                        select: { id: true },
                    });
                    if (!gift) {
                        throw app_exception_1.AppException.validation('That product is not available as a free gift');
                    }
                }
                const grouped = await tx.orderItem.groupBy({
                    by: ['kind'],
                    where: { orderId: order.id, kind: { in: ['up_sell', 'free_gift'] } },
                    _sum: { qty: true },
                });
                const sumOf = (k) => grouped.find((g) => g.kind === k)?._sum.qty ?? 0;
                const ratioErr = (0, free_gift_ratio_1.giftRatioError)(sumOf('up_sell'), sumOf('free_gift') + input.qty);
                if (ratioErr)
                    throw app_exception_1.AppException.validation(ratioErr);
            }
            let unitPrice;
            const rateBp = 0;
            const override = input.unitPrice != null && input.unitPrice !== '' ? input.unitPrice : null;
            if (override !== null &&
                (input.kind === 'up_sell' || input.kind === 'cross_sell') &&
                !input.canEditPrice) {
                throw app_exception_1.AppException.forbidden('You are not allowed to change the up-sell / cross-sell price');
            }
            if (input.kind === 'primary') {
                unitPrice = null;
            }
            else if (input.kind === 'free_gift') {
                unitPrice = new generated_1.Prisma.Decimal(0);
            }
            else if (input.kind === 'cross_sell') {
                unitPrice =
                    override !== null
                        ? await this.vetOverride(override, order.merchantKey, sku.countryId, traderPrice)
                        : crossSellPrice;
            }
            else if (override !== null) {
                unitPrice = await this.vetOverride(override, order.merchantKey, sku.countryId, traderPrice);
            }
            else {
                const priced = await this.sellPrices.resolve(order.merchantKey, sku.id, 'up_sell', traderPrice, sku.countryId);
                if (!priced.offered) {
                    throw app_exception_1.AppException.validation(priced.reason === 'no_country_rule'
                        ? 'This country has no pricing amounts configured, so that line cannot be priced'
                        : 'This account has no up-sell price set for that variant');
                }
                unitPrice = priced.unitPrice;
            }
            const lineTotal = unitPrice
                ? unitPrice.mul(new generated_1.Prisma.Decimal(input.qty))
                : new generated_1.Prisma.Decimal(0);
            await tx.orderItem.upsert({
                where: {
                    orderId_skuId_kind: {
                        orderId: order.id,
                        skuId: sku.id,
                        kind: input.kind,
                    },
                },
                create: {
                    orderId: order.id,
                    skuId: sku.id,
                    productId: sku.productId,
                    kind: input.kind,
                    merchantKey: order.merchantKey,
                    qty: input.qty,
                    unitCost: traderPrice,
                    unitPrice,
                    rateBp,
                    lineTotal,
                },
                update: {
                    qty: { increment: input.qty },
                },
            });
            if (input.kind === 'primary') {
                await this.repricePrimary(tx, order);
            }
            await this.recompute(tx, order.id);
            this.activity.record({
                action: 'order.items_changed',
                entityType: 'order',
                entityId: order.id,
                entityLabel: String(order.id),
                summary: `Added ${input.qty} × ${sku.skuList.code} as ${input.kind}`,
                actorId,
                actorLabel,
            });
        });
        await this.cache.del((0, orders_cache_1.orderCacheKey)(input.orderId), (0, orders_cache_1.orderFinKey)(input.orderId));
        await (0, orders_cache_1.bumpOrderViews)(this.cache);
        await this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
        this.rollup.touch([input.orderId]);
        await this.cache.bumpVersion(wallet_cache_1.WALLET_LIST_NS);
    }
    async updateItem(itemId, patch, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        let orderId;
        await this.db.$transaction(async (tx) => {
            const item = await tx.orderItem.findUnique({
                where: { id: itemId },
                select: {
                    id: true,
                    orderId: true,
                    kind: true,
                    skuId: true,
                    qty: true,
                    unitPrice: true,
                    unitCost: true,
                    sku: { select: { countryId: true } },
                },
            });
            if (!item)
                throw app_exception_1.AppException.notFound('Order line not found');
            orderId = item.orderId;
            const order = await this.openOrder(tx, item.orderId);
            const qty = patch.qty ?? item.qty;
            if (qty <= 0)
                throw app_exception_1.AppException.validation('Quantity must be at least 1');
            if (item.kind === 'free_gift' && qty > item.qty) {
                const grouped = await tx.orderItem.groupBy({
                    by: ['kind'],
                    where: {
                        orderId: item.orderId,
                        kind: { in: ['up_sell', 'free_gift'] },
                    },
                    _sum: { qty: true },
                });
                const sumOf = (k) => grouped.find((g) => g.kind === k)?._sum.qty ?? 0;
                const ratioErr = (0, free_gift_ratio_1.giftRatioError)(sumOf('up_sell'), sumOf('free_gift') - item.qty + qty);
                if (ratioErr)
                    throw app_exception_1.AppException.validation(ratioErr);
            }
            let unitPrice = item.unitPrice;
            if (patch.unitPrice != null && patch.unitPrice !== '') {
                if (item.kind === 'primary') {
                    throw app_exception_1.AppException.validation('Primary lines are not priced individually — edit the order total instead');
                }
                if (item.kind === 'free_gift') {
                    throw app_exception_1.AppException.validation('A free gift is free');
                }
                if (!patch.canEditPrice) {
                    throw app_exception_1.AppException.forbidden('You are not allowed to change the up-sell / cross-sell price');
                }
                unitPrice = await this.vetOverride(patch.unitPrice, order.merchantKey, item.sku.countryId, item.unitCost);
            }
            await tx.orderItem.update({
                where: { id: itemId },
                data: {
                    qty,
                    unitPrice,
                    lineTotal: unitPrice
                        ? unitPrice.mul(new generated_1.Prisma.Decimal(qty))
                        : new generated_1.Prisma.Decimal(0),
                },
            });
            if (item.kind === 'primary' && qty !== item.qty) {
                await this.repricePrimary(tx, order);
            }
            await this.recompute(tx, item.orderId);
            this.activity.record({
                action: 'order.items_changed',
                entityType: 'order',
                entityId: order.id,
                entityLabel: String(order.id),
                summary: `Line ${itemId} updated (qty ${item.qty} → ${qty})`,
                actorId,
                actorLabel,
            });
        });
        await this.cache.del((0, orders_cache_1.orderCacheKey)(orderId), (0, orders_cache_1.orderFinKey)(orderId));
        await (0, orders_cache_1.bumpOrderViews)(this.cache);
        await this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
        this.rollup.touch([orderId]);
        await this.cache.bumpVersion(wallet_cache_1.WALLET_LIST_NS);
    }
    async removeItem(itemId, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        let orderId;
        await this.db.$transaction(async (tx) => {
            const item = await tx.orderItem.findUnique({
                where: { id: itemId },
                select: { id: true, orderId: true, kind: true, skuId: true },
            });
            if (!item)
                throw app_exception_1.AppException.notFound('Order line not found');
            orderId = item.orderId;
            const order = await this.openOrder(tx, item.orderId);
            if (item.kind === 'primary') {
                await tx.orderItem.deleteMany({
                    where: { orderId: item.orderId, skuId: item.skuId, kind: 'up_sell' },
                });
            }
            await tx.orderItem.delete({ where: { id: itemId } });
            if (item.kind === 'primary')
                await this.repricePrimary(tx, order);
            await this.recompute(tx, item.orderId);
            this.activity.record({
                action: 'order.items_changed',
                entityType: 'order',
                entityId: order.id,
                entityLabel: String(order.id),
                summary: `Removed ${item.kind} line ${itemId}`,
                actorId,
                actorLabel,
            });
        });
        await this.cache.del((0, orders_cache_1.orderCacheKey)(orderId), (0, orders_cache_1.orderFinKey)(orderId));
        await (0, orders_cache_1.bumpOrderViews)(this.cache);
        await this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
        this.rollup.touch([orderId]);
        await this.cache.bumpVersion(wallet_cache_1.WALLET_LIST_NS);
    }
    async setPrimaryTotal(orderId, total, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        await this.db.$transaction(async (tx) => {
            const order = await this.openOrder(tx, orderId);
            const value = new generated_1.Prisma.Decimal(total);
            if (value.isNegative()) {
                throw app_exception_1.AppException.validation('Order total cannot be negative');
            }
            if (order.merchantKey === 0n) {
                const primaries = await tx.orderItem.findMany({
                    where: { orderId, kind: 'primary' },
                    select: { qty: true, unitCost: true },
                });
                if (primaries.length === 1 && primaries[0].qty > 0) {
                    const { floor } = await this.sellRules.primaryBounds(order.countryId, primaries[0].unitCost);
                    if (floor !== null) {
                        const minTotal = floor
                            .mul(primaries[0].qty)
                            .toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
                        if (value.lessThan(minTotal)) {
                            throw app_exception_1.AppException.validation(`Order total cannot be below ${minTotal.toFixed(2)} — ` +
                                `${floor.toFixed(2)} (product cost + operation) per piece × ${primaries[0].qty}`);
                        }
                    }
                }
            }
            const before = await tx.order.findUniqueOrThrow({
                where: { id: orderId },
                select: { primaryTotal: true },
            });
            await tx.order.update({
                where: { id: orderId },
                data: { primaryTotal: value },
            });
            const gate = await tx.order.findUniqueOrThrow({
                where: { id: orderId },
                select: { feeProfileId: true, financeManaged: true },
            });
            await this.recompute(tx, orderId, gate.feeProfileId !== null && gate.financeManaged);
            this.activity.record({
                action: 'order.items_changed',
                entityType: 'order',
                entityId: order.id,
                entityLabel: String(order.id),
                summary: `Order total set to ${value.toFixed(2)}`,
                diff: { primaryTotal: [before.primaryTotal.toFixed(2), value.toFixed(2)] },
                actorId,
                actorLabel,
            });
        });
        await this.cache.del((0, orders_cache_1.orderCacheKey)(orderId), (0, orders_cache_1.orderFinKey)(orderId));
        await (0, orders_cache_1.bumpOrderViews)(this.cache);
        await this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
        this.rollup.touch([orderId]);
        await this.cache.bumpVersion(wallet_cache_1.WALLET_LIST_NS);
    }
    async setFinalTotal(orderId, total, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        await this.db.$transaction((tx) => this.applyFinalTotal(tx, orderId, total, actorId, actorLabel));
        await this.afterFinalTotalChange(orderId);
    }
    async applyFinalTotal(tx, orderId, total, actorId, actorLabel) {
        {
            const order = await tx.order.findFirst({
                where: { id: orderId, deletedAt: null },
                select: {
                    id: true,
                    closedAt: true,
                    primaryTotal: true,
                    grandTotal: true,
                    finalTotal: true,
                    liftTotal: true,
                    status: true,
                    feeProfileId: true,
                    financeManaged: true,
                },
            });
            if (!order)
                throw app_exception_1.AppException.notFound('Order not found');
            if (order.closedAt) {
                throw app_exception_1.AppException.validation('This order is closed — its final price can no longer change');
            }
            let value = null;
            if (total !== null && total.trim() !== '') {
                value = new generated_1.Prisma.Decimal(total);
                if (value.isNegative()) {
                    throw app_exception_1.AppException.validation('Final price cannot be negative');
                }
                if (value.lessThan(order.primaryTotal)) {
                    throw app_exception_1.AppException.validation(`The final price cannot be below the order total (${order.primaryTotal.toFixed(2)})`);
                }
            }
            const gated = order.feeProfileId !== null &&
                order.financeManaged &&
                !['delivered', 'returned', 'cancelled'].includes(order.status);
            const syncLift = value !== null && gated;
            await tx.order.update({
                where: { id: orderId },
                data: {
                    finalTotal: value,
                    ...(syncLift && value !== null
                        ? { liftTotal: value.sub(order.primaryTotal), grandTotal: value }
                        : {}),
                },
            });
            if (value === null && gated)
                await this.recompute(tx, orderId);
            this.activity.record({
                action: 'order.final_total_changed',
                entityType: 'order',
                entityId: order.id,
                entityLabel: String(order.id),
                summary: value === null
                    ? 'Final price cleared — the customer pays the order total'
                    : `Final price set to ${value.toFixed(2)}`,
                diff: {
                    finalTotal: [
                        order.finalTotal ? order.finalTotal.toFixed(2) : null,
                        value ? value.toFixed(2) : null,
                    ],
                },
                actorId,
                actorLabel,
            });
        }
    }
    async afterFinalTotalChange(orderId) {
        await this.cache.del((0, orders_cache_1.orderCacheKey)(orderId), (0, orders_cache_1.orderFinKey)(orderId));
        await (0, orders_cache_1.bumpOrderViews)(this.cache);
        await this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
        this.rollup.touch([orderId]);
        await this.cache.bumpVersion(wallet_cache_1.WALLET_LIST_NS);
    }
    async crossSellOptions(orderId) {
        const order = await this.db.order.findFirst({
            where: { id: orderId, deletedAt: null },
            select: { merchantKey: true },
        });
        if (!order)
            return [];
        const primarySkuIds = (await this.db.orderItem.findMany({
            where: { orderId, kind: 'primary' },
            select: { skuId: true },
            distinct: ['skuId'],
        })).map((r) => r.skuId);
        if (primarySkuIds.length === 0)
            return [];
        const edges = await this.db.skuCrossSell.findMany({
            where: {
                merchantKey: order.merchantKey,
                sourceSkuId: { in: primarySkuIds },
                active: true,
                deletedAt: null,
            },
            select: { targetSkuId: true },
        });
        if (edges.length === 0)
            return [];
        const targets = await this.db.productSku.findMany({
            where: { id: { in: edges.map((e) => e.targetSkuId) } },
            select: {
                productId: true,
                products: { select: { id: true, titleEn: true, slug: true } },
            },
            distinct: ['productId'],
        });
        return targets.map((s) => ({
            targetProductId: s.productId,
            target: s.products,
        }));
    }
    async freeGiftOptions() {
        return this.db.productLink.findMany({
            where: {
                type: 'free_gift',
                active: true,
                deletedAt: null,
                sourceProductId: null,
            },
            orderBy: { sortOrder: 'asc' },
            select: {
                targetProductId: true,
                target: { select: { id: true, titleEn: true, slug: true } },
            },
        });
    }
};
exports.OrderItemsService = OrderItemsService;
exports.OrderItemsService = OrderItemsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        order_mutations_service_1.OrderMutationsService,
        activity_service_1.ActivityService,
        cache_service_1.CacheService,
        actor_label_service_1.ActorLabelService,
        sell_price_service_1.SellPriceService,
        sell_rules_service_1.SellRulesService,
        order_money_rollup_service_1.OrderMoneyRollupService])
], OrderItemsService);
//# sourceMappingURL=order-items.service.js.map