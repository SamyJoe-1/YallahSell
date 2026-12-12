import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { StockMovementPageModel, StockMovementQueryArgs, StockReportFilterInput, StockSkuPageModel, StockSkuQueryArgs } from './stock-report.models';
export declare class StockReportService {
    private readonly db;
    private readonly cache;
    private static readonly TTL;
    static readonly NS = "reports";
    private readonly logger;
    constructor(db: CatalogPrismaService, cache: CacheService);
    movements(input: StockReportFilterInput, args: StockMovementQueryArgs): Promise<StockMovementPageModel>;
    private buildMovements;
    skus(input: StockReportFilterInput, args: StockSkuQueryArgs, staff?: boolean): Promise<StockSkuPageModel>;
    private buildSkus;
    searchSkus(q: string, merchantId?: string, agencyIds?: bigint[]): Promise<{
        id: string;
        code: string;
        productTitle: string;
        variety?: string;
    }[]>;
    searchProducts(q: string, merchantId?: string, agencyIds?: bigint[]): Promise<{
        id: string;
        title: string;
    }[]>;
    private scopeOf;
    private sig;
}
