import { PageInfoModel } from '../admin/admin.models';
export declare enum IntegrationTypeGql {
    google_sheet = "google_sheet",
    shopify = "shopify",
    easy_order = "easy_order",
    custom = "custom",
    salla = "salla",
    lightfunnels = "lightfunnels"
}
export declare enum IntegrationMarket {
    dropshipping = "dropshipping",
    wholesale = "wholesale"
}
export declare enum IntegrationState {
    pending = "pending",
    live = "live",
    paused = "paused",
    disabled = "disabled"
}
export declare class IntegrationTargetModel {
    storeName?: string;
    storefrontUrl?: string;
    shopDomain?: string;
    sallaMerchantId?: string;
    hasWebhookSecret: boolean;
    hasAppSecret: boolean;
    hasSigningSecret: boolean;
    googleAccountId?: string;
    googleAccountEmail?: string;
    spreadsheetId?: string;
    sheetName?: string;
    spreadsheetTitle?: string;
    hasRefreshToken: boolean;
    lastRowImported: number;
    lastSyncedAt?: string;
}
export declare class MappingLineModel {
    key: string;
    labelKey: string;
    requirement: string;
    hint?: string;
    parameter: string;
}
export declare class MappingModel {
    fields: MappingLineModel[];
    products: MappingLineModel[];
    extras: MappingLineModel[];
}
export declare class IntegrationSkuModel {
    skuId: string;
    code: string;
    productId: number;
    productTitle: string;
    thumbnail?: string;
    varietyLabel: string;
    stock: number;
    traderPrice?: string;
    active: boolean;
}
export declare class IntegrationFeeProfileOptionModel {
    id: string;
    name: string;
    operation: string;
    public: boolean;
}
export declare class IntegrationModel {
    id: string;
    label: string | null;
    type: IntegrationTypeGql;
    market: IntegrationMarket;
    state: IntegrationState;
    status: boolean;
    countryId: number;
    countryName: string;
    countryCode: string;
    flagSvg?: string;
    userId: string;
    userName?: string;
    target: IntegrationTargetModel;
    feeProfileId: number;
    webhookPath?: string;
    secretRotatedAt?: string;
    productCount: number;
    failedCount: number;
    ordersCreated48h: number;
    ordersReceived: number;
    lastReceivedAt?: string;
    verifiedAt?: string;
    blockedAt?: string;
    blockedReason?: string;
    createdAt: string;
    updatedAt?: string;
}
export declare class IntegrationPageModel {
    rows: IntegrationModel[];
    pageInfo: PageInfoModel;
}
export declare class IntegrationDetailModel {
    integration: IntegrationModel;
    mapping?: MappingModel;
    products: IntegrationSkuModel[];
}
export declare class IntegrationSigningSecretModel {
    id: string;
    signingSecret: string;
}
export declare class ListenStateModel {
    state: string;
    secondsLeft: number;
    error?: string;
}
export declare class IntegrationSecretModel {
    id: string;
    webhookUrl: string;
}
export declare class SheetCheckModel {
    id: string;
    label: string;
    status: string;
    detail: string;
    critical: boolean;
}
export declare class TestResultModel {
    ok: boolean;
    message: string;
    shopDomain?: string;
    activated: boolean;
    rowsSeen?: number;
    headers?: string[];
    missingColumns?: string[];
    checks?: SheetCheckModel[];
    verified?: boolean;
    writerMode?: string;
}
export declare class SheetHeadersModel {
    headers: string[];
    dataRows: number;
}
export declare class SheetFetchResultModel {
    ok: boolean;
    message: string;
    scanned: number;
    enqueued: number;
    duplicates: number;
    skippedCount: number;
}
export declare class SheetRetryResultModel {
    cleared: number;
    message: string;
}
export declare class SheetResetSampleCellModel {
    header: string;
    value: string;
}
export declare class SheetResetInfoModel {
    cursor: number;
    sheetLastRow?: number | null;
    lastRowCapped: boolean;
    sample: SheetResetSampleCellModel[];
    note?: string | null;
}
export declare class SheetResetResultModel {
    ok: boolean;
    message: string;
    cursor: number;
}
export declare class IntegrationListArgs {
    page: number;
    perPage: number;
    search?: string;
    type?: IntegrationTypeGql;
    market?: IntegrationMarket;
    state?: IntegrationState;
    countryId?: number;
    sort?: string;
    dir?: string;
    userId?: string;
}
export declare class MappingLineInput {
    key: string;
    parameter: string;
}
export declare class MappingInputGql {
    fields: MappingLineInput[];
    products: MappingLineInput[];
    extras?: MappingLineInput[];
}
export declare class SaveIntegrationInput {
    id?: string;
    label?: string;
    type: IntegrationTypeGql;
    market: IntegrationMarket;
    countryId: number;
    feeProfileId: number;
    userId?: string;
    storeName?: string;
    storefrontUrl?: string;
    shopifyAppSecret?: string;
    sallaWebhookSecret?: string;
    sallaMerchantId?: string;
    spreadsheetId?: string;
    sheetName?: string;
    googleAccountId?: string;
    mapping?: MappingInputGql;
    skuIds?: string[];
}
export declare class SkuPickerArgs {
    countryId: number;
    market: IntegrationMarket;
    search?: string;
    userId?: string;
    limit: number;
}
export declare class ToggleIntegrationInput {
    id: string;
    status: boolean;
}
