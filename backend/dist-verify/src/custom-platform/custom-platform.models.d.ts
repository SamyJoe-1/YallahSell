import { Locale } from '../catalog/catalog.models';
export declare class CustomPlatformHeaderModel {
    key: string;
    masked: string;
}
export declare class CustomPlatformModel {
    id: number;
    name: string;
    baseUrl: string;
    locale: Locale;
    headers: CustomPlatformHeaderModel[];
    marketerId: string | null;
    marketerName: string | null;
    productsEnabled: boolean;
    webhookEnabled: boolean;
    createdAt: Date;
}
export declare class CustomPlatformFeedModel {
    id: number;
    platformId: number;
    kind: string;
    method: string;
    path: string;
    url: string;
    mappingJson: string;
    enabled: boolean;
    tested: boolean;
    testedAt: Date | null;
    lastRunAt: Date | null;
    lastRunOk: boolean | null;
}
export declare class CustomPlatformRunModel {
    id: number;
    trigger: string;
    productCount: number;
    skuCount: number;
    payloadBytes: number;
    attempts: number;
    httpStatus: number | null;
    ok: boolean;
    durationMs: number;
    responseExcerpt: string | null;
    hasPayload: boolean;
    error: string | null;
    createdAt: Date;
}
export declare class CustomPlatformPreviewModel {
    productJson: string | null;
    bodyJson: string | null;
}
export declare class CustomPlatformTestResultModel {
    run: CustomPlatformRunModel;
    feed: CustomPlatformFeedModel;
}
export declare class CustomPlatformHeaderInput {
    key: string;
    value: string;
}
export declare class CustomPlatformInput {
    id?: number;
    name: string;
    baseUrl: string;
    locale: Locale;
    marketerId: string;
    headers: CustomPlatformHeaderInput[];
}
export declare class CustomPlatformFeedInput {
    platformId: number;
    method: 'POST' | 'PUT' | 'PATCH';
    path: string;
    mappingJson: string;
}
export declare class CustomPlatformHookModel {
    platformId: number;
    marketerId: string;
    method: string;
    path: string;
    url: string;
    enabled: boolean;
    tested: boolean;
    testedAt: Date | null;
    pending: number;
    dead: number;
    sampleJson: string;
}
export declare class CustomPlatformHookTestModel {
    hook: CustomPlatformHookModel;
    ok: boolean;
    httpStatus: number | null;
    durationMs: number;
    responseExcerpt: string | null;
    error: string | null;
}
export declare class CustomPlatformDeliveryModel {
    id: number;
    orderId: string;
    statusFrom: string;
    status: string;
    state: string;
    attempts: number;
    httpStatus: number | null;
    error: string | null;
    payloadJson: string | null;
    createdAt: Date;
}
export declare class CustomPlatformHookInput {
    platformId: number;
    method: 'POST' | 'PUT' | 'PATCH';
    path: string;
}
export declare class CustomPlatformIdArgs {
    platformId: number;
}
export declare class CustomPlatformRunsArgs extends CustomPlatformIdArgs {
    limit?: number;
}
export declare class CustomPlatformEnabledArgs extends CustomPlatformIdArgs {
    enabled: boolean;
}
