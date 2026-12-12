import { CacheService } from '../cache/cache.service';
import { PdfDocumentService } from '../export/pdf-document.service';
import { ExportJobModel } from '../admin/admin.models';
import { ReportFilterInput } from '../reports/reports.models';
import { InsightsService } from './insights.service';
export declare class InsightsExportService {
    private readonly insights;
    private readonly pdf;
    private readonly cache;
    private readonly logger;
    private static readonly NS;
    private static readonly TTL_SEC;
    private readonly dir;
    private readonly local;
    constructor(insights: InsightsService, pdf: PdfDocumentService, cache: CacheService);
    private key;
    private putState;
    private getState;
    start(ownerId: bigint, filter: ReportFilterInput, viewNames?: boolean): Promise<ExportJobModel>;
    job(id: string, ownerId: bigint): Promise<ExportJobModel>;
    take(id: string, ownerId: bigint): Promise<{
        buf: Buffer;
        filename: string;
    }>;
    private metaLines;
    private sections;
    private toModel;
}
