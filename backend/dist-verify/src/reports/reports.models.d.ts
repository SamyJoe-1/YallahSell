import type { AgencyScopeArg } from '../scope/merchant-scope';
import { OrderTypeGql } from '../orders/orders.models';
export declare enum ReportDateField {
    CREATION = "CREATION",
    MODIFICATION = "MODIFICATION",
    ASSIGNED = "ASSIGNED",
    DELIVERED = "DELIVERED",
    CANCELLED = "CANCELLED",
    RETURNED = "RETURNED"
}
export declare enum ReportGrainGql {
    day = "day",
    week = "week",
    month = "month",
    year = "year"
}
export declare enum ReportExportFormat {
    XLSX = "XLSX",
    PDF = "PDF"
}
export declare class ReportFilterInput {
    agencyScope?: AgencyScopeArg;
    from: string;
    to: string;
    dateField: ReportDateField;
    countryIds?: number[];
    merchantId?: string;
    agencyId?: string;
    productId?: string;
    agentId?: string;
    type?: OrderTypeGql;
    types?: OrderTypeGql[];
    orderIds?: string[];
    grain?: ReportGrainGql;
}
export declare class ReportSummaryModel {
    revenue: string;
    revenuePrev: string;
    revenueLift: string;
    orders: number;
    ordersPrev: number;
    delivered: number;
    deliveredPrev: number;
    marginProfit: string;
    marginProfitPrev: string;
}
export declare class ReportTrendBucketModel {
    key: string;
    label: string;
    orders: number;
    confirmed: number;
    delivered: number;
    revenue: string;
    marginProfit: string;
    mixProcessing: number;
    mixDelayed: number;
    mixCancelled: number;
    mixInTransit: number;
    mixDelivered: number;
    mixReturned: number;
    upsellOrders: number;
    crossSellOrders: number;
}
export declare class ReportMarketRevenueModel {
    countryId: number;
    name: string;
    code: string;
    currency: string;
    currencySymbol: string;
    revenueLocal: string;
    revenueBase: string;
}
export declare class ReportMarketPerfModel {
    countryId: number;
    name: string;
    code: string;
    currency: string;
    currencySymbol: string;
    orders: number;
    delivered: number;
    deliveryRate: number;
    rtoRate: number;
    revenue: string;
    revenueLift: string;
    marginProfit: string;
}
export declare class ReportProductModel {
    productId: string;
    name: string;
    thumbnail: string | null;
    category: string | null;
    slug: string | null;
    storefront: string | null;
    orders: number;
    delivered: number;
    deliveryRate: number;
    revenue: string;
    revenueLift: string;
    marginProfit: string;
}
export declare class ReportPayloadModel {
    displayCurrency: string;
    displayCurrencySymbol: string;
    converted: boolean;
    grain: ReportGrainGql;
    summary: ReportSummaryModel;
    trend: ReportTrendBucketModel[];
    revenueByMarket: ReportMarketRevenueModel[];
    marketPerformance: ReportMarketPerfModel[];
    topProducts: ReportProductModel[];
}
