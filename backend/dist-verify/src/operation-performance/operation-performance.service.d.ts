import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ReportFilterInput } from '../reports/reports.models';
import { OperationPerformancePayloadModel, OpOrdersPageInput, OpOrdersPageModel } from './operation-performance.models';
export declare class OperationPerformanceService {
    private readonly db;
    private readonly cache;
    private static readonly TTL;
    private skew;
    constructor(db: CatalogPrismaService, cache: CacheService);
    private toScope;
    private signature;
    private versions;
    cards(input: ReportFilterInput): Promise<OperationPerformancePayloadModel>;
    private buildCards;
    ordersPage(input: ReportFilterInput, pageInput: OpOrdersPageInput): Promise<OpOrdersPageModel>;
    private loadPage;
    private dbNow;
}
