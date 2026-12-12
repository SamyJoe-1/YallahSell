import type { AuthContextUser } from '../auth/auth.types';
import { ApiAccessLogPageModel, ApiAccessSecretModel } from '../api-access/api-access.models';
import { CustomPlatformFeedModel, CustomPlatformFeedInput, CustomPlatformHookInput, CustomPlatformHookModel, CustomPlatformRunModel, CustomPlatformModel, CustomPlatformRunsArgs } from '../custom-platform/custom-platform.models';
import { ApiManagerLogsArgs, ApiManagerOverviewModel, ApiManagerPlatformArgs, ApiManagerStoreInput, ApiManagerTestOrderArgs, ApiManagerTestOrderResultModel } from './api-manager.models';
import { ApiManagerService } from './api-manager.service';
export declare class ApiManagerResolver {
    private readonly svc;
    constructor(svc: ApiManagerService);
    apiManagerOverview(me: AuthContextUser): Promise<ApiManagerOverviewModel>;
    apiManagerLogs(a: ApiManagerLogsArgs, me: AuthContextUser): Promise<ApiAccessLogPageModel>;
    apiManagerRegenerateKey(me: AuthContextUser): Promise<ApiAccessSecretModel>;
    apiManagerDeleteKey(me: AuthContextUser): Promise<boolean>;
    apiManagerSaveStore(i: ApiManagerStoreInput, me: AuthContextUser): Promise<CustomPlatformModel>;
    apiManagerDeleteStore(a: ApiManagerPlatformArgs, me: AuthContextUser): Promise<boolean>;
    apiManagerSigningSecret(a: ApiManagerPlatformArgs, me: AuthContextUser): Promise<string>;
    apiManagerProductsFeed(a: ApiManagerPlatformArgs, me: AuthContextUser): Promise<CustomPlatformFeedModel>;
    apiManagerTestProducts(a: ApiManagerPlatformArgs, me: AuthContextUser): Promise<{
        run: CustomPlatformRunModel;
        feed: CustomPlatformFeedModel;
    }>;
    apiManagerSaveProductsFeed(i: CustomPlatformFeedInput, me: AuthContextUser): Promise<CustomPlatformFeedModel>;
    apiManagerProductsPreview(a: ApiManagerPlatformArgs, me: AuthContextUser): Promise<{
        productJson: string | null;
        bodyJson: string | null;
    }>;
    apiManagerProductsRuns(a: CustomPlatformRunsArgs, me: AuthContextUser): Promise<CustomPlatformRunModel[]>;
    apiManagerSaveHook(i: CustomPlatformHookInput, me: AuthContextUser): Promise<CustomPlatformHookModel>;
    apiManagerHook(a: ApiManagerPlatformArgs, me: AuthContextUser): Promise<CustomPlatformHookModel>;
    apiManagerTestHook(a: ApiManagerPlatformArgs, me: AuthContextUser): Promise<{
        hook: CustomPlatformHookModel;
        ok: boolean;
        httpStatus: number | null;
        durationMs: number;
        responseExcerpt: string | null;
        error: string | null;
    }>;
    apiManagerHookDeliveries(a: CustomPlatformRunsArgs, me: AuthContextUser): Promise<import("../custom-platform/custom-platform.hooks").Delivery[]>;
    apiManagerSendTestOrder(a: ApiManagerTestOrderArgs, me: AuthContextUser): Promise<ApiManagerTestOrderResultModel>;
}
