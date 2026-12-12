import { type AuthedRequest } from '../auth/guards/http-auth.guard';
import { AuthzService } from '../authz/authz.service';
import { OrderSheetService } from '../orders/order-sheet.service';
export declare class BulkActionsController {
    private readonly sheets;
    private readonly authz;
    constructor(sheets: OrderSheetService, authz: AuthzService);
    parse(req: AuthedRequest, name?: string, action?: string): Promise<unknown>;
}
