import type { Response } from 'express';
import { type AuthedRequest } from '../auth/guards/http-auth.guard';
import { InsightsExportService } from './insights-export.service';
export declare class InsightsExportController {
    private readonly exports;
    constructor(exports: InsightsExportService);
    download(id: string, req: AuthedRequest, res: Response): Promise<void>;
}
