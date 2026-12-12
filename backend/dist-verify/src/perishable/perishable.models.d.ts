export declare class PerishableBatchModel {
    id: string;
    skuId: string;
    skuCode: string;
    qty: number;
    remaining: number;
    expiresAt: Date;
    closedAt?: Date | null;
    closedReason?: string | null;
    expiredQty?: number | null;
    source: string;
}
export declare class SkuExpiredStockModel {
    skuId: string;
    expiredStock: number;
}
export declare class PerishableSkuStatusModel {
    skuId: string;
    expiredStock: number;
}
export declare class PerishableStatusModel {
    productId: number;
    perishable: boolean;
    nextExpiryAt?: Date | null;
    lastExpiredAt?: Date | null;
    skus: PerishableSkuStatusModel[];
}
export declare class PerishableSetInput {
    ids: number[];
    on: boolean;
}
export declare class PerishablePartInput {
    qty: number;
    expiresAt: Date;
}
export declare class PerishableSplitInput {
    productId: number;
    skuId: string;
    parts: PerishablePartInput[];
}
export declare class SkuExpiredStockInput {
    skuId: string;
    value: number;
    expectedValue: number;
}
