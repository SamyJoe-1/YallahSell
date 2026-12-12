import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import type { Prisma as PrismaNS } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { SellRulesService } from './sell-rules.service';
export type PricedKind = 'up_sell' | 'cross_sell';
export declare const SELL_CFG_NS = "sellcfg";
export type SellPrice = {
    offered: true;
    unitPrice: PrismaNS.Decimal;
    configured: boolean;
} | {
    offered: false;
    reason: SellPriceRefusal;
};
export type SellPriceRefusal = 'no_wholesale_price' | 'no_country_rule' | 'no_cross_sell_link';
export type PrimaryPrice = {
    offered: true;
    suggested: PrismaNS.Decimal;
    floor: PrismaNS.Decimal | null;
    source: 'configured' | 'auto';
} | {
    offered: false;
    reason: 'no_country_rule';
};
export declare class SellPriceService {
    private readonly db;
    private readonly cache;
    private readonly rules;
    private static readonly TTL;
    constructor(db: CatalogPrismaService, cache: CacheService, rules: SellRulesService);
    private static key;
    private static primaryKey;
    private upSellConfigured;
    resolve(merchantKey: bigint, skuId: bigint, kind: PricedKind, traderPrice: PrismaNS.Decimal, countryId: number, sourceSkuId?: bigint): Promise<SellPrice>;
    upSellMap(merchantKey: bigint, skus: readonly {
        id: bigint;
        traderPrice: PrismaNS.Decimal | null;
        countryId: number;
    }[]): Promise<Map<bigint, string>>;
    resolvePrimary(merchantKey: bigint, skuId: bigint, traderPrice: PrismaNS.Decimal, countryId: number): Promise<PrimaryPrice>;
    primaryMap(skus: readonly {
        id: bigint;
        traderPrice: PrismaNS.Decimal;
        countryId: number;
    }[], merchantKey?: bigint): Promise<Map<bigint, {
        suggested: string;
        floor: string | null;
        source: 'configured' | 'auto';
    }>>;
    crossSellMap(merchantKey: bigint, sourceSkuId: bigint): Promise<Map<bigint, string>>;
    private privateAuto;
    openedSources(sourceSkuIds: readonly bigint[]): Promise<Set<bigint>>;
    openedPrice(merchantKey: bigint, skuId: bigint, traderPrice: PrismaNS.Decimal, countryId: number): Promise<PrismaNS.Decimal | null>;
    crossSellSources(merchantKey: bigint, sourceSkuIds: readonly bigint[]): Promise<Set<bigint>>;
    invalidateMany(merchantKey: bigint, skuIds: readonly bigint[]): Promise<void>;
    invalidateConfig(merchantKey: bigint, skuId?: bigint): Promise<void>;
}
