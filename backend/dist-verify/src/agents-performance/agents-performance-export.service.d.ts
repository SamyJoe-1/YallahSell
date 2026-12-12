import { CacheService } from '../cache/cache.service';
import { PdfDocumentService } from '../export/pdf-document.service';
import { ExportJobModel } from '../admin/admin.models';
import { ReportFilterInput } from '../reports/reports.models';
import { AgentsPerformanceService } from './agents-performance.service';
export declare class AgentsPerformanceExportService {
    private readonly service;
    private readonly pdf;
    private readonly cache;
    private readonly logger;
    private static readonly NS;
    private static readonly TTL_SEC;
    private readonly dir;
    private readonly local;
    constructor(service: AgentsPerformanceService, pdf: PdfDocumentService, cache: CacheService);
    private key;
    private putState;
    private getState;
    start(ownerId: bigint, filter: ReportFilterInput): Promise<ExportJobModel>;
    job(id: string, ownerId: bigint): Promise<ExportJobModel>;
    take(id: string, ownerId: bigint): Promise<{
        buf: Buffer;
        filename: string;
    }>;
    private metaLines;
    private sections;
    private toModel;
}
