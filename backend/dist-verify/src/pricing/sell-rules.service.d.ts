import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
export interface SellRuleRow {
    merchantProfit: string | null;
    systemFee: string | null;
    autoUplift: string | null;
    operationFee?: string | null;
    primaryMargin?: unknown;
}
export interface SellBounds {
    floor: Prisma.Decimal | null;
    autoFill: Prisma.Decimal | null;
}
export interface PrimaryBounds {
    floor: Prisma.Decimal | null;
    auto: Prisma.Decimal | null;
}
export declare const SELL_RULES_KEY = "pricing:sellrules:all";
export declare const PRIVATE_RULES_NS = "sellrules-private";
export declare class SellRulesService {
    private readonly db;
    private readonly cache;
    private static readonly TTL;
    constructor(db: CatalogPrismaService, cache: CacheService);
    all(): Promise<Record<number, SellRuleRow>>;
    forMerchant(merchantKey: bigint): Promise<Record<number, SellRuleRow>>;
    private agencyOf;
    private load;
    bounds(countryId: number, traderPrice: Prisma.Decimal): Promise<SellBounds>;
    static derive(rules: SellRuleRow | undefined, traderPrice: Prisma.Decimal): SellBounds;
    primaryBounds(countryId: number, traderPrice: Prisma.Decimal): Promise<PrimaryBounds>;
    static derivePrimary(rules: SellRuleRow | undefined, traderPrice: Prisma.Decimal): PrimaryBounds;
    invalidate(): Promise<void>;
}
