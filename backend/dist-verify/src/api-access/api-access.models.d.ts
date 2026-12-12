import { AdminListArgs } from '../admin/admin.args';
import { PageInfoModel } from '../admin/admin.models';
export declare class ApiAccessKeyModel {
    id: string;
    merchantId: string;
    merchantName: string;
    keyLast4: string;
    enabled: boolean;
    canMarketplace: boolean;
    canBulkOrders: boolean;
    hourlyLimit: number;
    usedThisHour: number;
    blocked: boolean;
    lastUsedAt: string | null;
    createdAt: string;
    rotatedAt: string | null;
}
export declare class ApiAccessKeyPageModel {
    rows: ApiAccessKeyModel[];
    pageInfo: PageInfoModel;
}
export declare class ApiAccessSecretModel {
    id: string;
    key: string;
}
export declare class ApiAccessLogModel {
    id: string;
    endpoint: string;
    status: number;
    latencyMs: number;
    ip: string;
    query: string | null;
    createdAt: string;
}
export declare class ApiAccessLogPageModel {
    rows: ApiAccessLogModel[];
    pageInfo: PageInfoModel;
}
export declare class ApiAccessListArgs extends AdminListArgs {
    enabled?: boolean;
    marketplace?: boolean;
}
export declare class ApiAccessIdArgs {
    id: string;
}
export declare class ApiAccessMerchantArgs {
    merchantId: string;
}
export declare class ApiAccessEnabledArgs extends ApiAccessIdArgs {
    enabled: boolean;
}
export declare class ApiAccessLimitArgs extends ApiAccessIdArgs {
    limit: number;
}
export declare class ApiAccessLogsArgs extends ApiAccessIdArgs {
    page: number;
    perPage: number;
    status?: number;
}
