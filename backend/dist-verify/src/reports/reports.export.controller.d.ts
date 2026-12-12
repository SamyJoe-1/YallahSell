import type { Response } from 'express';
import { type AuthedRequest } from '../auth/guards/http-auth.guard';
import { ReportsExportService } from './report-export.service';
export declare class ReportsExportController {
    private readonly exports;
    constructor(exports: ReportsExportService);
    download(id: string, req: AuthedRequest, res: Response): Promise<void>;
}
