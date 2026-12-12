import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ReportFilterInput } from '../reports/reports.models';
import { InsightsPayloadModel } from './insights.models';
export interface StatusChildDef {
    key: string;
    label: string;
    statuses: readonly string[];
}
export declare const STATUS_GROUPS: ReadonlyArray<{
    key: string;
    label: string;
    statuses: readonly string[];
    children?: readonly StatusChildDef[];
}>;
export declare class InsightsService {
    private readonly db;
    private readonly cache;
    private static readonly TTL;
    private static readonly PRODUCT_TTL;
    static readonly NS = "insights";
    private readonly logger;
    constructor(db: CatalogPrismaService, cache: CacheService);
    insights(input: ReportFilterInput, viewNames?: boolean): Promise<InsightsPayloadModel>;
    private marketplaceCounts;
    private countMerchantOwnProducts;
    invalidate(): Promise<void>;
    private build;
    private foldContacts;
    private buildAgents;
    private buildMerchants;
    private queryMerchants;
    private queryCore;
    private queryStatusCounts;
    private queryTrend;
    private queryContactsTrend;
    private queryContacts;
    private queryAgentOrders;
    private queryAgentCalls;
    private queryCallLoad;
    private countMarketplaceProducts;
    private countProducts;
    private currencySymbolFor;
}
