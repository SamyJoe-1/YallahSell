import { ApiAccessKeyModel } from '../api-access/api-access.models';
import { CustomPlatformHeaderInput, CustomPlatformModel } from '../custom-platform/custom-platform.models';
export declare class ApiManagerOverviewModel {
    key: ApiAccessKeyModel | null;
    store: CustomPlatformModel | null;
}
export declare class ApiManagerStoreInput {
    name: string;
    baseUrl: string;
    headers: CustomPlatformHeaderInput[];
}
export declare class ApiManagerTestOrderResultModel {
    ok: boolean;
    httpStatus: number | null;
    response: string | null;
    error: string | null;
}
export declare class ApiManagerTestOrderArgs {
    integrationId: string;
    token: string;
    signingSecret?: string | null;
    bodyJson: string;
}
export declare class ApiManagerPlatformArgs {
    platformId: number;
}
export declare class ApiManagerLogsArgs {
    page: number;
    perPage: number;
    status?: number;
}
