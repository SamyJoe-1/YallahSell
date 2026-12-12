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
var PricingService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PricingService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const cache_service_1 = require("../cache/cache.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const activity_service_1 = require("../activity/activity.service");
const authz_service_1 = require("../authz/authz.service");
const merchant_ref_1 = require("../common/merchant-ref");
const sell_price_service_1 = require("./sell-price.service");
const sell_rules_service_1 = require("./sell-rules.service");
const SKU_SELECT = {
    id: true,
    skuList: { select: { code: true } },
    varietyJson: true,
    countryId: true,
    productId: true,
    traderPrice: true,
    saleType: true,
    merchantKey: true,
    merchantId: true,
    isFreeGift: true,
    crossSellMode: true,
    country: { select: { code: true, currencySymbol: true } },
};
let PricingService = PricingService_1 = class PricingService {
    db;
    rules;
    sellPrices;
    activity;
    authz;
    cache;
    storefront;
    constructor(db, rules, sellPrices, activity, authz, cache, storefront) {
        this.db = db;
        this.rules = rules;
        this.sellPrices = sellPrices;
        this.activity = activity;
        this.authz = authz;
        this.cache = cache;
        this.storefront = storefront;
    }
    async invalidateCatalogViews() {
        await Promise.all([
            this.cache.bumpVersion('catalog'),
            this.cache.bumpVersion('admincount'),
            this.cache.bumpVersion('export'),
            this.cache.bumpVersion('sellcfg'),
        ]);
        this.storefront.publish(['catalog']);
    }
    static variety(json) {
        if (!json)
            return undefined;
        try {
            const parsed = JSON.parse(json);
            if (!parsed || typeof parsed !== 'object')
                return undefined;
            const parts = Object.values(parsed)
                .filter((v) => typeof v === 'string' && v.trim() !== '')
                .map((v) => v.trim());
            return parts.length ? parts.join(' / ') : undefined;
        }
        catch {
            return undefined;
        }
    }
    static parseMoney(raw, label) {
        if (raw === null || raw === undefined || raw.trim() === '')
            return null;
        let d;
        try {
            d = new generated_1.Prisma.Decimal(raw.trim());
        }
        catch {
            throw app_exception_1.AppException.validation(`${label} is not a number.`);
        }
        if (!d.isFinite() || d.isNegative()) {
            throw app_exception_1.AppException.validation(`${label} cannot be negative.`);
        }
        return d.toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
    }
    async productPricing(productId, viewerId) {
        const canViewPii = viewerId == null
            ? false
            : await this.authz.hasAll(viewerId, ['users.viewPii']);
        const product = await this.db.product.findFirst({
            where: { id: productId, deletedAt: null },
            select: { id: true, titleEn: true },
        });
        if (!product)
            throw app_exception_1.AppException.notFound('Product not found.');
        const perms = viewerId == null ? null : await this.authz.getEffectivePermissions(viewerId);
        const ownOnly = viewerId != null &&
            perms !== null &&
            perms.has('products.request') &&
            !perms.has('products.manage');
        const skus = await this.db.productSku.findMany({
            where: {
                productId,
                deletedAt: null,
                ...(ownOnly
                    ? { OR: [{ merchantId: viewerId }, { ownerSellerId: viewerId }] }
                    : {}),
            },
            orderBy: [{ merchantKey: 'asc' }, { countryId: 'asc' }, { id: 'asc' }],
            select: SKU_SELECT,
        });
        const stored = await this.db.productSellPrice.findMany({
            where: { productId, deletedAt: null },
            select: {
                skuId: true,
                merchantKey: true,
                sellPrice: true,
                upSellPrice: true,
            },
        });
        const byRow = new Map();
        for (const s of stored)
            byRow.set(`${s.merchantKey}:${s.skuId}`, s);
        const rules = await this.rules.all();
        const privRules = new Map();
        for (const k of new Set(skus.filter((s) => s.merchantKey !== 0n).map((s) => s.merchantKey))) {
            privRules.set(k.toString(), await this.rules.forMerchant(k));
        }
        const merchantLabels = await this.merchantLabels([...new Set(skus.map((s) => s.merchantId).filter((m) => m !== null))], canViewPii);
        const xsellCounts = await this.db.skuCrossSell.groupBy({
            by: ['sourceSkuId'],
            where: {
                sourceSkuId: { in: skus.map((s) => s.id) },
                active: true,
                deletedAt: null,
            },
            _count: { _all: true },
        });
        const countBySku = new Map(xsellCounts.map((x) => [x.sourceSkuId.toString(), x._count._all]));
        const unconfigured = new Set();
        const groups = new Map();
        for (const sku of skus) {
            const key = sku.merchantKey.toString();
            const platform = sku.merchantKey === 0n;
            let group = groups.get(key);
            if (!group) {
                group = {
                    merchantKey: key,
                    merchantLabel: platform
                        ? undefined
                        : (merchantLabels.get(sku.merchantId) ?? `#${key}`),
                    saleType: sku.saleType,
                    rows: [],
                };
                groups.set(key, group);
            }
            const row = byRow.get(`${key}:${sku.id}`);
            const cost = sku.traderPrice ?? new generated_1.Prisma.Decimal(0);
            const bounds = platform
                ? sell_rules_service_1.SellRulesService.derive(rules[sku.countryId], cost)
                : { floor: null, autoFill: null };
            const privAuto = platform
                ? null
                : sell_rules_service_1.SellRulesService.derivePrimary(privRules.get(key)?.[sku.countryId], cost).auto;
            const privUpAuto = platform
                ? null
                : sell_rules_service_1.SellRulesService.derive(privRules.get(key)?.[sku.countryId], cost).autoFill;
            const primary = platform
                ? sell_rules_service_1.SellRulesService.derivePrimary(rules[sku.countryId], cost)
                : { floor: null, auto: privAuto };
            if (platform && bounds.autoFill === null) {
                unconfigured.add(sku.country.code);
            }
            const out = {
                skuId: sku.id.toString(),
                code: sku.skuList.code,
                variety: PricingService_1.variety(sku.varietyJson),
                countryId: sku.countryId,
                countryCode: sku.country.code,
                currencySymbol: sku.country.currencySymbol ?? '',
                traderPrice: sku.traderPrice?.toFixed(2),
                sellPrice: row?.sellPrice?.toFixed(2),
                upSellPrice: row?.upSellPrice?.toFixed(2),
                crossSellCount: countBySku.get(sku.id.toString()) ?? 0,
                minPrice: bounds.floor?.toFixed(2),
                autoPrice: (platform ? bounds.autoFill : privUpAuto)?.toFixed(2),
                primaryMinPrice: primary.floor?.toFixed(2),
                primaryAutoPrice: primary.auto?.toFixed(2),
                isFreeGift: sku.isFreeGift,
                crossSellMode: sku.crossSellMode,
            };
            group.rows.push(out);
        }
        return {
            productId,
            title: product.titleEn,
            groups: [...groups.values()].sort((a, b) => a.merchantKey === '0' ? -1 : b.merchantKey === '0' ? 1 : a.merchantKey.localeCompare(b.merchantKey)),
            unconfiguredCountries: [...unconfigured].sort(),
        };
    }
    async merchantLabels(ids, canViewPii) {
        if (ids.length === 0)
            return new Map();
        const rows = await this.db.users.findMany({
            where: { id: { in: ids } },
            select: { id: true, username: true },
        });
        return new Map(rows.map((u) => [u.id, (0, merchant_ref_1.merchantRef)(u.id, u.username, canViewPii)]));
    }
    async saveProductPricing(input, actorId) {
        if (input.rows.length === 0)
            return 0;
        if (input.rows.length > 500) {
            throw app_exception_1.AppException.validation('Too many rows in one save.');
        }
        const skuIds = input.rows.map((r) => BigInt(r.skuId));
        const skus = await this.db.productSku.findMany({
            where: { id: { in: skuIds }, productId: input.productId, deletedAt: null },
            select: SKU_SELECT,
        });
        const bySku = new Map(skus.map((s) => [s.id, s]));
        const rules = await this.rules.all();
        const planned = [];
        for (const r of input.rows) {
            const skuId = BigInt(r.skuId);
            const sku = bySku.get(skuId);
            if (!sku) {
                throw app_exception_1.AppException.validation(`SKU ${r.skuId} is not part of this product.`);
            }
            if (sku.merchantKey.toString() !== r.merchantKey) {
                throw app_exception_1.AppException.validation(`SKU ${sku.skuList.code} does not belong to that account.`);
            }
            const mode = r.crossSellMode;
            if (mode !== 'selective' && mode !== 'opened') {
                throw app_exception_1.AppException.validation('Cross-sell mode must be selective or opened.');
            }
            const platform = sku.merchantKey === 0n;
            const sellPrice = PricingService_1.parseMoney(r.sellPrice, 'Price');
            const upSellPrice = PricingService_1.parseMoney(r.upSellPrice, 'Up-sell price');
            if (platform && sellPrice !== null) {
                const { floor } = sell_rules_service_1.SellRulesService.derivePrimary(rules[sku.countryId], sku.traderPrice ?? new generated_1.Prisma.Decimal(0));
                if (floor === null) {
                    throw app_exception_1.AppException.validation(`${sku.country.code} has no operation fee configured (Country fees form), so a primary selling price for ${sku.skuList.code} cannot be validated.`);
                }
                if (sellPrice.lessThan(floor)) {
                    throw app_exception_1.AppException.validation(`${sku.skuList.code}: the selling price cannot be below ${floor.toFixed(2)} (${sku.country.code}).`);
                }
            }
            if (platform && upSellPrice !== null) {
                const { floor } = sell_rules_service_1.SellRulesService.derive(rules[sku.countryId], sku.traderPrice ?? new generated_1.Prisma.Decimal(0));
                if (floor === null) {
                    throw app_exception_1.AppException.validation(`${sku.country.code} has no pricing amounts configured, so ${sku.skuList.code} cannot be priced. Set the merchant profit and system fee for that country first.`);
                }
                if (upSellPrice.lessThan(floor)) {
                    throw app_exception_1.AppException.validation(`${sku.skuList.code}: the up-sell price cannot be below ${floor.toFixed(2)} (${sku.country.code}).`);
                }
            }
            planned.push({
                skuId,
                merchantKey: sku.merchantKey,
                merchantId: sku.merchantId,
                countryId: sku.countryId,
                sellPrice,
                upSellPrice,
                isFreeGift: r.isFreeGift,
                freeGiftDirty: r.isFreeGift !== sku.isFreeGift,
                crossSellMode: mode,
                modeDirty: mode !== sku.crossSellMode,
            });
        }
        const touched = new Set();
        await this.db.$transaction(async (tx) => {
            for (const p of planned) {
                if (p.freeGiftDirty || p.modeDirty) {
                    await tx.productSku.update({
                        where: { id: p.skuId },
                        data: {
                            ...(p.freeGiftDirty ? { isFreeGift: p.isFreeGift } : {}),
                            ...(p.modeDirty ? { crossSellMode: p.crossSellMode } : {}),
                        },
                    });
                    touched.add(p.skuId.toString());
                }
                const existing = await tx.productSellPrice.findUnique({
                    where: {
                        merchantKey_skuId: { merchantKey: p.merchantKey, skuId: p.skuId },
                    },
                    select: { id: true },
                });
                if (p.sellPrice === null && p.upSellPrice === null) {
                    if (existing) {
                        await tx.productSellPrice.delete({ where: { id: existing.id } });
                        touched.add(p.skuId.toString());
                    }
                    continue;
                }
                await tx.productSellPrice.upsert({
                    where: {
                        merchantKey_skuId: { merchantKey: p.merchantKey, skuId: p.skuId },
                    },
                    create: {
                        merchantKey: p.merchantKey,
                        merchantId: p.merchantId,
                        skuId: p.skuId,
                        productId: input.productId,
                        countryId: p.countryId,
                        sellPrice: p.sellPrice,
                        upSellPrice: p.upSellPrice,
                    },
                    update: { sellPrice: p.sellPrice, upSellPrice: p.upSellPrice, active: true },
                });
                touched.add(p.skuId.toString());
            }
        });
        const keys = [...new Set(planned.map((p) => p.merchantKey))];
        for (const key of keys) {
            await this.sellPrices.invalidateMany(key, planned.filter((p) => p.merchantKey === key).map((p) => p.skuId));
        }
        await this.invalidateCatalogViews();
        const changed = touched.size;
        const giftChanges = planned.filter((p) => p.freeGiftDirty).length;
        this.activity.record({
            action: 'product.pricing_changed',
            entityType: 'product',
            entityId: BigInt(input.productId),
            summary: `Sell pricing updated for ${changed} SKU(s)` +
                (giftChanges ? `, free-gift flag changed on ${giftChanges}` : ''),
            actorId,
        });
        return changed;
    }
    async crossSellBoard(viewerId, sourceSkuId, merchantKey, search, onlySelected = false) {
        const platform = merchantKey === 0n;
        const term = (search ?? '').trim().slice(0, 60);
        if (!onlySelected && !(await this.authz.hasAll(viewerId, ['products.pricing']))) {
            throw app_exception_1.AppException.forbidden();
        }
        const source = await this.db.productSku.findFirst({
            where: { id: sourceSkuId, merchantKey, deletedAt: null },
            select: { id: true, skuList: { select: { code: true } }, countryId: true, country: { select: { code: true } } },
        });
        if (!source)
            throw app_exception_1.AppException.notFound('Source variant not found.');
        const edges = await this.db.skuCrossSell.findMany({
            where: { merchantKey, sourceSkuId, active: true, deletedAt: null },
            select: { targetSkuId: true, unitPrice: true },
        });
        const priced = new Map(edges.map((e) => [e.targetSkuId.toString(), e.unitPrice.toFixed(2)]));
        const linkedSkuIds = edges.map((e) => e.targetSkuId);
        const candidateSkus = await this.db.productSku.findMany({
            where: {
                merchantKey,
                active: true,
                deletedAt: null,
                traderPrice: { not: null },
                countryId: source.countryId,
                id: onlySelected
                    ? { in: linkedSkuIds.length ? linkedSkuIds : [-1n] }
                    : { not: sourceSkuId },
                products: {
                    deletedAt: null,
                    ...(platform ? { isDropshipping: true } : {}),
                    ...(term && !onlySelected
                        ? {
                            OR: [
                                { titleEn: { contains: term } },
                                { titleAr: { contains: term } },
                                { code: { contains: term } },
                            ],
                        }
                        : {}),
                },
            },
            orderBy: [{ productId: 'desc' }, { id: 'asc' }],
            take: onlySelected ? 500 : 30,
            select: {
                ...SKU_SELECT,
                products: { select: { id: true, titleEn: true, thumbnail: true } },
            },
        });
        const rules = await this.rules.all();
        const linkedProducts = new Set(candidateSkus
            .filter((s) => priced.has(s.id.toString()))
            .map((s) => s.productId));
        const byProduct = new Map();
        for (const sku of candidateSkus) {
            let card = byProduct.get(sku.productId);
            if (!card) {
                card = {
                    productId: sku.productId,
                    title: sku.products.titleEn,
                    thumbnail: sku.products.thumbnail ?? undefined,
                    selected: linkedProducts.has(sku.productId),
                    skus: [],
                };
                byProduct.set(sku.productId, card);
            }
            const bounds = platform
                ? sell_rules_service_1.SellRulesService.derive(rules[sku.countryId], sku.traderPrice ?? new generated_1.Prisma.Decimal(0))
                : { floor: null, autoFill: null };
            card.skus.push({
                skuId: sku.id.toString(),
                code: sku.skuList.code,
                variety: PricingService_1.variety(sku.varietyJson),
                countryId: sku.countryId,
                countryCode: sku.country.code,
                currencySymbol: sku.country.currencySymbol ?? '',
                traderPrice: sku.traderPrice?.toFixed(2),
                crossSellPrice: priced.get(sku.id.toString()),
                minPrice: bounds.floor?.toFixed(2),
                autoPrice: bounds.autoFill?.toFixed(2),
            });
        }
        return {
            sourceSkuId: source.id.toString(),
            sourceCode: source.skuList.code,
            countryCode: source.country.code,
            merchantKey: merchantKey.toString(),
            autoFill: platform,
            candidates: [...byProduct.values()],
        };
    }
    async saveCrossSell(input, actorId) {
        const merchantKey = BigInt(input.merchantKey);
        const platform = merchantKey === 0n;
        const sourceSkuId = BigInt(input.sourceSkuId);
        if (input.targets.length > 200) {
            throw app_exception_1.AppException.validation('Too many cross-sell targets in one save.');
        }
        const source = await this.db.productSku.findFirst({
            where: { id: sourceSkuId, merchantKey, deletedAt: null },
            select: { id: true, countryId: true, merchantId: true },
        });
        if (!source)
            throw app_exception_1.AppException.notFound('Source variant not found.');
        const skuIds = input.targets.map((t) => BigInt(t.skuId));
        const skus = skuIds.length
            ? await this.db.productSku.findMany({
                where: { id: { in: skuIds }, merchantKey, deletedAt: null },
                select: SKU_SELECT,
            })
            : [];
        const bySku = new Map(skus.map((s) => [s.id, s]));
        const rules = await this.rules.all();
        const planned = [];
        for (const t of input.targets) {
            const targetSkuId = BigInt(t.skuId);
            const sku = bySku.get(targetSkuId);
            if (!sku) {
                throw app_exception_1.AppException.validation(`SKU ${t.skuId} is not available to this account.`);
            }
            if (targetSkuId === sourceSkuId) {
                throw app_exception_1.AppException.validation('A variant cannot cross-sell itself.');
            }
            if (sku.countryId !== source.countryId) {
                throw app_exception_1.AppException.validation(`${sku.skuList.code} is in a different country and cannot be cross-sold from this variant.`);
            }
            const price = PricingService_1.parseMoney(t.price, 'Cross-sell price');
            if (price === null) {
                throw app_exception_1.AppException.validation(`${sku.skuList.code}: a selected cross-sell needs a price.`);
            }
            if (platform) {
                const { floor } = sell_rules_service_1.SellRulesService.derive(rules[sku.countryId], sku.traderPrice ?? new generated_1.Prisma.Decimal(0));
                if (floor === null) {
                    throw app_exception_1.AppException.validation(`${sku.country.code} has no pricing amounts configured, so ${sku.skuList.code} cannot be priced.`);
                }
                if (price.lessThan(floor)) {
                    throw app_exception_1.AppException.validation(`${sku.skuList.code}: the cross-sell price cannot be below ${floor.toFixed(2)} (${sku.country.code}).`);
                }
            }
            planned.push({ targetSkuId, price });
        }
        const keepIds = planned.map((p) => p.targetSkuId);
        await this.db.$transaction(async (tx) => {
            if (input.replace !== false) {
                await tx.skuCrossSell.updateMany({
                    where: {
                        merchantKey,
                        sourceSkuId,
                        deletedAt: null,
                        ...(keepIds.length ? { targetSkuId: { notIn: keepIds } } : {}),
                    },
                    data: { active: false },
                });
            }
            for (const p of planned) {
                await tx.skuCrossSell.upsert({
                    where: {
                        merchantKey_sourceSkuId_targetSkuId: {
                            merchantKey,
                            sourceSkuId,
                            targetSkuId: p.targetSkuId,
                        },
                    },
                    create: {
                        merchantKey,
                        merchantId: platform ? null : merchantKey,
                        sourceSkuId,
                        targetSkuId: p.targetSkuId,
                        countryId: source.countryId,
                        unitPrice: p.price,
                    },
                    update: { unitPrice: p.price, active: true, deletedAt: null },
                });
            }
        });
        await this.sellPrices.invalidateMany(merchantKey, [sourceSkuId]);
        await this.invalidateCatalogViews();
        this.activity.record({
            action: 'product.cross_sell_changed',
            entityType: 'product',
            entityId: sourceSkuId,
            summary: `Cross-sell list for SKU ${input.sourceSkuId} set to ${planned.length} variant(s)`,
            actorId,
        });
        return planned.length;
    }
};
exports.PricingService = PricingService;
exports.PricingService = PricingService = PricingService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        sell_rules_service_1.SellRulesService,
        sell_price_service_1.SellPriceService,
        activity_service_1.ActivityService,
        authz_service_1.AuthzService,
        cache_service_1.CacheService,
        storefront_publisher_service_1.StorefrontPublisherService])
], PricingService);
//# sourceMappingURL=pricing.service.js.map