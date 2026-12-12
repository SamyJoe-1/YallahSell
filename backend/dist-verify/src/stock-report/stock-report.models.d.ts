import type { AgencyScopeArg } from '../scope/merchant-scope';
export declare enum StockOwnership {
    MARKETPLACE = "MARKETPLACE",
    MERCHANT = "MERCHANT"
}
export declare enum StockChangeKind {
    INC = "INC",
    DEC = "DEC"
}
export declare enum StockMoveStatus {
    WFD = "WFD",
    RETURNED = "RETURNED",
    PENDING = "PENDING",
    ARCHIVED = "ARCHIVED",
    MANUAL = "MANUAL"
}
export declare enum StockBandGql {
    OUT = "OUT",
    CRITICAL = "CRITICAL",
    LOW = "LOW",
    OK = "OK"
}
export declare enum StockLevelFilter {
    ALL = "ALL",
    OUT = "OUT",
    GT0 = "GT0",
    LT15 = "LT15",
    LT30 = "LT30",
    LT50 = "LT50",
    GT100 = "GT100"
}
export declare enum StockSaleTypeFilter {
    DROPSHIPPING = "DROPSHIPPING",
    SERVICES = "SERVICES"
}
export declare enum StockMoveSortField {
    AT = "AT",
    SKU = "SKU",
    PRODUCT = "PRODUCT",
    OWNERSHIP = "OWNERSHIP",
    STATUS = "STATUS",
    QTY = "QTY",
    STOCK_AFTER = "STOCK_AFTER"
}
export declare enum StockSkuSortField {
    SKU = "SKU",
    PRODUCT = "PRODUCT",
    OWNERSHIP = "OWNERSHIP",
    STOCK = "STOCK",
    BAND = "BAND",
    COUNTRY = "COUNTRY"
}
export declare enum StockSortDir {
    ASC = "ASC",
    DESC = "DESC"
}
export declare enum StockExportTable {
    MOVEMENTS = "MOVEMENTS",
    SKUS = "SKUS",
    BOTH = "BOTH"
}
export declare enum StockExportFormat {
    XLSX = "XLSX",
    PDF = "PDF"
}
export declare class StockReportFilterInput {
    agencyScope?: AgencyScopeArg;
    from: string;
    to: string;
    countryIds?: number[];
    merchantId?: string;
    agencyId?: string;
    productId?: string;
    skuIds?: string[];
    orderIds?: number[];
    saleType?: StockSaleTypeFilter;
    stockLevel: StockLevelFilter;
}
export declare class StockMovementRowModel {
    id: string;
    at: string;
    skuId: string;
    skuCode: string;
    variety?: string;
    countryCode: string;
    productId: string;
    productTitle: string;
    ownership: StockOwnership;
    ownerName?: string;
    orderId?: string;
    byName?: string;
    statusAtMove: StockMoveStatus;
    changeKind: StockChangeKind;
    qty: number;
    stockAfter: number;
}
export declare class StockMovementPageModel {
    rows: StockMovementRowModel[];
    total: number;
    page: number;
    pageSize: number;
    capped: boolean;
    unitsIn: number;
    unitsOut: number;
}
export declare class StockSkuRowModel {
    skuId: string;
    skuCode: string;
    variety?: string;
    countryCode: string;
    productId: string;
    productTitle: string;
    productThumbnail?: string;
    productSlug?: string;
    productStorefront?: string;
    ownership: StockOwnership;
    ownerName?: string;
    stock: number;
    virtualStock: number;
    band: StockBandGql;
    accountId?: number;
    accountLabel?: string;
    skuListId?: string;
}
export declare class StockSkuOptionModel {
    id: string;
    code: string;
    productTitle: string;
    variety?: string;
}
export declare class StockProductOptionModel {
    id: string;
    title: string;
}
export declare class StockSkuPageModel {
    rows: StockSkuRowModel[];
    total: number;
    page: number;
    pageSize: number;
    totalSkus: number;
    outOfStock: number;
    lowStock: number;
    totalStock: number;
}
export declare const STOCK_PAGE_MAX = 200;
export declare const STOCK_PAGE_DEFAULT = 25;
export declare class StockMovementQueryArgs {
    page: number;
    pageSize: number;
    sortField: StockMoveSortField;
    sortDir: StockSortDir;
}
export declare class StockSkuQueryArgs {
    page: number;
    pageSize: number;
    sortField: StockSkuSortField;
    sortDir: StockSortDir;
}
