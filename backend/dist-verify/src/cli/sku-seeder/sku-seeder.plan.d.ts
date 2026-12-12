export declare const SERVICES_MERCHANT_ID = "132";
export declare const SKU_CODE_MAX = 64;
export type Lane = 'dropshipping' | 'services';
export interface RowSnap {
    id: string;
    code: string;
    saleType: 'dropshipping' | 'wholesale';
    merchantId: string | null;
    sellerOwned: boolean;
    countryId: number;
    stock: number;
    virtualStock: number;
    onRequest: boolean;
    active: boolean;
    varietyKey: string;
    varietyJson: string | null;
    traderPrice: string | null;
    traderId: number | null;
    shippingLaneId: number | null;
    showPrice: boolean | null;
    rowsOnCode: number;
    orderCount: number;
}
export interface ListSeat {
    rowId: string;
    saleType: 'dropshipping' | 'wholesale';
    merchantId: string | null;
    varietyKey: string;
}
export interface ListSnap {
    productId: number;
    seats: ListSeat[];
}
export interface ProductSnap {
    productId: number;
    found: boolean;
    deleted: boolean;
    rows: RowSnap[];
    productOrderCount: number;
    lists: Record<string, ListSnap>;
}
export declare const listKey: (countryId: number, code: string) => string;
export declare function laneOf(r: RowSnap): Lane | null;
export declare const stripCs: (code: string) => string;
export interface SkuInfo {
    sku: string;
    stock: number;
    type: Lane;
    count: number;
    orders: boolean;
}
export interface ProductInfo {
    productId: number;
    status: boolean;
    type: 'dropshipping' | 'services' | 'both' | 'none';
    skusCount: number;
    variants: boolean;
    skus: SkuInfo[];
}
export declare function describeProduct(snap: ProductSnap): ProductInfo;
export type Op = {
    kind: 'rename';
    lane: Lane;
    rowId: string;
    from: string;
    to: string;
} | {
    kind: 'create';
    lane: Lane;
    code: string;
    template: RowSnap;
    traderPrice: string | null;
    showPrice: boolean | null;
} | {
    kind: 'activate';
    lane: Lane;
} | {
    kind: 'stock';
    lane: Lane;
    target: number;
};
export type PlanResult = {
    pass: false;
    reason: string;
} | {
    pass: true;
    ops: Op[];
    final: {
        dropCode: string;
        svcCode: string;
        dropStock: number;
        svcStock: number;
    };
    notes: string[];
    alreadyDone: boolean;
};
export declare function planProduct(snap: ProductSnap, csv: {
    mega: number;
    clickshare: number;
}): PlanResult;
