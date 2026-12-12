export declare class AgentPerfSummaryModel {
    activeAgents: number;
    activeAgentsPrev: number;
    handled: number;
    confirmed: number;
    confirmDenom: number;
    confirmRate: number;
    confirmRatePrev: number;
    deliveryDenom: number;
    delivered: number;
    deliveryRate: number;
    deliveryRatePrev: number;
    answered: number;
    noAnswer: number;
    answerRate: number;
    answerRatePrev: number;
    revenue: string;
    revenuePrev: string;
    revenueLift: string;
}
export declare class AgentPerfTrendBucketModel {
    key: string;
    label: string;
    activeAgents: number;
    handled: number;
    confirmed: number;
    confirmDenom: number;
    delivered: number;
    deliveryDenom: number;
    answered: number;
    noAnswer: number;
    revenue: string;
}
export declare class AgentPerfRowModel {
    orders: number;
    handled: number;
    confirmed: number;
    confirmDenom: number;
    confirmRate: number;
    delivered: number;
    deliveryDenom: number;
    deliveryRate: number;
    answered: number;
    noAnswer: number;
    answerRate: number;
    hold: number;
    delayed: number;
    cancelled: number;
    returned: number;
    expectedRevenue: string;
    expectedLift: string;
    sales: string;
    salesLift: string;
}
export declare class AgentPerfAgentModel extends AgentPerfRowModel {
    agentId: string;
    name: string;
    username: string;
    avatar?: string;
    daysActive: number;
}
export declare class AgentPerfDateModel extends AgentPerfRowModel {
    date: string;
    activeAgents: number;
}
export declare class AgentPerfDetailModel extends AgentPerfRowModel {
    date: string;
    agentId: string;
    name: string;
    username: string;
    avatar?: string;
}
export declare class AgentPerfPayloadModel {
    displayCurrency: string;
    displayCurrencySymbol: string;
    converted: boolean;
    grain: string;
    summary: AgentPerfSummaryModel;
    trend: AgentPerfTrendBucketModel[];
    byAgent: AgentPerfAgentModel[];
    byDate: AgentPerfDateModel[];
    detail: AgentPerfDetailModel[];
}
