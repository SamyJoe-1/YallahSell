export declare class BulkActionColumnModel {
    key: string;
    label: string;
    required: boolean;
    hint: string;
    aliases: string[];
}
export declare class BulkActionMerchantModel {
    id: string;
    label: string;
}
export declare class BulkActionRowInput {
    row: number;
    sku?: string;
    productId?: string;
    productPrice?: string;
    sellingPrice?: string;
    upsellPrice?: string;
    stock?: string;
    showPrice?: string;
    showStock?: string;
    visibility?: string;
    status?: string;
    expiresAt?: Date | null;
}
export declare class BulkActionRunInput {
    action: string;
    markets: string[];
    merchantId?: string;
    rows: BulkActionRowInput[];
}
export declare class BulkActionOutcomeModel {
    row: number;
    status: string;
    changed: number;
    same: number;
    message?: string;
}
export declare class BulkActionResultModel {
    updated: number;
    unchanged: number;
    failed: number;
    outcomes: BulkActionOutcomeModel[];
}
