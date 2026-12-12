import type { Response } from 'express';
import { type AuthedRequest } from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { OrderSheetService, type ReportRow } from './order-sheet.service';
interface ReportBody {
    rows?: Array<Partial<ReportRow>>;
}
export declare class OrderImportController {
    private readonly sheets;
    private readonly authz;
    constructor(sheets: OrderSheetService, authz: AuthzService);
    private gate;
    template(req: AuthedRequest, res: Response): Promise<void>;
    parse(req: AuthedRequest, name?: string): Promise<unknown>;
    report(req: AuthedRequest, res: Response, body: ReportBody): Promise<void>;
    private static sendWorkbook;
}
export {};
