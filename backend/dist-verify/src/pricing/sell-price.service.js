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
var SellPriceService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SellPriceService = exports.SELL_CFG_NS = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const sell_rules_service_1 = require("./sell-rules.service");
exports.SELL_CFG_NS = 'sellcfg';
let SellPriceService = class SellPriceService {
    static { SellPriceService_1 = this; }
    db;
    cache;
    rules;
    static TTL = 7 * 24 * 60 * 60;
    constructor(db, cache, rules) {
        this.db = db;
        this.cache = cache;
        this.rules = rules;
    }
    static key(merchantKey, skuId) {
        return `sell:price:${merchantKey.toString()}:${skuId.toString()}`;
    }
    static primaryKey(skuId) {
        return `sell:primary:${skuId.toString()}`;
    }
    async upSellConfigured(merchantKey, skuId) {
        return this.cache.getOrLoad(SellPriceService_1.key(merchantKey, skuId), SellPriceService_1.TTL, async () => {
            const row = await this.db.productSellPrice.findFirst({
                where: { merchantKey, skuId, active: true, deletedAt: null },
                select: { upSellPrice: true },
            });
            return row?.upSellPrice?.toFixed(2) ?? null;
        });
    }
    async resolve(merchantKey, skuId, kind, traderPrice, countryId, sourceSkuId) {
        if (kind === 'cross_sell') {
            if (sourceSkuId === undefined) {
                return { offered: false, reason: 'no_cross_sell_link' };
            }
            const edge = await this.db.skuCrossSell.findFirst({
                where: {
                    merchantKey,
                    sourceSkuId,
                    targetSkuId: skuId,
                    active: true,
                    deletedAt: null,
                },
                select: { unitPrice: true },
            });
            if (!edge)
                return { offered: false, reason: 'no_cross_sell_link' };
            return { offered: true, unitPrice: edge.unitPrice, configured: true };
        }
        const stored = await this.upSellConfigured(merchantKey, skuId);
        if (stored !== null) {
            return { offered: true, unitPrice: new generated_1.Prisma.Decimal(stored), configured: true };
        }
        if (merchantKey !== 0n) {
            const auto = await this.privateAuto(merchantKey, countryId, traderPrice);
            if (auto === null)
                return { offered: false, reason: 'no_wholesale_price' };
            return { offered: true, unitPrice: auto, configured: false };
        }
        const { autoFill } = await this.rules.bounds(countryId, traderPrice);
        if (autoFill === null)
            return { offered: false, reason: 'no_country_rule' };
        return { offered: true, unitPrice: autoFill, configured: false };
    }
    async upSellMap(merchantKey, skus) {
        const out = new Map();
        if (skus.length === 0)
            return out;
        const rows = await this.db.productSellPrice.findMany({
            where: {
                merchantKey,
                skuId: { in: skus.map((s) => s.id) },
                active: true,
                deletedAt: null,
            },
            select: { skuId: true, upSellPrice: true },
        });
        const seen = new Map();
        for (const r of rows)
            seen.set(r.skuId, r.upSellPrice?.toFixed(2) ?? null);
        const rules = await this.rules.forMerchant(merchantKey);
        for (const sku of skus) {
            const stored = seen.get(sku.id) ?? null;
            void this.cache
                .set(SellPriceService_1.key(merchantKey, sku.id), stored, SellPriceService_1.TTL)
                .catch(() => undefined);
            if (stored !== null) {
                out.set(sku.id, stored);
                continue;
            }
            if (sku.traderPrice === null)
                continue;
            if (merchantKey !== 0n) {
                const { autoFill } = sell_rules_service_1.SellRulesService.derive(rules[sku.countryId], sku.traderPrice);
                if (autoFill !== null)
                    out.set(sku.id, autoFill.toFixed(2));
                continue;
            }
            const { autoFill } = sell_rules_service_1.SellRulesService.derive(rules[sku.countryId], sku.traderPrice);
            if (autoFill !== null)
                out.set(sku.id, autoFill.toFixed(2));
        }
        return out;
    }
    async resolvePrimary(merchantKey, skuId, traderPrice, countryId) {
        const hit = (await this.primaryMap([{ id: skuId, traderPrice, countryId }], merchantKey)).get(skuId);
        if (!hit)
            return { offered: false, reason: 'no_country_rule' };
        return {
            offered: true,
            suggested: new generated_1.Prisma.Decimal(hit.suggested),
            floor: hit.floor === null ? null : new generated_1.Prisma.Decimal(hit.floor),
            source: hit.source,
        };
    }
    async primaryMap(skus, merchantKey = 0n) {
        const out = new Map();
        if (skus.length === 0)
            return out;
        const rows = await this.db.productSellPrice.findMany({
            where: {
                merchantKey,
                skuId: { in: skus.map((s) => s.id) },
                active: true,
                deletedAt: null,
            },
            select: { skuId: true, sellPrice: true },
        });
        const stored = new Map();
        for (const r of rows)
            stored.set(r.skuId, r.sellPrice?.toFixed(2) ?? null);
        const rules = await this.rules.forMerchant(merchantKey);
        for (const sku of skus) {
            const cfg = stored.get(sku.id) ?? null;
            if (merchantKey === 0n) {
                void this.cache
                    .set(SellPriceService_1.primaryKey(sku.id), cfg, SellPriceService_1.TTL)
                    .catch(() => undefined);
            }
            const b = sell_rules_service_1.SellRulesService.derivePrimary(rules[sku.countryId], sku.traderPrice);
            const floor = merchantKey === 0n ? (b.floor?.toFixed(2) ?? null) : null;
            if (cfg !== null) {
                out.set(sku.id, {
                    suggested: cfg,
                    floor,
                    source: 'configured',
                });
                continue;
            }
            if (b.auto === null)
                continue;
            out.set(sku.id, {
                suggested: b.auto.toFixed(2),
                floor,
                source: 'auto',
            });
        }
        return out;
    }
    async crossSellMap(merchantKey, sourceSkuId) {
        const edges = await this.db.skuCrossSell.findMany({
            where: { merchantKey, sourceSkuId, active: true, deletedAt: null },
            select: { targetSkuId: true, unitPrice: true },
        });
        return new Map(edges.map((e) => [e.targetSkuId, e.unitPrice.toFixed(2)]));
    }
    async privateAuto(merchantKey, countryId, traderPrice) {
        const rules = await this.rules.forMerchant(merchantKey);
        return sell_rules_service_1.SellRulesService.derive(rules[countryId], traderPrice).autoFill;
    }
    async openedSources(sourceSkuIds) {
        if (sourceSkuIds.length === 0)
            return new Set();
        const rows = await this.db.productSku.findMany({
            where: { id: { in: [...sourceSkuIds] }, crossSellMode: 'opened' },
            select: { id: true },
        });
        return new Set(rows.map((r) => r.id));
    }
    async openedPrice(merchantKey, skuId, traderPrice, countryId) {
        const r = await this.resolve(merchantKey, skuId, 'up_sell', traderPrice, countryId);
        return r.offered ? r.unitPrice : null;
    }
    async crossSellSources(merchantKey, sourceSkuIds) {
        if (sourceSkuIds.length === 0)
            return new Set();
        const rows = await this.db.skuCrossSell.findMany({
            where: {
                merchantKey,
                sourceSkuId: { in: [...sourceSkuIds] },
                active: true,
                deletedAt: null,
            },
            select: { sourceSkuId: true },
            distinct: ['sourceSkuId'],
        });
        const out = new Set(rows.map((r) => r.sourceSkuId));
        for (const id of await this.openedSources(sourceSkuIds))
            out.add(id);
        return out;
    }
    async invalidateMany(merchantKey, skuIds) {
        await Promise.all(skuIds.flatMap((id) => {
            const dels = [
                this.cache.del(SellPriceService_1.key(merchantKey, id)).catch(() => undefined),
            ];
            if (merchantKey === 0n) {
                dels.push(this.cache.del(SellPriceService_1.primaryKey(id)).catch(() => undefined));
            }
            return dels;
        }));
        await this.cache.bumpVersion(exports.SELL_CFG_NS);
    }
    async invalidateConfig(merchantKey, skuId) {
        if (skuId !== undefined) {
            await this.cache.del(SellPriceService_1.key(merchantKey, skuId));
            if (merchantKey === 0n) {
                await this.cache.del(SellPriceService_1.primaryKey(skuId));
            }
        }
        await this.cache.bumpVersion(exports.SELL_CFG_NS);
    }
};
exports.SellPriceService = SellPriceService;
exports.SellPriceService = SellPriceService = SellPriceService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        sell_rules_service_1.SellRulesService])
], SellPriceService);
//# sourceMappingURL=sell-price.service.js.map