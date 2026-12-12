import type { Response } from 'express';
import { type AuthedRequest } from '../auth/guards/http-auth.guard';
import { StockReportExportService } from './stock-report-export.service';
export declare class StockReportExportController {
    private readonly exports;
    constructor(exports: StockReportExportService);
    download(id: string, req: AuthedRequest, res: Response): Promise<void>;
}
