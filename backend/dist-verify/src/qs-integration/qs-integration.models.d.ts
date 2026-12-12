import { PageInfoModel } from '../admin/admin.models';
export declare class QsSettingsModel {
    enabled: boolean;
    integrated: boolean;
    canEditConnection: boolean;
    canEditCron: boolean;
    hasWebhook: boolean;
    cronEnabled: boolean;
    cronIntervalMin: number;
    maxPushAttempts: number;
    systemActorId: string | null;
    deliveredCodes: string[];
    returnedCodes: string[];
    cancelledCodes: string[];
    lastCronAt: Date | null;
    lastCronSummary: string | null;
}
export declare class QsWebhookSetupModel {
    url: string;
    headerName: string;
    token: string;
}
export declare class QsAccountModel {
    id: number;
    countryCode: string;
    label: string | null;
    priority: number;
    enabled: boolean;
    baseUrl: string;
    accountNumber: string;
    hasAccessToken: boolean;
    timeoutMs: number;
    lastTestAt: Date | null;
    lastTestOk: boolean | null;
    lastTestMessage: string | null;
}
export declare class QsAccountInput {
    id?: number;
    countryCode: string;
    label?: string;
    priority?: number;
    enabled?: boolean;
    baseUrl?: string;
    accountNumber?: string;
    accessToken?: string;
    timeoutMs?: number;
}
export declare class QsSettingsInput {
    cronEnabled?: boolean;
    cronIntervalMin?: number;
    maxPushAttempts?: number;
    systemActorId?: string;
    deliveredCodes?: string[];
    returnedCodes?: string[];
    cancelledCodes?: string[];
}
export declare class QsTestResultModel {
    ok: boolean;
    message: string;
}
export declare class QsShipmentModel {
    id: string;
    orderId: string;
    epoch: number;
    reference: string;
    countryCode: string | null;
    awb: string | null;
    state: string;
    qsStatusCode: string | null;
    qsSubstatus: string | null;
    qsUpdatedOn: string | null;
    attempts: number;
    lastError: string | null;
    moveError: string | null;
    orderMovedAt: Date | null;
    finalMovedAt: Date | null;
    pushedAt: Date | null;
    lastPolledAt: Date | null;
    createdAt: Date;
}
export declare class QsAttemptModel {
    id: string;
    orderId: string;
    epoch: number;
    source: string;
    ok: boolean;
    awb: string | null;
    message: string | null;
    createdAt: Date;
    shipmentState: string | null;
    orderStatus: string | null;
}
export declare class QsAttemptPageModel {
    items: QsAttemptModel[];
    pageInfo: PageInfoModel;
}
export declare class QsShipmentPageModel {
    items: QsShipmentModel[];
    pageInfo: PageInfoModel;
}
export declare class QsCallLogModel {
    id: string;
    endpoint: string;
    orderId: string | null;
    ok: boolean;
    qsCode: string | null;
    durationMs: number;
    request: string | null;
    response: string | null;
    error: string | null;
    createdAt: Date;
}
export declare class QsCallLogPageModel {
    items: QsCallLogModel[];
    pageInfo: PageInfoModel;
}
export declare class QsPushResultModel {
    orderId: string;
    outcome: string;
    awb: string | null;
    moved: boolean;
    message: string;
}
export declare class QsSyncResultModel {
    checked: number;
    delivered: number;
    returned: number;
    cancelled: number;
    unknownAwb: number;
    unrecognisedCodes: string[];
    error: string | null;
}
export declare class QsCycleResultModel {
    ran: boolean;
    summary: string;
}
export declare class QsQuantityModel {
    sku: string;
    found: boolean;
    name: string | null;
    available: number | null;
    message: string | null;
}
export declare class QsTrackRowModel {
    awb: string;
    reference: string | null;
    code: string;
    substatus: string;
    updatedOn: string | null;
    orderStatus: string;
    hold: boolean;
    recognised: boolean;
}
export declare class QsSandboxResultModel {
    ok: boolean;
    awb: string | null;
    reference: string | null;
    message: string;
    stockRefused: boolean;
}
export declare class QsSandboxItemInput {
    sku: string;
    pieces: number;
    price: number;
}
export declare class QsSandboxOrderInput {
    accountId: number;
    name: string;
    mobile: string;
    city: string;
    area?: string;
    address: string;
    codAmount: number;
    items: QsSandboxItemInput[];
    skipStockCheck?: boolean;
    reference?: string;
}
export declare class QsOrderIdsArgs {
    orderIds: string[];
    moveOrders: boolean;
}
export declare class QsAccountIdArgs {
    id: number;
}
export declare class QsIdsArgs {
    ids: string[];
}
export declare class QsSkusArgs {
    accountId: number;
    skus: string[];
}
export declare class QsAwbsArgs {
    accountId: number;
    awbs: string[];
}
export declare class QsListArgs {
    page: number;
    perPage: number;
    state?: string;
    search?: string;
    from?: Date;
    to?: Date;
    onlyFailed?: boolean;
}
export declare class QsUpdateNameArgs {
    accountId: number;
    sku: string;
    name: string;
}
export declare class ShipmentTrackingEventModel {
    status: string;
    at: string;
    reason: string | null;
    proofUrl: string | null;
}
export declare class ShipmentTrackingModel {
    awb: string;
    orderId: string;
    currentStatus: string | null;
    updatedAt: string | null;
    syncedAt: string | null;
    nextRefreshAt: Date | null;
    events: ShipmentTrackingEventModel[];
}
