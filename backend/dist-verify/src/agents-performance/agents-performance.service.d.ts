import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ReportFilterInput } from '../reports/reports.models';
import { AgentPerfPayloadModel } from './agents-performance.models';
export declare class AgentsPerformanceService {
    private readonly db;
    private readonly cache;
    private static readonly TTL;
    static readonly NS = "agentperf";
    private readonly logger;
    constructor(db: CatalogPrismaService, cache: CacheService);
    agentsPerformance(input: ReportFilterInput): Promise<AgentPerfPayloadModel>;
    invalidate(): Promise<void>;
    private build;
    private sumCells;
    private mergeCells;
    private people;
    private resolveCurrency;
    private currencySymbolFor;
    private queryOrderDays;
    private queryContactDays;
}
