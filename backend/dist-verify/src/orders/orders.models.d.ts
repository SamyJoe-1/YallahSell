import { AdminListArgs } from '../admin/admin.args';
import { PageInfoModel } from '../admin/admin.models';
export declare enum OrderTypeGql {
    drop_shipping = "drop_shipping",
    call_center = "call_center",
    logistic = "logistic",
    full_operation = "full_operation"
}
export declare enum OrderStatusGql {
    pending = "pending",
    processing = "processing",
    no_answer = "no_answer",
    duplicated = "duplicated",
    cancelled = "cancelled",
    confirmed = "confirmed",
    wfd = "wfd",
    dip = "dip",
    delivered = "delivered",
    returned = "returned",
    delayed = "delayed"
}
export declare enum OrderItemKindGql {
    primary = "primary",
    up_sell = "up_sell",
    cross_sell = "cross_sell",
    free_gift = "free_gift"
}
export declare enum OrderPaymentGql {
    unpaid = "unpaid",
    paid = "paid",
    refunded = "refunded"
}
export declare enum OrderDispatchStageGql {
    label_created = "label_created",
    preparing = "preparing",
    ready = "ready"
}
export declare enum ContactChannelGql {
    phone = "phone",
    whatsapp = "whatsapp",
    email = "email"
}
export declare enum ContactResultGql {
    answered = "answered",
    no_answer = "no_answer",
    sent = "sent"
}
export declare enum OrderDateFieldGql {
    created = "created",
    updated = "updated",
    confirmed = "confirmed",
    assigned = "assigned",
    delivered = "delivered",
    cancelled = "cancelled"
}
export declare class OrderListItemModel {
    id: string;
    reference: string | null;
    type: OrderTypeGql;
    status: OrderStatusGql;
    statusLabelKey: string;
    dispatchStage: OrderDispatchStageGql | null;
    dispatchStageLabelKey: string | null;
    countryId: number;
    currencyCode: string;
    currencySymbol: string;
    merchantId: string;
    merchantLabel: string | null;
    hasAwb: boolean;
    qsSubstatus: string | null;
    shipFailMessage: string | null;
    shipFailAt: string | null;
    shipFailSource: string | null;
    agentId: string | null;
    assignedAt: Date | null;
    finishedAt: Date | null;
    idPrefix: string | null;
    idSuffix: string | null;
    clientName: string;
    clientPhone: string;
    clientPhoneCode: string;
    grandTotal: string;
    payableTotal: string;
    finalRequestId: string | null;
    profitKind: string | null;
    profitAmount: string | null;
    integrationId: string | null;
    firstProductEn: string | null;
    firstProductAr: string | null;
    callAttempts: number;
    noAnswerStreak: number;
    stockManaged: boolean;
    financeManaged: boolean;
    payment: OrderPaymentGql;
    createdAt: Date;
    updatedAt: Date;
}
export declare class OrderPageModel {
    rows: OrderListItemModel[];
    pageInfo: PageInfoModel;
}
export declare class OrderStockWarningModel {
    skuId: string;
    skuCode: string;
    remaining: number;
    band: string;
}
export declare class OrderTransitionResultModel {
    ok: boolean;
    stockWarnings: OrderStockWarningModel[];
}
export declare class OrderStatusCountModel {
    status: OrderStatusGql;
    count: number;
}
export declare class OrderMoneyBlockModel {
    count: number;
    localAmount: string;
    usdAmount: string;
    currencyCode: string | null;
    currencySymbol: string | null;
}
export declare class OrderMoneySummaryModel {
    revenue: OrderMoneyBlockModel;
    earnings: OrderMoneyBlockModel;
    returns: OrderMoneyBlockModel;
    delivered: number;
    shipped: number;
}
export declare class OrderNeighborsModel {
    prevId: string | null;
    nextId: string | null;
}
export declare enum BulkTransitionResultKindGql {
    moved = "moved",
    skipped = "skipped",
    failed = "failed"
}
export declare class BulkTransitionOutcomeModel {
    orderId: string;
    kind: BulkTransitionResultKindGql;
    message: string | null;
}
export declare class BulkTransitionResultModel {
    moved: number;
    skipped: number;
    failed: number;
    outcomes: BulkTransitionOutcomeModel[];
    stockWarnings: OrderStockWarningModel[];
}
export declare class OrderItemModel {
    id: string;
    skuId: string;
    productId: number;
    skuCode: string;
    titleEn: string;
    titleAr: string;
    variety: string | null;
    thumbnail: string | null;
    kind: OrderItemKindGql;
    qty: number;
    unitCost: string;
    unitPrice: string | null;
    rateBp: number;
    priceEditable: boolean;
    lineTotal: string;
    canUpsell: boolean;
    canCrossSell: boolean;
    upsellPrice: string | null;
    primaryUnitPrice: string | null;
    primaryMinPrice: string | null;
}
export declare class OrderContactModel {
    id: string;
    channel: ContactChannelGql;
    result: ContactResultGql;
    note: string | null;
    agentId: string | null;
    agentLabel: string | null;
    occurredAt: Date;
    createdAt: Date;
}
export declare class OrderFeeModel {
    feeKey: string;
    label: string;
    amount: string;
}
export declare class OrderMoneyModel {
    primaryTotal: string;
    liftTotal: string;
    grandTotal: string;
    primaryCostTotal: string;
    liftCostTotal: string;
    freeGiftCost: string;
    deliveryFee: string;
    rtoFee: string;
    callcenterFee: string;
    operationFee: string;
    estimatedOperationFee: string | null;
    liftSplitBp: number;
    marketerPrimaryNet: string;
    marketerLiftNet: string;
    companyLiftNet: string;
    payout: string;
    giftOverflow: string;
    feesTotal: string | null;
    feePayerId: string | null;
    isSettled: boolean;
    finalTotal: string | null;
    payableTotal: string;
    liftPercent: string;
    productCost: string;
    primaryProfit: string;
    totalProfit: string;
    platformShare: string;
    liftFee: string;
    liftFeeLines: OrderFeeModel[];
    merchantNet: string;
}
export declare class OrderPlaceModel {
    id: string;
    nameEn: string;
    nameAr: string;
}
export declare class OrderStoreModel {
    id: string;
    label: string;
    platform: string;
    url: string | null;
}
export declare class OrderExtraModel {
    key: string;
    value: string;
}
export declare class OrderCapabilitiesModel {
    editItems: boolean;
    editClient: boolean;
    editPrimaryTotal: boolean;
    editSellPrice: boolean;
    editFinalTotal: boolean;
    requestFinalTotal: boolean;
    advanceStatus: boolean;
    cancelOrder: boolean;
    backToPending: boolean;
    resetOrder: boolean;
    logContact: boolean;
    advanceDispatch: boolean;
    viewFees: boolean;
    viewMarketerFinance: boolean;
    viewCompanyFinance: boolean;
    viewMerchant: boolean;
}
export declare class OrderDetailModel {
    id: string;
    type: OrderTypeGql;
    status: OrderStatusGql;
    statusLabelKey: string;
    dispatchStage: OrderDispatchStageGql | null;
    dispatchStageLabelKey: string | null;
    epoch: number;
    countryId: number;
    currencyCode: string;
    currencySymbol: string;
    countryName: string | null;
    qsAwb: string | null;
    qsSubstatus: string | null;
    shipFailMessage: string | null;
    shipFailAt: string | null;
    shipFailSource: string | null;
    merchantId: string;
    merchantLabel: string | null;
    agentId: string | null;
    feeProfileId: number | null;
    idPrefix: string | null;
    idSuffix: string | null;
    stockManaged: boolean;
    financeManaged: boolean;
    payment: OrderPaymentGql;
    awaitingPayment: boolean;
    clientName: string;
    clientPhone: string;
    clientPhoneCode: string;
    clientPhoneE164: string;
    clientPhoneAlt: string | null;
    clientEmail: string | null;
    clientCity: OrderPlaceModel | null;
    clientArea: OrderPlaceModel | null;
    clientNationalAddress: string | null;
    clientAddress: string | null;
    clientLat: string | null;
    clientLng: string | null;
    clientNote: string | null;
    clientId: string | null;
    store: OrderStoreModel | null;
    extra: OrderExtraModel[];
    callAttempts: number;
    noAnswerStreak: number;
    cancelReason: string | null;
    items: OrderItemModel[];
    contacts: OrderContactModel[];
    fees: OrderFeeModel[];
    estimatedFees: OrderFeeModel[];
    paymentOn: boolean;
    money: OrderMoneyModel;
    nextStatuses: OrderStatusGql[];
    nextDispatchStages: OrderDispatchStageGql[];
    itemsEditable: boolean;
    canBackToPending: boolean;
    can: OrderCapabilitiesModel;
    createdAt: Date;
    confirmedAt: Date | null;
    stockAppliedAt: Date | null;
    financeSettledAt: Date | null;
    delayedTo: Date | null;
}
export declare class OrderActivityModel {
    id: string;
    occurredAt: Date;
    actorId: string | null;
    actorLabel: string | null;
    action: string;
    summary: string | null;
    changes: OrderActivityChangeModel[];
}
export declare class OrderActivityChangeModel {
    field: string;
    before: string | null;
    after: string | null;
}
export declare class OrderStatusFlowEntryModel {
    at: Date;
    kind: string;
    status: string | null;
    fromStatus: string | null;
    dispatchStage: string | null;
    actorLabel: string | null;
    cancelReason: string | null;
}
export declare class CancelReasonModel {
    id: number;
    content: string;
}
export declare class ProductOptionModel {
    productId: number;
    title: string;
    slug: string;
}
export declare class OrderPickerOptionModel {
    skuId: string;
    productId: number;
    code: string;
    titleEn: string;
    titleAr: string;
    variety: string | null;
    thumbnail: string | null;
    categoryId: number | null;
    offerPrice: string | null;
    primaryAutoPrice: string | null;
    primaryMinPrice: string | null;
    stock: number;
}
export declare class OrderPickerCategoryModel {
    id: number;
    nameEn: string;
    nameAr: string;
}
export declare class OrderPickerResultModel {
    items: OrderPickerOptionModel[];
    categories: OrderPickerCategoryModel[];
    hasMore: boolean;
}
export declare class OrderListArgs extends AdminListArgs {
    status?: OrderStatusGql;
    statuses?: OrderStatusGql[];
    type?: OrderTypeGql;
    types?: OrderTypeGql[];
    countryId?: number;
    merchantId?: string;
    merchantIds?: string[];
    agencyId?: string;
    agentId?: string;
    unassigned?: boolean;
    failedShipping?: boolean;
    dateField?: OrderDateFieldGql;
    cityId?: string;
    cancelReasonId?: number;
    productIds?: number[];
    skuIds?: string[];
    callCount?: string;
    payment?: string;
    cold?: boolean;
}
export declare class OrderExportArgs extends OrderListArgs {
    columns?: string[];
}
export declare class TransitionOrderInput {
    orderId: string;
    to: OrderStatusGql;
    cancelReasonId?: number;
    delayedTo?: Date;
}
export declare class AdvanceOrderDispatchInput {
    orderId: string;
    to: OrderDispatchStageGql;
}
export declare class LogContactInput {
    orderId: string;
    channel: ContactChannelGql;
    result: ContactResultGql;
    note?: string;
    occurredAt?: Date;
}
export declare class AddOrderItemInput {
    orderId: string;
    skuId: string;
    kind: OrderItemKindGql;
    qty: number;
    unitPrice?: string;
}
export declare class UpdateOrderItemInput {
    itemId: string;
    qty?: number;
    unitPrice?: string;
}
export declare class SetPrimaryTotalInput {
    orderId: string;
    total: string;
}
export declare class RequestFinalTotalInput {
    orderId: string;
    total: string;
}
export declare class DecideFinalTotalRequestInput {
    requestId: string;
    approve: boolean;
    reason?: string;
}
export declare class FinalPriceRequestModel {
    id: string;
    orderId: string;
    status: string;
    oldTotal: string;
    newTotal: string;
    rejectReason: string | null;
    requestedById: string;
    requestedByName: string | null;
    decidedByName: string | null;
    createdAt: Date;
    decidedAt: Date | null;
}
export declare class SetFinalTotalInput {
    orderId: string;
    total?: string;
}
export declare class AssignOrdersInput {
    orderIds: string[];
    agentId?: string;
}
export declare class BulkOrderIdsInput {
    orderIds: string[];
}
export declare class BulkTransitionOrdersInput {
    orderIds: string[];
    to: OrderStatusGql;
    cancelReasonId?: number;
    delayedTo?: Date;
}
export declare class OrderAgentOptionModel {
    id: string;
    label: string;
}
export declare class OrderMarketerOptionModel {
    id: string;
    label: string;
}
export declare class OrderProductFilterOptionModel {
    productId: number;
    titleEn: string;
    titleAr: string;
    thumbnail: string | null;
}
export declare class OrderSkuFilterOptionModel {
    skuId: string;
    code: string;
    titleEn: string;
    titleAr: string;
    variety: string | null;
}
export declare class QuickSearchOrderModel {
    id: string;
    clientName: string;
    phone: string | null;
    thumbnail: string | null;
}
export declare class QuickSearchProductModel {
    id: string;
    titleEn: string;
    titleAr: string;
    slug: string;
    thumbnail: string | null;
    price: string | null;
}
export declare class QuickSearchModel {
    orders: QuickSearchOrderModel[];
    products: QuickSearchProductModel[];
}
export declare class OrderDeleteLinkModel {
    label: string;
    count: number;
}
export declare class OrderDeleteBlockerModel {
    id: string;
    reason: string;
}
export declare class OrderDeletePreviewModel {
    archivable: number;
    blockers: OrderDeleteBlockerModel[];
    links: OrderDeleteLinkModel[];
}
export declare class OrderFilterOptionArgs {
    search?: string;
    limit?: number;
}
export declare class OrderExtraInput {
    key: string;
    value: string;
}
export declare class UpdateOrderClientInput {
    orderId: string;
    name: string;
    phoneCode: string;
    phone: string;
    phoneAlt?: string;
    email?: string;
    cityId?: string;
    areaId?: string;
    nationalAddress?: string;
    address?: string;
    lat?: string;
    lng?: string;
    note?: string;
    extra?: OrderExtraInput[];
}
export declare class OrderPickerArgs {
    orderId: string;
    kind: OrderItemKindGql;
    sourceSkuId?: string;
    search?: string;
    categoryId?: number;
    limit?: number;
}
