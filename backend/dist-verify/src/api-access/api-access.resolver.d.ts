import type { AuthContextUser } from '../auth/auth.types';
import { ApiAccessService } from './api-access.service';
import { ApiAccessEnabledArgs, ApiAccessIdArgs, ApiAccessKeyPageModel, ApiAccessLimitArgs, ApiAccessListArgs, ApiAccessLogPageModel, ApiAccessLogsArgs, ApiAccessMerchantArgs, ApiAccessSecretModel } from './api-access.models';
declare class ApiAccessIpArgs {
    ip: string;
}
export declare class ApiAccessResolver {
    private readonly svc;
    constructor(svc: ApiAccessService);
    apiAccessKeys(a: ApiAccessListArgs): Promise<ApiAccessKeyPageModel>;
    apiAccessLogs(a: ApiAccessLogsArgs): Promise<ApiAccessLogPageModel>;
    apiAccessGenerate(a: ApiAccessMerchantArgs, me: AuthContextUser): Promise<ApiAccessSecretModel>;
    apiAccessRegenerate(a: ApiAccessIdArgs, me: AuthContextUser): Promise<ApiAccessSecretModel>;
    apiAccessSetEnabled(a: ApiAccessEnabledArgs): Promise<boolean>;
    apiAccessSetMarketplace(a: ApiAccessEnabledArgs): Promise<boolean>;
    apiAccessSetBulkOrders(a: ApiAccessEnabledArgs): Promise<boolean>;
    apiAccessSetLimit(a: ApiAccessLimitArgs): Promise<boolean>;
    apiAccessDelete(a: ApiAccessIdArgs, me: AuthContextUser): Promise<boolean>;
    apiAccessUnblock(a: ApiAccessIdArgs): Promise<boolean>;
    apiAccessUnblockIp(a: ApiAccessIpArgs): Promise<boolean>;
}
export {};
