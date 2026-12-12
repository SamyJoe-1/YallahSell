import { Prisma } from '../prisma/catalog/generated';
import { ReportDateField } from './reports.models';
import type { ReportWindow } from './reports.range';
export declare const DENOM_STATUSES: readonly ["confirmed", "wfd", "dip", "delivered", "returned"];
export declare const SHIPPED_STATUSES: readonly ["wfd", "dip", "delivered", "returned"];
export declare const SHIPPED_IN: Prisma.Sql;
export declare const CONFIRMATION_ELIGIBLE: Prisma.Sql;
export declare function dateColumn(field: ReportDateField): string;
export interface ReportScope {
    window: ReportWindow;
    dateField: ReportDateField;
    countryIds?: number[];
    merchantId?: bigint;
    agencyScope?: {
        ids: bigint[];
        token: string;
    };
    agentId?: bigint;
    productId?: bigint;
    orderTypes?: string[];
    orderIds?: bigint[];
}
export declare function scopeWhere(scope: ReportScope): Prisma.Sql;
export declare const ORDER_FEES_JOIN: Prisma.Sql;
export declare const MARGIN_LOCAL_EXPR: Prisma.Sql;
export declare const MARGIN_BASE_EXPR: Prisma.Sql;
export declare const REVENUE_LOCAL_EXPR: Prisma.Sql;
export declare const REVENUE_BASE_EXPR: Prisma.Sql;
export declare const HAS_UPCROSS_EXPR: Prisma.Sql;
export declare const UP_PCS_EXPR: Prisma.Sql;
export declare const CROSS_PCS_EXPR: Prisma.Sql;
export declare const LIFT_LOCAL_EXPR: Prisma.Sql;
export declare const LIFT_BASE_EXPR: Prisma.Sql;
export declare const DENOM_IN: Prisma.Sql;
export declare const CONFIRMED_TREND_IN: Prisma.Sql;
export declare const HANDLED_NOT_PENDING: Prisma.Sql;
