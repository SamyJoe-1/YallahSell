import type { Response } from 'express';
import { type AuthedRequest } from '../auth/guards/http-auth.guard';
import { AdminExportService } from './admin.export.service';
export declare class ExportLinkController {
    private readonly exports;
    constructor(exports: AdminExportService);
    open(token: string, res: Response): Promise<void>;
}
export declare class AdminExportController {
    private readonly exports;
    constructor(exports: AdminExportService);
    download(id: string, req: AuthedRequest, res: Response): Promise<void>;
}
