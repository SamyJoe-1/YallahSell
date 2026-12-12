import type { Response } from 'express';
import { type AuthedRequest } from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import type { StockSyncOutcome } from './qs-stock-sync.service';
export declare class QsStockSyncController {
    private readonly authz;
    private readonly url;
    constructor(authz: AuthzService);
    report(req: AuthedRequest, res: Response, body: {
        rows?: Array<Partial<StockSyncOutcome>>;
    }): Promise<void>;
}
