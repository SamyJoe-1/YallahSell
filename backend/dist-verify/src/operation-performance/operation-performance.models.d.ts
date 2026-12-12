export declare class OpOrdersCardModel {
    total: number;
    pending: number;
    cancelled: number;
    active: number;
    completed: number;
}
export declare class OpCallCenterCardModel {
    processingAvg: number | null;
    processingCount: number;
    handlingAvg: number | null;
    handlingCount: number;
    confirmationAvg: number | null;
    confirmedCount: number;
    cancellationAvg: number | null;
    cancelledCount: number;
    confirmDenom: number;
    confirmationRate: number;
    cancellationRate: number;
}
export declare class OpLogisticCardModel {
    processingAvg: number | null;
    processingCount: number;
    handlingAvg: number | null;
    handlingCount: number;
    deliveryAvg: number | null;
    deliveredCount: number;
    returnAvg: number | null;
    returnedCount: number;
    paymentAvg: number | null;
    paidCount: number;
    shipDenom: number;
    deliveryRate: number;
    returnRate: number;
}
export declare class OperationPerformancePayloadModel {
    orders: OpOrdersCardModel;
    callCenter: OpCallCenterCardModel;
    logistic: OpLogisticCardModel;
}
export declare enum OpOrdersScope {
    FINISHED = "FINISHED",
    OPEN = "OPEN"
}
export declare enum OpOrdersSort {
    ID = "ID",
    CREATED = "CREATED",
    UPDATED = "UPDATED",
    STATUS = "STATUS",
    HANDLING = "HANDLING",
    CONFIRMATION = "CONFIRMATION",
    DELIVERY = "DELIVERY",
    PAYMENT = "PAYMENT"
}
export declare enum OpSortDir {
    ASC = "ASC",
    DESC = "DESC"
}
export declare class OpOrdersPageInput {
    scope: OpOrdersScope;
    page: number;
    pageSize: number;
    sort?: OpOrdersSort;
    dir?: OpSortDir;
}
export declare class OpOrderRowModel {
    id: string;
    type: string;
    status: string;
    payment: string;
    createdAt: Date;
    updatedAt: Date;
    handledAt: Date | null;
    endedAt: Date | null;
    confirmedAt: Date | null;
    cancelledAt: Date | null;
    wfdAt: Date | null;
    dipAt: Date | null;
    deliveredAt: Date | null;
    returnedAt: Date | null;
    paidAt: Date | null;
}
export declare class OpOrdersPageModel {
    rows: OpOrderRowModel[];
    total: number;
    page: number;
    pageSize: number;
    serverNow: Date;
}
