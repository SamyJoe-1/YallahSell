import type { Response } from 'express';
import { type AuthedRequest } from '../auth/guards/http-auth.guard';
import { AgentsPerformanceExportService } from './agents-performance-export.service';
export declare class AgentsPerformanceExportController {
    private readonly exports;
    constructor(exports: AgentsPerformanceExportService);
    download(id: string, req: AuthedRequest, res: Response): Promise<void>;
}
