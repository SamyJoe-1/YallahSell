import { Prisma } from '../prisma/catalog/generated';
import { StockLevelFilter, StockReportFilterInput, StockSaleTypeFilter } from './stock-report.models';
export interface StockScope {
    from: Date;
    to: Date;
    countryIds?: number[];
    merchantId?: bigint;
    agencyScope?: {
        ids: bigint[];
        token: string;
    };
    productId?: bigint;
    skuIds?: bigint[];
    orderIds?: number[];
    saleType?: StockSaleTypeFilter;
    stockLevel: StockLevelFilter;
}
export declare function toScope(input: StockReportFilterInput): StockScope;
export declare function parseBound(s: string, endOfDay: boolean): Date;
export declare function stockLevelSql(level: StockLevelFilter): Prisma.Sql | null;
export declare function skuScopeWhere(scope: StockScope, opts: {
    withLevel: boolean;
    merchantBroaden?: 'viaOrders' | 'viaMyProducts';
}): Prisma.Sql;
export declare const SKU_CODE_EXPR: Prisma.Sql;
export declare const OWNERSHIP_EXPR: Prisma.Sql;
export declare const STATUS_AT_MOVE_EXPR: Prisma.Sql;
export declare function moveOrderBy(field: string, dir: 'ASC' | 'DESC'): Prisma.Sql;
export declare function skuOrderBy(field: string, dir: 'ASC' | 'DESC'): Prisma.Sql;
export declare const MOVEMENT_SKU_CAP = 5000;
