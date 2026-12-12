import { CacheService } from '../cache/cache.service';
import { PdfDocumentService } from '../export/pdf-document.service';
import { ExportJobModel } from '../admin/admin.models';
import { StockReportService } from './stock-report.service';
import { StockExportFormat, StockExportTable, StockReportFilterInput } from './stock-report.models';
export declare class StockReportExportService {
    private readonly stock;
    private readonly pdf;
    private readonly cache;
    private readonly logger;
    private static readonly NS;
    private static readonly TTL_SEC;
    private readonly dir;
    private readonly local;
    constructor(stock: StockReportService, pdf: PdfDocumentService, cache: CacheService);
    private key;
    private putState;
    private getState;
    start(ownerId: bigint, filter: StockReportFilterInput, table: StockExportTable, format: StockExportFormat, staff?: boolean): Promise<ExportJobModel>;
    job(id: string, ownerId: bigint): Promise<ExportJobModel>;
    take(id: string, ownerId: bigint): Promise<{
        buf: Buffer;
        filename: string;
    }>;
    private metaLines;
    private movementSections;
    private skuSections;
    private toModel;
}
