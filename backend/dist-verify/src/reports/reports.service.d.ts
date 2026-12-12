import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ReportFilterInput, ReportPayloadModel } from './reports.models';
export declare class ReportsService {
    private readonly db;
    private readonly cache;
    private static readonly TTL;
    static readonly NS = "reports";
    private readonly logger;
    constructor(db: CatalogPrismaService, cache: CacheService);
    report(input: ReportFilterInput): Promise<ReportPayloadModel>;
    invalidate(): Promise<void>;
    private build;
    private querySummary;
    private queryTrend;
    private queryMarketRevenue;
    private queryMarketPerformance;
    private queryTopProducts;
    private countryLabels;
    private currencySymbolFor;
    private productInfo;
}
