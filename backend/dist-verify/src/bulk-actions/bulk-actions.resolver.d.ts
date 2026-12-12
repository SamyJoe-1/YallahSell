import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { BulkActionsService } from './bulk-actions.service';
import { BulkActionColumnModel, BulkActionMerchantModel, BulkActionResultModel, BulkActionRunInput } from './bulk-actions.models';
export declare class BulkActionsResolver {
    private readonly bulk;
    private readonly authz;
    constructor(bulk: BulkActionsService, authz: AuthzService);
    private gate;
    bulkActionColumns(action: string, me: AuthContextUser): Promise<BulkActionColumnModel[]>;
    bulkActionMerchants(action: string, me: AuthContextUser, search?: string): Promise<BulkActionMerchantModel[]>;
    bulkActionRun(input: BulkActionRunInput, me: AuthContextUser): Promise<BulkActionResultModel>;
}
