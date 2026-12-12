export declare class SkuListOwnerModel {
    skuId: string;
    saleType: string;
    merchantName?: string;
    variety?: string;
    countryCode: string;
    stock: number;
    editable: boolean;
    active: boolean;
}
export declare class SkuListEntryModel {
    id: string;
    code: string;
    productId: number;
    productTitle: string;
    countryCode: string;
    isDropshipping: boolean;
    isServices: boolean;
    stock: number;
    unallocated: number;
    owners: SkuListOwnerModel[];
}
export declare class SkuListMoveInput {
    skuId: string;
    qty: number;
    expiresAt?: Date | null;
}
export declare class SkuListAllocationInput {
    skuListId: string;
    expectedStock: number;
    moves: SkuListMoveInput[];
}
export declare class SkuListAllocateInput {
    items: SkuListAllocationInput[];
    confirmExcess: boolean;
}
export declare class SkuListSetTotalInput {
    skuListId: string;
    stock: number;
    expectedStock: number;
    expiresAt?: Date | null;
}
export declare class SkuRowStockInput {
    skuId: string;
    stock: number;
    expectedStock: number;
    virtualStock?: number;
    confirmExcess: boolean;
    expiresAt?: Date | null;
}
export declare class SkuRowCodeInput {
    skuId: string;
    code: string;
}
