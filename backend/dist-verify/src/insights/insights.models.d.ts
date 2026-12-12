export declare class InsightsSummaryModel {
    marketplaceProducts: number;
    productsTotal: number;
    myProductsCount?: number | null;
    handled: number;
    handledPrev: number;
    deliveryDenom: number;
    delivered: number;
    deliveryRate: number;
    deliveryRatePrev: number;
    returned: number;
    returnRate: number;
    returnRatePrev: number;
    calls: number;
    callsPrev: number;
    callsPhone: number;
    callsWhatsapp: number;
    callsEmail: number;
    confirmDenom: number;
    confirmationRate: number;
    answerRate: number;
    answered: number;
    noAnswer: number;
    sent: number;
    pending: number;
}
export declare class InsightsTrendBucketModel {
    key: string;
    label: string;
    orders: number;
    handled: number;
    confirmed: number;
    confirmDenom: number;
    delivered: number;
    returned: number;
    deliveryDenom: number;
    inTransit: number;
    calls: number;
}
export declare class InsightsStatusChildModel {
    key: string;
    label: string;
    statuses: string[];
    count: number;
    share: number;
}
export declare class InsightsStatusGroupModel {
    key: string;
    label: string;
    statuses: string[];
    count: number;
    share: number;
    children: InsightsStatusChildModel[];
}
export declare class InsightsAgentModel {
    agentId: string;
    name: string;
    username: string;
    avatar?: string;
    answered: number;
    noAnswer: number;
    calls: number;
    answerRate: number;
    orders: number;
    handled: number;
    confirmed: number;
    confirmDenom: number;
    confirmRate: number;
    delivered: number;
    deliveryDenom: number;
    deliveryRate: number;
    hold: number;
    delayed: number;
    liftOrders: number;
    upPcs: number;
    crossPcs: number;
    expectedRevenue: string;
    expectedLift: string;
    sales: string;
    salesLift: string;
}
export declare class InsightsMerchantModel {
    merchantId: string;
    name: string;
    leads: number;
    hold: number;
    delayed: number;
    liftOrders: number;
    upPcs: number;
    crossPcs: number;
    confirmed: number;
    confirmDenom: number;
    confirmRate: number;
    cancelled: number;
    cancelRate: number;
    delivered: number;
    deliveryDenom: number;
    deliveryRate: number;
    returned: number;
    returnRate: number;
    expectedRevenue: string;
    expectedLift: string;
    sales: string;
    salesLift: string;
}
export declare class InsightsCallCellModel {
    weekday: number;
    hour: number;
    calls: number;
    answered: number;
    noAnswer: number;
    sent: number;
}
export declare class InsightsPayloadModel {
    displayCurrency: string;
    displayCurrencySymbol: string;
    converted: boolean;
    grain: string;
    summary: InsightsSummaryModel;
    trend: InsightsTrendBucketModel[];
    statusGroups: InsightsStatusGroupModel[];
    agents: InsightsAgentModel[];
    merchants: InsightsMerchantModel[];
    callLoad: InsightsCallCellModel[];
}
