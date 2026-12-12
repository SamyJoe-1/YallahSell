"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BulkOrderIdsInput = exports.AssignOrdersInput = exports.SetFinalTotalInput = exports.FinalPriceRequestModel = exports.DecideFinalTotalRequestInput = exports.RequestFinalTotalInput = exports.SetPrimaryTotalInput = exports.UpdateOrderItemInput = exports.AddOrderItemInput = exports.LogContactInput = exports.AdvanceOrderDispatchInput = exports.TransitionOrderInput = exports.OrderExportArgs = exports.OrderListArgs = exports.OrderPickerResultModel = exports.OrderPickerCategoryModel = exports.OrderPickerOptionModel = exports.ProductOptionModel = exports.CancelReasonModel = exports.OrderStatusFlowEntryModel = exports.OrderActivityChangeModel = exports.OrderActivityModel = exports.OrderDetailModel = exports.OrderCapabilitiesModel = exports.OrderExtraModel = exports.OrderStoreModel = exports.OrderPlaceModel = exports.OrderMoneyModel = exports.OrderFeeModel = exports.OrderContactModel = exports.OrderItemModel = exports.BulkTransitionResultModel = exports.BulkTransitionOutcomeModel = exports.BulkTransitionResultKindGql = exports.OrderNeighborsModel = exports.OrderMoneySummaryModel = exports.OrderMoneyBlockModel = exports.OrderStatusCountModel = exports.OrderTransitionResultModel = exports.OrderStockWarningModel = exports.OrderPageModel = exports.OrderListItemModel = exports.OrderDateFieldGql = exports.ContactResultGql = exports.ContactChannelGql = exports.OrderDispatchStageGql = exports.OrderPaymentGql = exports.OrderItemKindGql = exports.OrderStatusGql = exports.OrderTypeGql = void 0;
exports.OrderPickerArgs = exports.UpdateOrderClientInput = exports.OrderExtraInput = exports.OrderFilterOptionArgs = exports.OrderDeletePreviewModel = exports.OrderDeleteBlockerModel = exports.OrderDeleteLinkModel = exports.QuickSearchModel = exports.QuickSearchProductModel = exports.QuickSearchOrderModel = exports.OrderSkuFilterOptionModel = exports.OrderProductFilterOptionModel = exports.OrderMarketerOptionModel = exports.OrderAgentOptionModel = exports.BulkTransitionOrdersInput = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const admin_args_1 = require("../admin/admin.args");
const admin_models_1 = require("../admin/admin.models");
var OrderTypeGql;
(function (OrderTypeGql) {
    OrderTypeGql["drop_shipping"] = "drop_shipping";
    OrderTypeGql["call_center"] = "call_center";
    OrderTypeGql["logistic"] = "logistic";
    OrderTypeGql["full_operation"] = "full_operation";
})(OrderTypeGql || (exports.OrderTypeGql = OrderTypeGql = {}));
(0, graphql_1.registerEnumType)(OrderTypeGql, {
    name: 'OrderType',
    description: 'Which side of the business handles the order, and therefore whether stock and finance are ours.',
});
var OrderStatusGql;
(function (OrderStatusGql) {
    OrderStatusGql["pending"] = "pending";
    OrderStatusGql["processing"] = "processing";
    OrderStatusGql["no_answer"] = "no_answer";
    OrderStatusGql["duplicated"] = "duplicated";
    OrderStatusGql["cancelled"] = "cancelled";
    OrderStatusGql["confirmed"] = "confirmed";
    OrderStatusGql["wfd"] = "wfd";
    OrderStatusGql["dip"] = "dip";
    OrderStatusGql["delivered"] = "delivered";
    OrderStatusGql["returned"] = "returned";
    OrderStatusGql["delayed"] = "delayed";
})(OrderStatusGql || (exports.OrderStatusGql = OrderStatusGql = {}));
(0, graphql_1.registerEnumType)(OrderStatusGql, {
    name: 'OrderStatus',
    description: 'Call-center phase: pending → processing → confirmed. Logistics phase: wfd → dip → delivered/returned.',
});
var OrderItemKindGql;
(function (OrderItemKindGql) {
    OrderItemKindGql["primary"] = "primary";
    OrderItemKindGql["up_sell"] = "up_sell";
    OrderItemKindGql["cross_sell"] = "cross_sell";
    OrderItemKindGql["free_gift"] = "free_gift";
})(OrderItemKindGql || (exports.OrderItemKindGql = OrderItemKindGql = {}));
(0, graphql_1.registerEnumType)(OrderItemKindGql, { name: 'OrderItemKind' });
var OrderPaymentGql;
(function (OrderPaymentGql) {
    OrderPaymentGql["unpaid"] = "unpaid";
    OrderPaymentGql["paid"] = "paid";
    OrderPaymentGql["refunded"] = "refunded";
})(OrderPaymentGql || (exports.OrderPaymentGql = OrderPaymentGql = {}));
(0, graphql_1.registerEnumType)(OrderPaymentGql, {
    name: 'OrderPayment',
    description: 'unpaid → paid (bulk "Set as paid") → refunded (bulk "Refund", which also returns the order). Only a delivered Payment-on order ever leaves unpaid.',
});
var OrderDispatchStageGql;
(function (OrderDispatchStageGql) {
    OrderDispatchStageGql["label_created"] = "label_created";
    OrderDispatchStageGql["preparing"] = "preparing";
    OrderDispatchStageGql["ready"] = "ready";
})(OrderDispatchStageGql || (exports.OrderDispatchStageGql = OrderDispatchStageGql = {}));
(0, graphql_1.registerEnumType)(OrderDispatchStageGql, {
    name: 'OrderDispatchStage',
    description: 'A sub-label under `wfd` for `logistic` orders only. Not the status machine — it triggers no stock move and no settlement. NULL for every other type/status.',
});
var ContactChannelGql;
(function (ContactChannelGql) {
    ContactChannelGql["phone"] = "phone";
    ContactChannelGql["whatsapp"] = "whatsapp";
    ContactChannelGql["email"] = "email";
})(ContactChannelGql || (exports.ContactChannelGql = ContactChannelGql = {}));
(0, graphql_1.registerEnumType)(ContactChannelGql, { name: 'OrderContactChannel' });
var ContactResultGql;
(function (ContactResultGql) {
    ContactResultGql["answered"] = "answered";
    ContactResultGql["no_answer"] = "no_answer";
    ContactResultGql["sent"] = "sent";
})(ContactResultGql || (exports.ContactResultGql = ContactResultGql = {}));
(0, graphql_1.registerEnumType)(ContactResultGql, {
    name: 'OrderContactResult',
    description: '`sent` is neither an answer nor a miss — it does not advance the queue or burn the no-answer streak.',
});
var OrderDateFieldGql;
(function (OrderDateFieldGql) {
    OrderDateFieldGql["created"] = "created";
    OrderDateFieldGql["updated"] = "updated";
    OrderDateFieldGql["confirmed"] = "confirmed";
    OrderDateFieldGql["assigned"] = "assigned";
    OrderDateFieldGql["delivered"] = "delivered";
    OrderDateFieldGql["cancelled"] = "cancelled";
})(OrderDateFieldGql || (exports.OrderDateFieldGql = OrderDateFieldGql = {}));
(0, graphql_1.registerEnumType)(OrderDateFieldGql, {
    name: 'OrderDateField',
    description: 'Which order timestamp the date window applies to. Defaults to `created`.',
});
let OrderListItemModel = class OrderListItemModel {
    id;
    reference;
    type;
    status;
    statusLabelKey;
    dispatchStage;
    dispatchStageLabelKey;
    countryId;
    currencyCode;
    currencySymbol;
    merchantId;
    merchantLabel;
    hasAwb;
    qsSubstatus;
    shipFailMessage;
    shipFailAt;
    shipFailSource;
    agentId;
    assignedAt;
    finishedAt;
    idPrefix;
    idSuffix;
    clientName;
    clientPhone;
    clientPhoneCode;
    grandTotal;
    payableTotal;
    finalRequestId;
    profitKind;
    profitAmount;
    integrationId;
    firstProductEn;
    firstProductAr;
    callAttempts;
    noAnswerStreak;
    stockManaged;
    financeManaged;
    payment;
    createdAt;
    updatedAt;
};
exports.OrderListItemModel = OrderListItemModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "reference", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderTypeGql),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderStatusGql),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "statusLabelKey", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderDispatchStageGql, { nullable: true }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "dispatchStage", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "dispatchStageLabelKey", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderListItemModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "merchantLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderListItemModel.prototype, "hasAwb", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "qsSubstatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "shipFailMessage", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "shipFailAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "shipFailSource", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "agentId", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, {
        nullable: true,
        description: 'When the operator was set. NULL when unassigned or never assigned.',
    }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "assignedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, {
        nullable: true,
        description: 'When the order finished for its type: call_center = confirmed/cancelled; every other type = delivered (and paid, when finance-managed) / returned. NULL while still open.',
    }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "finishedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: '119: the fee profile\'s ID prefix, shown before the id in the queue table. NULL = none.',
    }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "idPrefix", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: '120: the fee profile\'s ID suffix, shown after the id in the queue table. NULL = none.',
    }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "idSuffix", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "clientName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "clientPhone", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "clientPhoneCode", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'Decimal string. Never a Float.' }),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "grandTotal", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'What the customer pays: finalTotal when the operator overrode it, grandTotal otherwise. Decimal string.',
    }),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "payableTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, {
        nullable: true,
        description: 'Id of the PENDING final-price request on this order (121), or NULL. Drives the pen icon and the heartbeat dot in the queue.',
    }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "finalRequestId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: "Queue money badge: 'estimated' (profit before delivery), 'actual' (profit once delivered) or 'fees' (fees owed — returned, or a Payment-off fee profile). NULL = nothing to show. Cached per order in Redis.",
    }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "profitKind", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Decimal string in the order currency; pairs with profitKind.',
    }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "profitAmount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, {
        nullable: true,
        description: 'The storefront this order came from. NULL for in-house orders.',
    }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "integrationId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: "First (primary) line's product title, English. NULL when the order has no line yet.",
    }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "firstProductEn", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true, description: 'Same, Arabic.' }),
    __metadata("design:type", Object)
], OrderListItemModel.prototype, "firstProductAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderListItemModel.prototype, "callAttempts", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderListItemModel.prototype, "noAnswerStreak", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderListItemModel.prototype, "stockManaged", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderListItemModel.prototype, "financeManaged", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderPaymentGql, {
        description: '094 (was boolean `paid`): COD payment state. Only meaningful for a delivered Payment-on order — delivered + financeManaged + `unpaid` is "awaiting payment", nothing has settled.',
    }),
    __metadata("design:type", String)
], OrderListItemModel.prototype, "payment", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], OrderListItemModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], OrderListItemModel.prototype, "updatedAt", void 0);
exports.OrderListItemModel = OrderListItemModel = __decorate([
    (0, graphql_1.ObjectType)('OrderListItem')
], OrderListItemModel);
let OrderPageModel = class OrderPageModel {
    rows;
    pageInfo;
};
exports.OrderPageModel = OrderPageModel;
__decorate([
    (0, graphql_1.Field)(() => [OrderListItemModel]),
    __metadata("design:type", Array)
], OrderPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], OrderPageModel.prototype, "pageInfo", void 0);
exports.OrderPageModel = OrderPageModel = __decorate([
    (0, graphql_1.ObjectType)('OrderPage')
], OrderPageModel);
let OrderStockWarningModel = class OrderStockWarningModel {
    skuId;
    skuCode;
    remaining;
    band;
};
exports.OrderStockWarningModel = OrderStockWarningModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderStockWarningModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderStockWarningModel.prototype, "skuCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderStockWarningModel.prototype, "remaining", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderStockWarningModel.prototype, "band", void 0);
exports.OrderStockWarningModel = OrderStockWarningModel = __decorate([
    (0, graphql_1.ObjectType)('OrderStockWarning')
], OrderStockWarningModel);
let OrderTransitionResultModel = class OrderTransitionResultModel {
    ok;
    stockWarnings;
};
exports.OrderTransitionResultModel = OrderTransitionResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderTransitionResultModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderStockWarningModel]),
    __metadata("design:type", Array)
], OrderTransitionResultModel.prototype, "stockWarnings", void 0);
exports.OrderTransitionResultModel = OrderTransitionResultModel = __decorate([
    (0, graphql_1.ObjectType)('OrderTransitionResult')
], OrderTransitionResultModel);
let OrderStatusCountModel = class OrderStatusCountModel {
    status;
    count;
};
exports.OrderStatusCountModel = OrderStatusCountModel;
__decorate([
    (0, graphql_1.Field)(() => OrderStatusGql),
    __metadata("design:type", String)
], OrderStatusCountModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderStatusCountModel.prototype, "count", void 0);
exports.OrderStatusCountModel = OrderStatusCountModel = __decorate([
    (0, graphql_1.ObjectType)('OrderStatusCount')
], OrderStatusCountModel);
let OrderMoneyBlockModel = class OrderMoneyBlockModel {
    count;
    localAmount;
    usdAmount;
    currencyCode;
    currencySymbol;
};
exports.OrderMoneyBlockModel = OrderMoneyBlockModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderMoneyBlockModel.prototype, "count", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'Local-currency total (two decimals).' }),
    __metadata("design:type", String)
], OrderMoneyBlockModel.prototype, "localAmount", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'The same total converted to USD (two decimals).' }),
    __metadata("design:type", String)
], OrderMoneyBlockModel.prototype, "usdAmount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Single currency across the block → its code; mixed → null.',
    }),
    __metadata("design:type", Object)
], OrderMoneyBlockModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderMoneyBlockModel.prototype, "currencySymbol", void 0);
exports.OrderMoneyBlockModel = OrderMoneyBlockModel = __decorate([
    (0, graphql_1.ObjectType)('OrderMoneyBlock')
], OrderMoneyBlockModel);
let OrderMoneySummaryModel = class OrderMoneySummaryModel {
    revenue;
    earnings;
    returns;
    delivered;
    shipped;
};
exports.OrderMoneySummaryModel = OrderMoneySummaryModel;
__decorate([
    (0, graphql_1.Field)(() => OrderMoneyBlockModel),
    __metadata("design:type", OrderMoneyBlockModel)
], OrderMoneySummaryModel.prototype, "revenue", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderMoneyBlockModel),
    __metadata("design:type", OrderMoneyBlockModel)
], OrderMoneySummaryModel.prototype, "earnings", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderMoneyBlockModel),
    __metadata("design:type", OrderMoneyBlockModel)
], OrderMoneySummaryModel.prototype, "returns", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderMoneySummaryModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, {
        description: 'Delivery-rate denominator: wfd + dip + delivered + returned.',
    }),
    __metadata("design:type", Number)
], OrderMoneySummaryModel.prototype, "shipped", void 0);
exports.OrderMoneySummaryModel = OrderMoneySummaryModel = __decorate([
    (0, graphql_1.ObjectType)('OrderMoneySummary')
], OrderMoneySummaryModel);
let OrderNeighborsModel = class OrderNeighborsModel {
    prevId;
    nextId;
};
exports.OrderNeighborsModel = OrderNeighborsModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], OrderNeighborsModel.prototype, "prevId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], OrderNeighborsModel.prototype, "nextId", void 0);
exports.OrderNeighborsModel = OrderNeighborsModel = __decorate([
    (0, graphql_1.ObjectType)('OrderNeighbors')
], OrderNeighborsModel);
var BulkTransitionResultKindGql;
(function (BulkTransitionResultKindGql) {
    BulkTransitionResultKindGql["moved"] = "moved";
    BulkTransitionResultKindGql["skipped"] = "skipped";
    BulkTransitionResultKindGql["failed"] = "failed";
})(BulkTransitionResultKindGql || (exports.BulkTransitionResultKindGql = BulkTransitionResultKindGql = {}));
(0, graphql_1.registerEnumType)(BulkTransitionResultKindGql, {
    name: 'BulkTransitionResultKind',
    description: '`moved` — the transition ran. `skipped` — the target is not a legal edge from this order’s current status/type. `failed` — it was legal but the move was refused (out of stock, a concurrent change, …); `message` carries why.',
});
let BulkTransitionOutcomeModel = class BulkTransitionOutcomeModel {
    orderId;
    kind;
    message;
};
exports.BulkTransitionOutcomeModel = BulkTransitionOutcomeModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], BulkTransitionOutcomeModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => BulkTransitionResultKindGql),
    __metadata("design:type", String)
], BulkTransitionOutcomeModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Why it was skipped or failed. NULL on `moved`. Never an internal detail — the same user-safe sentence the single-order page would show.',
    }),
    __metadata("design:type", Object)
], BulkTransitionOutcomeModel.prototype, "message", void 0);
exports.BulkTransitionOutcomeModel = BulkTransitionOutcomeModel = __decorate([
    (0, graphql_1.ObjectType)('BulkTransitionOutcome')
], BulkTransitionOutcomeModel);
let BulkTransitionResultModel = class BulkTransitionResultModel {
    moved;
    skipped;
    failed;
    outcomes;
    stockWarnings;
};
exports.BulkTransitionResultModel = BulkTransitionResultModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkTransitionResultModel.prototype, "moved", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkTransitionResultModel.prototype, "skipped", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkTransitionResultModel.prototype, "failed", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BulkTransitionOutcomeModel], {
        description: 'Every order in the selection, in the order it was submitted.',
    }),
    __metadata("design:type", Array)
], BulkTransitionResultModel.prototype, "outcomes", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderStockWarningModel], {
        description: 'Low-stock SKUs the successful moves left behind, de-duplicated across the batch. Not errors — the moves worked.',
    }),
    __metadata("design:type", Array)
], BulkTransitionResultModel.prototype, "stockWarnings", void 0);
exports.BulkTransitionResultModel = BulkTransitionResultModel = __decorate([
    (0, graphql_1.ObjectType)('BulkTransitionResult')
], BulkTransitionResultModel);
let OrderItemModel = class OrderItemModel {
    id;
    skuId;
    productId;
    skuCode;
    titleEn;
    titleAr;
    variety;
    thumbnail;
    kind;
    qty;
    unitCost;
    unitPrice;
    rateBp;
    priceEditable;
    lineTotal;
    canUpsell;
    canCrossSell;
    upsellPrice;
    primaryUnitPrice;
    primaryMinPrice;
};
exports.OrderItemModel = OrderItemModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderItemModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderItemModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderItemModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderItemModel.prototype, "skuCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderItemModel.prototype, "titleEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderItemModel.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderItemModel.prototype, "variety", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderItemModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderItemKindGql),
    __metadata("design:type", String)
], OrderItemModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderItemModel.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderItemModel.prototype, "unitCost", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'NULL on primary lines — their revenue is the order-level primaryTotal, not a per-line price.',
    }),
    __metadata("design:type", Object)
], OrderItemModel.prototype, "unitPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, {
        description: 'Basis points of MARKUP over unitCost that produced unitPrice. HISTORICAL ONLY since 035: nothing derives a price by percentage any more (the drop-shipping +40% became flat per-country amounts), so every line written since is 0 — set outright. A non-zero value on an old line means it was priced by the retired rule.',
    }),
    __metadata("design:type", Number)
], OrderItemModel.prototype, "rateBp", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'May an operator type a price over this line? TRUE only on a priced line of a DROP-SHIPPING order, where the stock is ours and the margin is ours to give away — and even then never below the country floor, which the server enforces. FALSE on every Services line: the merchant owns the stock and therefore owns the number, so repricing it here would be the platform discounting goods it does not own.',
    }),
    __metadata("design:type", Boolean)
], OrderItemModel.prototype, "priceEditable", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderItemModel.prototype, "lineTotal", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'May this PRIMARY line still offer an up-sell? True only when a price actually resolves for this SKU — a stored one, or (drop-shipping only) the country auto-uplift. Since 035 this can be FALSE on drop-shipping too, where the price stopped being derived and became configuration that can be absent. Always false on non-primary lines.',
    }),
    __metadata("design:type", Boolean)
], OrderItemModel.prototype, "canUpsell", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'May this PRIMARY line still offer a cross-sell? True when the product has at least one active cross-sell link in THIS order’s merchant scope — and, on wholesale, at least one of those targets is priced by this merchant. Always false on non-primary lines.',
    }),
    __metadata("design:type", Boolean)
], OrderItemModel.prototype, "canCrossSell", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: "The price the server would use for an up-sell of this PRIMARY line's SKU — the stored platform price, else the drop-shipping country auto-uplift. The add-up-sell dialog pre-fills its editable Unit price box with this. NULL when nothing resolves (the Up-sell button is hidden then) and on non-primary lines.",
    }),
    __metadata("design:type", Object)
], OrderItemModel.prototype, "upsellPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'DISPLAY ONLY (043). The per-piece primary price to show in the line table so it agrees with the COD in the totals: `primaryTotal ÷ qty`, one decimal. Populated ONLY when the order has exactly one primary product line — with more than one there is no honest way to split one COD, so it stays NULL. Always NULL on non-primary lines. Never settles anything; `primaryTotal` remains the order-level number.',
    }),
    __metadata("design:type", Object)
], OrderItemModel.prototype, "primaryUnitPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'The per-piece floor for this PRIMARY line — `product cost + operation` (043), the same number the picker seed and the line-edit price field are checked against. Populated ONLY alongside `primaryUnitPrice` (single primary product line, drop-shipping) and NULL everywhere else. Advisory for the UI; the server re-checks `primaryTotal >= floor * qty` on write.',
    }),
    __metadata("design:type", Object)
], OrderItemModel.prototype, "primaryMinPrice", void 0);
exports.OrderItemModel = OrderItemModel = __decorate([
    (0, graphql_1.ObjectType)('OrderItem')
], OrderItemModel);
let OrderContactModel = class OrderContactModel {
    id;
    channel;
    result;
    note;
    agentId;
    agentLabel;
    occurredAt;
    createdAt;
};
exports.OrderContactModel = OrderContactModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderContactModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => ContactChannelGql),
    __metadata("design:type", String)
], OrderContactModel.prototype, "channel", void 0);
__decorate([
    (0, graphql_1.Field)(() => ContactResultGql),
    __metadata("design:type", String)
], OrderContactModel.prototype, "result", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderContactModel.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], OrderContactModel.prototype, "agentId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderContactModel.prototype, "agentLabel", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'When the CALL happened. Not createdAt — an agent logs the morning’s call after lunch, and the customer’s clock is the one that orders the card stack.',
    }),
    __metadata("design:type", Date)
], OrderContactModel.prototype, "occurredAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], OrderContactModel.prototype, "createdAt", void 0);
exports.OrderContactModel = OrderContactModel = __decorate([
    (0, graphql_1.ObjectType)('OrderContact')
], OrderContactModel);
let OrderFeeModel = class OrderFeeModel {
    feeKey;
    label;
    amount;
};
exports.OrderFeeModel = OrderFeeModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderFeeModel.prototype, "feeKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderFeeModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderFeeModel.prototype, "amount", void 0);
exports.OrderFeeModel = OrderFeeModel = __decorate([
    (0, graphql_1.ObjectType)('OrderFee')
], OrderFeeModel);
let OrderMoneyModel = class OrderMoneyModel {
    primaryTotal;
    liftTotal;
    grandTotal;
    primaryCostTotal;
    liftCostTotal;
    freeGiftCost;
    deliveryFee;
    rtoFee;
    callcenterFee;
    operationFee;
    estimatedOperationFee;
    liftSplitBp;
    marketerPrimaryNet;
    marketerLiftNet;
    companyLiftNet;
    payout;
    giftOverflow;
    feesTotal;
    feePayerId;
    isSettled;
    finalTotal;
    payableTotal;
    liftPercent;
    productCost;
    primaryProfit;
    totalProfit;
    platformShare;
    liftFee;
    liftFeeLines;
    merchantNet;
};
exports.OrderMoneyModel = OrderMoneyModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "primaryTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "liftTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "grandTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "primaryCostTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "liftCostTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "freeGiftCost", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "deliveryFee", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Return-to-origin fee. Non-zero only on a RETURNED drop-shipping order; 0.00 otherwise. Mutually exclusive with deliveryFee.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "rtoFee", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Call-center operation fee. Non-zero only on a DELIVERED drop-shipping order; 0.00 otherwise (a returned order charges RTO instead, a non-drop order itemises profile fees). Rides alongside deliveryFee — both apply to a delivered order.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "callcenterFee", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'The drop-shipping Operation line in force given status: deliveryFee + callcenterFee once delivered, rtoFee once returned, "0.00" before either. Non-drop orders itemise `fees` instead and ignore this.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "operationFee", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Drop-shipping only. The live country/product delivery + call-center rate — READ-ONLY, never settled or written anywhere — shown as the Operation estimate before the order reaches its billing point (delivered/returned). Same figure `operationFee` will snapshot once delivered. Null for non-drop orders.',
    }),
    __metadata("design:type", Object)
], OrderMoneyModel.prototype, "estimatedOperationFee", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderMoneyModel.prototype, "liftSplitBp", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Projected. May be negative — a loss is reported, not clamped.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "marketerPrimaryNet", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Projected. Floored at zero; the original profit is untouchable.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "marketerLiftNet", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "companyLiftNet", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "payout", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Free-gift cost the marketer’s lift could not cover, absorbed by the company. Non-zero means someone gave away more than the up/cross-sell profit justified.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "giftOverflow", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderMoneyModel.prototype, "feesTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, {
        nullable: true,
        description: '130: the AGENCY that is charged the fees of this order (Billing on agency), or null = the merchant. When set, the merchant-facing figures (payout, profit, net) carry NO operation fees; feesTotal / deliveryFee / callcenterFee / rtoFee stay the TRUE fees for staff and the agency.',
    }),
    __metadata("design:type", Object)
], OrderMoneyModel.prototype, "feePayerId", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'True once money has actually moved in the ledger.' }),
    __metadata("design:type", Boolean)
], OrderMoneyModel.prototype, "isSettled", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Operator override of what the customer pays at the door. NULL = no override. Takes NO part in settlement.',
    }),
    __metadata("design:type", Object)
], OrderMoneyModel.prototype, "finalTotal", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'What to collect: finalTotal when set, grandTotal otherwise. The number the driver is told.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "payableTotal", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'liftTotal as a percentage of primaryTotal, one decimal.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "liftPercent", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Drop-shipping only. Σ(unitCost × qty) over every line kind — the whole basket that left the shelf. "0.00" on non-drop orders, which do not show this line.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "productCost", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Projected marketerPrimaryNet — the "Primary Profit" line.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "primaryProfit", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Projected payout (primary + marketer lift) — the "Total Profit" line.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "totalProfit", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: "Projected companyLiftNet — the platform's share of the extra profit. Shown only when > 0, drop-shipping only.",
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "platformShare", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Drop-shipping only. The per-unit up-sell / cross-sell fee from the dropshipping fee profile: accrued rows once billed, the projected rate × units before. "0.00" when none.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "liftFee", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderFeeModel], {
        description: 'The lines behind `liftFee`, each labelled with its per-item rate. Drop-shipping only.',
    }),
    __metadata("design:type", Array)
], OrderMoneyModel.prototype, "liftFeeLines", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Non-drop-shipping "Profit" line: payableTotal − feesTotal, i.e. the order value net of every profile fee owed. "0.00" of interest only to non-drop orders.',
    }),
    __metadata("design:type", String)
], OrderMoneyModel.prototype, "merchantNet", void 0);
exports.OrderMoneyModel = OrderMoneyModel = __decorate([
    (0, graphql_1.ObjectType)('OrderMoney')
], OrderMoneyModel);
let OrderPlaceModel = class OrderPlaceModel {
    id;
    nameEn;
    nameAr;
};
exports.OrderPlaceModel = OrderPlaceModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderPlaceModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderPlaceModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderPlaceModel.prototype, "nameAr", void 0);
exports.OrderPlaceModel = OrderPlaceModel = __decorate([
    (0, graphql_1.ObjectType)('OrderPlace')
], OrderPlaceModel);
let OrderStoreModel = class OrderStoreModel {
    id;
    label;
    platform;
    url;
};
exports.OrderStoreModel = OrderStoreModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderStoreModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderStoreModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderStoreModel.prototype, "platform", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderStoreModel.prototype, "url", void 0);
exports.OrderStoreModel = OrderStoreModel = __decorate([
    (0, graphql_1.ObjectType)('OrderStore')
], OrderStoreModel);
let OrderExtraModel = class OrderExtraModel {
    key;
    value;
};
exports.OrderExtraModel = OrderExtraModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderExtraModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderExtraModel.prototype, "value", void 0);
exports.OrderExtraModel = OrderExtraModel = __decorate([
    (0, graphql_1.ObjectType)('OrderExtra')
], OrderExtraModel);
let OrderCapabilitiesModel = class OrderCapabilitiesModel {
    editItems;
    editClient;
    editPrimaryTotal;
    editSellPrice;
    editFinalTotal;
    requestFinalTotal;
    advanceStatus;
    cancelOrder;
    backToPending;
    resetOrder;
    logContact;
    advanceDispatch;
    viewFees;
    viewMarketerFinance;
    viewCompanyFinance;
    viewMerchant;
};
exports.OrderCapabilitiesModel = OrderCapabilitiesModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "editItems", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "editClient", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "editPrimaryTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "editSellPrice", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "editFinalTotal", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: '`orders.finalTotal.request` and NOT `finalTotal.edit`: may file a final-price change for review ("Send to Review").',
    }),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "requestFinalTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "advanceStatus", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "cancelOrder", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "backToPending", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "resetOrder", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "logContact", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "advanceDispatch", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "viewFees", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "viewMarketerFinance", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "viewCompanyFinance", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderCapabilitiesModel.prototype, "viewMerchant", void 0);
exports.OrderCapabilitiesModel = OrderCapabilitiesModel = __decorate([
    (0, graphql_1.ObjectType)('OrderCapabilities')
], OrderCapabilitiesModel);
let OrderDetailModel = class OrderDetailModel {
    id;
    type;
    status;
    statusLabelKey;
    dispatchStage;
    dispatchStageLabelKey;
    epoch;
    countryId;
    currencyCode;
    currencySymbol;
    countryName;
    qsAwb;
    qsSubstatus;
    shipFailMessage;
    shipFailAt;
    shipFailSource;
    merchantId;
    merchantLabel;
    agentId;
    feeProfileId;
    idPrefix;
    idSuffix;
    stockManaged;
    financeManaged;
    payment;
    awaitingPayment;
    clientName;
    clientPhone;
    clientPhoneCode;
    clientPhoneE164;
    clientPhoneAlt;
    clientEmail;
    clientCity;
    clientArea;
    clientNationalAddress;
    clientAddress;
    clientLat;
    clientLng;
    clientNote;
    clientId;
    store;
    extra;
    callAttempts;
    noAnswerStreak;
    cancelReason;
    items;
    contacts;
    fees;
    estimatedFees;
    paymentOn;
    money;
    nextStatuses;
    nextDispatchStages;
    itemsEditable;
    canBackToPending;
    can;
    createdAt;
    confirmedAt;
    stockAppliedAt;
    financeSettledAt;
    delayedTo;
};
exports.OrderDetailModel = OrderDetailModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderTypeGql),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderStatusGql),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "statusLabelKey", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderDispatchStageGql, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "dispatchStage", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "dispatchStageLabelKey", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderDetailModel.prototype, "epoch", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderDetailModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "qsAwb", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "qsSubstatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "shipFailMessage", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "shipFailAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "shipFailSource", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: "The merchant identity, app-wide format: `#<id>` for every caller, `#<id> <username>` for a `users.viewPii` holder. The `<username>` half is resolved from `users` on a 24h identity-tier cache. Effectively never null now (the `#<id>` form always resolves); the nullable type is a defensive fallback.",
    }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "merchantLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "agentId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "feeProfileId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: '119: the fee profile\'s ID prefix, shown before the id in the quick-view pop-up. NULL = none.',
    }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "idPrefix", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: '120: the fee profile\'s ID suffix, shown after the id in the quick-view pop-up. NULL = none.',
    }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "idSuffix", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderDetailModel.prototype, "stockManaged", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderDetailModel.prototype, "financeManaged", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderPaymentGql, {
        description: '094: COD payment state (see OrderRow.payment).',
    }),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "payment", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Delivered, Payment ON, still `unpaid`: the money figures shown are an estimate and the wallet has not moved.',
    }),
    __metadata("design:type", Boolean)
], OrderDetailModel.prototype, "awaitingPayment", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "clientName", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'The NATIONAL part only. The prefix is clientPhoneCode.',
    }),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "clientPhone", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "clientPhoneCode", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Canonical digits, code + national. The identity we match on.',
    }),
    __metadata("design:type", String)
], OrderDetailModel.prototype, "clientPhoneE164", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "clientPhoneAlt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "clientEmail", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderPlaceModel, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "clientCity", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderPlaceModel, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "clientArea", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "clientNationalAddress", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "clientAddress", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Decimal string. Never a Float.',
    }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "clientLat", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "clientLng", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "clientNote", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, {
        nullable: true,
        description: 'The customer record this order was matched to.',
    }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "clientId", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderStoreModel, {
        nullable: true,
        description: 'NULL when created in-house.',
    }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "store", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderExtraModel], {
        description: 'Free-form pairs the source sent. Usually empty.',
    }),
    __metadata("design:type", Array)
], OrderDetailModel.prototype, "extra", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderDetailModel.prototype, "callAttempts", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderDetailModel.prototype, "noAnswerStreak", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "cancelReason", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderItemModel]),
    __metadata("design:type", Array)
], OrderDetailModel.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderContactModel]),
    __metadata("design:type", Array)
], OrderDetailModel.prototype, "contacts", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderFeeModel]),
    __metadata("design:type", Array)
], OrderDetailModel.prototype, "fees", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderFeeModel], {
        description: 'Fee-profile orders not yet delivered/returned/cancelled: every fee delivery WILL charge (already-accrued ones at their real amount). Empty otherwise. Same projection as the queue badge.',
    }),
    __metadata("design:type", Array)
], OrderDetailModel.prototype, "estimatedFees", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: "The fee profile's CURRENT Payment flag (the order's own snapshot can be stale). true for drop-shipping.",
    }),
    __metadata("design:type", Boolean)
], OrderDetailModel.prototype, "paymentOn", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderMoneyModel),
    __metadata("design:type", OrderMoneyModel)
], OrderDetailModel.prototype, "money", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderStatusGql]),
    __metadata("design:type", Array)
], OrderDetailModel.prototype, "nextStatuses", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderDispatchStageGql]),
    __metadata("design:type", Array)
], OrderDetailModel.prototype, "nextDispatchStages", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'The products and client sections are open only in pending/processing/no_answer — before anything has been committed.',
    }),
    __metadata("design:type", Boolean)
], OrderDetailModel.prototype, "itemsEditable", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderDetailModel.prototype, "canBackToPending", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderCapabilitiesModel, {
        description: 'What THIS caller may do. Permissions × state machine, resolved server-side.',
    }),
    __metadata("design:type", OrderCapabilitiesModel)
], OrderDetailModel.prototype, "can", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], OrderDetailModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "confirmedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "stockAppliedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "financeSettledAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OrderDetailModel.prototype, "delayedTo", void 0);
exports.OrderDetailModel = OrderDetailModel = __decorate([
    (0, graphql_1.ObjectType)('OrderDetail')
], OrderDetailModel);
let OrderActivityModel = class OrderActivityModel {
    id;
    occurredAt;
    actorId;
    actorLabel;
    action;
    summary;
    changes;
};
exports.OrderActivityModel = OrderActivityModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderActivityModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], OrderActivityModel.prototype, "occurredAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], OrderActivityModel.prototype, "actorId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderActivityModel.prototype, "actorLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderActivityModel.prototype, "action", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderActivityModel.prototype, "summary", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderActivityChangeModel], {
        description: 'Changed fields only, before → after. Empty for actions that changed nothing structural.',
    }),
    __metadata("design:type", Array)
], OrderActivityModel.prototype, "changes", void 0);
exports.OrderActivityModel = OrderActivityModel = __decorate([
    (0, graphql_1.ObjectType)('OrderActivity')
], OrderActivityModel);
let OrderActivityChangeModel = class OrderActivityChangeModel {
    field;
    before;
    after;
};
exports.OrderActivityChangeModel = OrderActivityChangeModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderActivityChangeModel.prototype, "field", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderActivityChangeModel.prototype, "before", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderActivityChangeModel.prototype, "after", void 0);
exports.OrderActivityChangeModel = OrderActivityChangeModel = __decorate([
    (0, graphql_1.ObjectType)('OrderActivityChange')
], OrderActivityChangeModel);
let OrderStatusFlowEntryModel = class OrderStatusFlowEntryModel {
    at;
    kind;
    status;
    fromStatus;
    dispatchStage;
    actorLabel;
    cancelReason;
};
exports.OrderStatusFlowEntryModel = OrderStatusFlowEntryModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], OrderStatusFlowEntryModel.prototype, "at", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: "'created' | 'status' | 'dispatch' | 'reset'",
    }),
    __metadata("design:type", String)
], OrderStatusFlowEntryModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Status entered (status/reset) — null for created/dispatch.',
    }),
    __metadata("design:type", Object)
], OrderStatusFlowEntryModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Status left — set on reset only.',
    }),
    __metadata("design:type", Object)
], OrderStatusFlowEntryModel.prototype, "fromStatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Dispatch sub-stage entered — set on dispatch only.',
    }),
    __metadata("design:type", Object)
], OrderStatusFlowEntryModel.prototype, "dispatchStage", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Who did it. Null for the order’s own merchant (never disclosed to them) and for system moves.',
    }),
    __metadata("design:type", Object)
], OrderStatusFlowEntryModel.prototype, "actorLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Why the order was cancelled — set on a cancelled status entry only.',
    }),
    __metadata("design:type", Object)
], OrderStatusFlowEntryModel.prototype, "cancelReason", void 0);
exports.OrderStatusFlowEntryModel = OrderStatusFlowEntryModel = __decorate([
    (0, graphql_1.ObjectType)('OrderStatusFlowEntry')
], OrderStatusFlowEntryModel);
let CancelReasonModel = class CancelReasonModel {
    id;
    content;
};
exports.CancelReasonModel = CancelReasonModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CancelReasonModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CancelReasonModel.prototype, "content", void 0);
exports.CancelReasonModel = CancelReasonModel = __decorate([
    (0, graphql_1.ObjectType)('CancelReason')
], CancelReasonModel);
let ProductOptionModel = class ProductOptionModel {
    productId;
    title;
    slug;
};
exports.ProductOptionModel = ProductOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ProductOptionModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductOptionModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductOptionModel.prototype, "slug", void 0);
exports.ProductOptionModel = ProductOptionModel = __decorate([
    (0, graphql_1.ObjectType)('ProductOption')
], ProductOptionModel);
let OrderPickerOptionModel = class OrderPickerOptionModel {
    skuId;
    productId;
    code;
    titleEn;
    titleAr;
    variety;
    thumbnail;
    categoryId;
    offerPrice;
    primaryAutoPrice;
    primaryMinPrice;
    stock;
};
exports.OrderPickerOptionModel = OrderPickerOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderPickerOptionModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderPickerOptionModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderPickerOptionModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderPickerOptionModel.prototype, "titleEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderPickerOptionModel.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderPickerOptionModel.prototype, "variety", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderPickerOptionModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], OrderPickerOptionModel.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Decimal string — what this line will cost the CUSTOMER, already resolved: trader price +40% on a drop-shipping order, the merchant’s own manual number on a wholesale one. NULL for primary and free_gift, which have no per-piece price. The cost basis is deliberately absent from this payload: it is what we pay, and this dialog is open in front of an agent who is on the phone to the customer.',
    }),
    __metadata("design:type", Object)
], OrderPickerOptionModel.prototype, "offerPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'PRIMARY picker, drop-shipping only (043). Suggested per-piece selling price: configured `sell_price`, else `primary_margin` on `cost + operation`, else `cost + operation`. NULL for other kinds, on wholesale, and where the country has no `country_fees` row. The manual order form multiplies this by qty to pre-fill the order COD.',
    }),
    __metadata("design:type", Object)
], OrderPickerOptionModel.prototype, "primaryAutoPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'PRIMARY picker, drop-shipping only (043). `cost + operation` — the floor the pre-filled COD may not go below.',
    }),
    __metadata("design:type", Object)
], OrderPickerOptionModel.prototype, "primaryMinPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderPickerOptionModel.prototype, "stock", void 0);
exports.OrderPickerOptionModel = OrderPickerOptionModel = __decorate([
    (0, graphql_1.ObjectType)('OrderPickerOption')
], OrderPickerOptionModel);
let OrderPickerCategoryModel = class OrderPickerCategoryModel {
    id;
    nameEn;
    nameAr;
};
exports.OrderPickerCategoryModel = OrderPickerCategoryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderPickerCategoryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderPickerCategoryModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderPickerCategoryModel.prototype, "nameAr", void 0);
exports.OrderPickerCategoryModel = OrderPickerCategoryModel = __decorate([
    (0, graphql_1.ObjectType)('OrderPickerCategory')
], OrderPickerCategoryModel);
let OrderPickerResultModel = class OrderPickerResultModel {
    items;
    categories;
    hasMore;
};
exports.OrderPickerResultModel = OrderPickerResultModel;
__decorate([
    (0, graphql_1.Field)(() => [OrderPickerOptionModel]),
    __metadata("design:type", Array)
], OrderPickerResultModel.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderPickerCategoryModel], {
        description: 'Only categories that actually have a product in this scope.',
    }),
    __metadata("design:type", Array)
], OrderPickerResultModel.prototype, "categories", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'The scope had more rows than the limit — refine the search.',
    }),
    __metadata("design:type", Boolean)
], OrderPickerResultModel.prototype, "hasMore", void 0);
exports.OrderPickerResultModel = OrderPickerResultModel = __decorate([
    (0, graphql_1.ObjectType)('OrderPickerResult')
], OrderPickerResultModel);
let OrderListArgs = class OrderListArgs extends admin_args_1.AdminListArgs {
    status;
    statuses;
    type;
    types;
    countryId;
    merchantId;
    merchantIds;
    agencyId;
    agentId;
    unassigned;
    failedShipping;
    dateField;
    cityId;
    cancelReasonId;
    productIds;
    skuIds;
    callCount;
    payment;
    cold;
};
exports.OrderListArgs = OrderListArgs;
__decorate([
    (0, graphql_1.Field)(() => OrderStatusGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(OrderStatusGql),
    __metadata("design:type", String)
], OrderListArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderStatusGql], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(10),
    (0, class_validator_1.IsEnum)(OrderStatusGql, { each: true }),
    __metadata("design:type", Array)
], OrderListArgs.prototype, "statuses", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderTypeGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(OrderTypeGql),
    __metadata("design:type", String)
], OrderListArgs.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderTypeGql], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(4),
    (0, class_validator_1.IsEnum)(OrderTypeGql, { each: true }),
    __metadata("design:type", Array)
], OrderListArgs.prototype, "types", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], OrderListArgs.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], OrderListArgs.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.IsNumberString)({}, { each: true }),
    __metadata("design:type", Array)
], OrderListArgs.prototype, "merchantIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], OrderListArgs.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, {
        nullable: true,
        description: 'Assigned operator. The "My Orders" view pins this to the caller.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], OrderListArgs.prototype, "agentId", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, {
        nullable: true,
        description: 'Only orders with no assigned operator. Takes precedence over agentId.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], OrderListArgs.prototype, "unassigned", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, {
        nullable: true,
        description: 'Only WFD orders whose latest WFD → DIP attempt failed. Needs orders.failedShipping.view.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], OrderListArgs.prototype, "failedShipping", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderDateFieldGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(OrderDateFieldGql),
    __metadata("design:type", String)
], OrderListArgs.prototype, "dateField", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], OrderListArgs.prototype, "cityId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true, description: 'Cancellation reason id.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], OrderListArgs.prototype, "cancelReasonId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], OrderListArgs.prototype, "productIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.IsNumberString)({}, { each: true }),
    __metadata("design:type", Array)
], OrderListArgs.prototype, "skuIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^([0-8]|9plus)$/),
    __metadata("design:type", String)
], OrderListArgs.prototype, "callCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(paid|unpaid|refunded)$/),
    __metadata("design:type", String)
], OrderListArgs.prototype, "payment", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], OrderListArgs.prototype, "cold", void 0);
exports.OrderListArgs = OrderListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], OrderListArgs);
let OrderExportArgs = class OrderExportArgs extends OrderListArgs {
    columns;
};
exports.OrderExportArgs = OrderExportArgs;
__decorate([
    (0, graphql_1.Field)(() => [String], {
        nullable: true,
        description: 'Column keys to include. Omitted/empty => every column. Unknown keys are ignored; order is always the canonical sheet order.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(64),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.MaxLength)(40, { each: true }),
    __metadata("design:type", Array)
], OrderExportArgs.prototype, "columns", void 0);
exports.OrderExportArgs = OrderExportArgs = __decorate([
    (0, graphql_1.ArgsType)()
], OrderExportArgs);
let TransitionOrderInput = class TransitionOrderInput {
    orderId;
    to;
    cancelReasonId;
    delayedTo;
};
exports.TransitionOrderInput = TransitionOrderInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], TransitionOrderInput.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderStatusGql),
    (0, class_validator_1.IsEnum)(OrderStatusGql),
    __metadata("design:type", String)
], TransitionOrderInput.prototype, "to", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, {
        nullable: true,
        description: 'Required when moving to cancelled — ck_orders_cancel_reason.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], TransitionOrderInput.prototype, "cancelReasonId", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, {
        nullable: true,
        description: 'Required when moving to delayed — the call-back date. Date-only, ' +
            'ignored/cleared for every other target status.',
    }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Date)
], TransitionOrderInput.prototype, "delayedTo", void 0);
exports.TransitionOrderInput = TransitionOrderInput = __decorate([
    (0, graphql_1.InputType)()
], TransitionOrderInput);
let AdvanceOrderDispatchInput = class AdvanceOrderDispatchInput {
    orderId;
    to;
};
exports.AdvanceOrderDispatchInput = AdvanceOrderDispatchInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AdvanceOrderDispatchInput.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderDispatchStageGql),
    (0, class_validator_1.IsEnum)(OrderDispatchStageGql),
    __metadata("design:type", String)
], AdvanceOrderDispatchInput.prototype, "to", void 0);
exports.AdvanceOrderDispatchInput = AdvanceOrderDispatchInput = __decorate([
    (0, graphql_1.InputType)()
], AdvanceOrderDispatchInput);
let LogContactInput = class LogContactInput {
    orderId;
    channel;
    result;
    note;
    occurredAt;
};
exports.LogContactInput = LogContactInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], LogContactInput.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => ContactChannelGql),
    (0, class_validator_1.IsEnum)(ContactChannelGql),
    __metadata("design:type", String)
], LogContactInput.prototype, "channel", void 0);
__decorate([
    (0, graphql_1.Field)(() => ContactResultGql),
    (0, class_validator_1.IsEnum)(ContactResultGql),
    __metadata("design:type", String)
], LogContactInput.prototype, "result", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    __metadata("design:type", String)
], LogContactInput.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, {
        nullable: true,
        description: 'When the call happened. Defaults to now; a future time is refused.',
    }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Date)
], LogContactInput.prototype, "occurredAt", void 0);
exports.LogContactInput = LogContactInput = __decorate([
    (0, graphql_1.InputType)()
], LogContactInput);
let AddOrderItemInput = class AddOrderItemInput {
    orderId;
    skuId;
    kind;
    qty;
    unitPrice;
};
exports.AddOrderItemInput = AddOrderItemInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AddOrderItemInput.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AddOrderItemInput.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderItemKindGql),
    (0, class_validator_1.IsEnum)(OrderItemKindGql),
    __metadata("design:type", String)
], AddOrderItemInput.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], AddOrderItemInput.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)({
        nullable: true,
        description: 'Decimal string. Operator override of the tier default; rejected on primary and free-gift lines.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AddOrderItemInput.prototype, "unitPrice", void 0);
exports.AddOrderItemInput = AddOrderItemInput = __decorate([
    (0, graphql_1.InputType)()
], AddOrderItemInput);
let UpdateOrderItemInput = class UpdateOrderItemInput {
    itemId;
    qty;
    unitPrice;
};
exports.UpdateOrderItemInput = UpdateOrderItemInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], UpdateOrderItemInput.prototype, "itemId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], UpdateOrderItemInput.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], UpdateOrderItemInput.prototype, "unitPrice", void 0);
exports.UpdateOrderItemInput = UpdateOrderItemInput = __decorate([
    (0, graphql_1.InputType)()
], UpdateOrderItemInput);
let SetPrimaryTotalInput = class SetPrimaryTotalInput {
    orderId;
    total;
};
exports.SetPrimaryTotalInput = SetPrimaryTotalInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], SetPrimaryTotalInput.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'Decimal string.' }),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], SetPrimaryTotalInput.prototype, "total", void 0);
exports.SetPrimaryTotalInput = SetPrimaryTotalInput = __decorate([
    (0, graphql_1.InputType)()
], SetPrimaryTotalInput);
let RequestFinalTotalInput = class RequestFinalTotalInput {
    orderId;
    total;
};
exports.RequestFinalTotalInput = RequestFinalTotalInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], RequestFinalTotalInput.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'Decimal string. Must be >= primaryTotal.' }),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], RequestFinalTotalInput.prototype, "total", void 0);
exports.RequestFinalTotalInput = RequestFinalTotalInput = __decorate([
    (0, graphql_1.InputType)()
], RequestFinalTotalInput);
let DecideFinalTotalRequestInput = class DecideFinalTotalRequestInput {
    requestId;
    approve;
    reason;
};
exports.DecideFinalTotalRequestInput = DecideFinalTotalRequestInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], DecideFinalTotalRequestInput.prototype, "requestId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], DecideFinalTotalRequestInput.prototype, "approve", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true, description: 'Optional reason, rejections only.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], DecideFinalTotalRequestInput.prototype, "reason", void 0);
exports.DecideFinalTotalRequestInput = DecideFinalTotalRequestInput = __decorate([
    (0, graphql_1.InputType)()
], DecideFinalTotalRequestInput);
let FinalPriceRequestModel = class FinalPriceRequestModel {
    id;
    orderId;
    status;
    oldTotal;
    newTotal;
    rejectReason;
    requestedById;
    requestedByName;
    decidedByName;
    createdAt;
    decidedAt;
};
exports.FinalPriceRequestModel = FinalPriceRequestModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], FinalPriceRequestModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], FinalPriceRequestModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'pending | approved | rejected' }),
    __metadata("design:type", String)
], FinalPriceRequestModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], FinalPriceRequestModel.prototype, "oldTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], FinalPriceRequestModel.prototype, "newTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], FinalPriceRequestModel.prototype, "rejectReason", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], FinalPriceRequestModel.prototype, "requestedById", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], FinalPriceRequestModel.prototype, "requestedByName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], FinalPriceRequestModel.prototype, "decidedByName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], FinalPriceRequestModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], FinalPriceRequestModel.prototype, "decidedAt", void 0);
exports.FinalPriceRequestModel = FinalPriceRequestModel = __decorate([
    (0, graphql_1.ObjectType)('FinalPriceRequest')
], FinalPriceRequestModel);
let SetFinalTotalInput = class SetFinalTotalInput {
    orderId;
    total;
};
exports.SetFinalTotalInput = SetFinalTotalInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], SetFinalTotalInput.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)({
        nullable: true,
        description: 'Decimal string, or NULL to clear the override so the customer pays the order total. Must be >= primaryTotal.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], SetFinalTotalInput.prototype, "total", void 0);
exports.SetFinalTotalInput = SetFinalTotalInput = __decorate([
    (0, graphql_1.InputType)()
], SetFinalTotalInput);
let AssignOrdersInput = class AssignOrdersInput {
    orderIds;
    agentId;
};
exports.AssignOrdersInput = AssignOrdersInput;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.IsNumberString)({}, { each: true }),
    __metadata("design:type", Array)
], AssignOrdersInput.prototype, "orderIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, {
        nullable: true,
        description: 'The staff user to assign as operator, or NULL to unassign.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AssignOrdersInput.prototype, "agentId", void 0);
exports.AssignOrdersInput = AssignOrdersInput = __decorate([
    (0, graphql_1.InputType)()
], AssignOrdersInput);
let BulkOrderIdsInput = class BulkOrderIdsInput {
    orderIds;
};
exports.BulkOrderIdsInput = BulkOrderIdsInput;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.IsNumberString)({}, { each: true }),
    __metadata("design:type", Array)
], BulkOrderIdsInput.prototype, "orderIds", void 0);
exports.BulkOrderIdsInput = BulkOrderIdsInput = __decorate([
    (0, graphql_1.InputType)()
], BulkOrderIdsInput);
let BulkTransitionOrdersInput = class BulkTransitionOrdersInput {
    orderIds;
    to;
    cancelReasonId;
    delayedTo;
};
exports.BulkTransitionOrdersInput = BulkTransitionOrdersInput;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.IsNumberString)({}, { each: true }),
    __metadata("design:type", Array)
], BulkTransitionOrdersInput.prototype, "orderIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderStatusGql, { description: 'The single target status.' }),
    (0, class_validator_1.IsEnum)(OrderStatusGql),
    __metadata("design:type", String)
], BulkTransitionOrdersInput.prototype, "to", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, {
        nullable: true,
        description: 'Required when `to` is `cancelled` or `returned`. Applied to every order in the batch.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], BulkTransitionOrdersInput.prototype, "cancelReasonId", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, {
        nullable: true,
        description: 'Required when `to` is `delayed`. Applied to every order in the batch.',
    }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Date)
], BulkTransitionOrdersInput.prototype, "delayedTo", void 0);
exports.BulkTransitionOrdersInput = BulkTransitionOrdersInput = __decorate([
    (0, graphql_1.InputType)()
], BulkTransitionOrdersInput);
let OrderAgentOptionModel = class OrderAgentOptionModel {
    id;
    label;
};
exports.OrderAgentOptionModel = OrderAgentOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderAgentOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderAgentOptionModel.prototype, "label", void 0);
exports.OrderAgentOptionModel = OrderAgentOptionModel = __decorate([
    (0, graphql_1.ObjectType)('OrderAgentOption')
], OrderAgentOptionModel);
let OrderMarketerOptionModel = class OrderMarketerOptionModel {
    id;
    label;
};
exports.OrderMarketerOptionModel = OrderMarketerOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderMarketerOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderMarketerOptionModel.prototype, "label", void 0);
exports.OrderMarketerOptionModel = OrderMarketerOptionModel = __decorate([
    (0, graphql_1.ObjectType)('OrderMarketerOption')
], OrderMarketerOptionModel);
let OrderProductFilterOptionModel = class OrderProductFilterOptionModel {
    productId;
    titleEn;
    titleAr;
    thumbnail;
};
exports.OrderProductFilterOptionModel = OrderProductFilterOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderProductFilterOptionModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderProductFilterOptionModel.prototype, "titleEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderProductFilterOptionModel.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderProductFilterOptionModel.prototype, "thumbnail", void 0);
exports.OrderProductFilterOptionModel = OrderProductFilterOptionModel = __decorate([
    (0, graphql_1.ObjectType)('OrderProductFilterOption')
], OrderProductFilterOptionModel);
let OrderSkuFilterOptionModel = class OrderSkuFilterOptionModel {
    skuId;
    code;
    titleEn;
    titleAr;
    variety;
};
exports.OrderSkuFilterOptionModel = OrderSkuFilterOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderSkuFilterOptionModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderSkuFilterOptionModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderSkuFilterOptionModel.prototype, "titleEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderSkuFilterOptionModel.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderSkuFilterOptionModel.prototype, "variety", void 0);
exports.OrderSkuFilterOptionModel = OrderSkuFilterOptionModel = __decorate([
    (0, graphql_1.ObjectType)('OrderSkuFilterOption')
], OrderSkuFilterOptionModel);
let QuickSearchOrderModel = class QuickSearchOrderModel {
    id;
    clientName;
    phone;
    thumbnail;
};
exports.QuickSearchOrderModel = QuickSearchOrderModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], QuickSearchOrderModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QuickSearchOrderModel.prototype, "clientName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QuickSearchOrderModel.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QuickSearchOrderModel.prototype, "thumbnail", void 0);
exports.QuickSearchOrderModel = QuickSearchOrderModel = __decorate([
    (0, graphql_1.ObjectType)('QuickSearchOrder')
], QuickSearchOrderModel);
let QuickSearchProductModel = class QuickSearchProductModel {
    id;
    titleEn;
    titleAr;
    slug;
    thumbnail;
    price;
};
exports.QuickSearchProductModel = QuickSearchProductModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], QuickSearchProductModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QuickSearchProductModel.prototype, "titleEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QuickSearchProductModel.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QuickSearchProductModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QuickSearchProductModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QuickSearchProductModel.prototype, "price", void 0);
exports.QuickSearchProductModel = QuickSearchProductModel = __decorate([
    (0, graphql_1.ObjectType)('QuickSearchProduct')
], QuickSearchProductModel);
let QuickSearchModel = class QuickSearchModel {
    orders;
    products;
};
exports.QuickSearchModel = QuickSearchModel;
__decorate([
    (0, graphql_1.Field)(() => [QuickSearchOrderModel]),
    __metadata("design:type", Array)
], QuickSearchModel.prototype, "orders", void 0);
__decorate([
    (0, graphql_1.Field)(() => [QuickSearchProductModel]),
    __metadata("design:type", Array)
], QuickSearchModel.prototype, "products", void 0);
exports.QuickSearchModel = QuickSearchModel = __decorate([
    (0, graphql_1.ObjectType)('QuickSearch')
], QuickSearchModel);
let OrderDeleteLinkModel = class OrderDeleteLinkModel {
    label;
    count;
};
exports.OrderDeleteLinkModel = OrderDeleteLinkModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderDeleteLinkModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderDeleteLinkModel.prototype, "count", void 0);
exports.OrderDeleteLinkModel = OrderDeleteLinkModel = __decorate([
    (0, graphql_1.ObjectType)('OrderDeleteLink')
], OrderDeleteLinkModel);
let OrderDeleteBlockerModel = class OrderDeleteBlockerModel {
    id;
    reason;
};
exports.OrderDeleteBlockerModel = OrderDeleteBlockerModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OrderDeleteBlockerModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderDeleteBlockerModel.prototype, "reason", void 0);
exports.OrderDeleteBlockerModel = OrderDeleteBlockerModel = __decorate([
    (0, graphql_1.ObjectType)('OrderDeleteBlocker')
], OrderDeleteBlockerModel);
let OrderDeletePreviewModel = class OrderDeletePreviewModel {
    archivable;
    blockers;
    links;
};
exports.OrderDeletePreviewModel = OrderDeletePreviewModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, {
        description: 'Orders in the selection the caller may archive right now.',
    }),
    __metadata("design:type", Number)
], OrderDeletePreviewModel.prototype, "archivable", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderDeleteBlockerModel], {
        description: 'Orders that cannot be archived, each with the reason.',
    }),
    __metadata("design:type", Array)
], OrderDeletePreviewModel.prototype, "blockers", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderDeleteLinkModel], {
        description: 'Attached records across the selection — kept, hidden with the order.',
    }),
    __metadata("design:type", Array)
], OrderDeletePreviewModel.prototype, "links", void 0);
exports.OrderDeletePreviewModel = OrderDeletePreviewModel = __decorate([
    (0, graphql_1.ObjectType)('OrderDeletePreview')
], OrderDeletePreviewModel);
let OrderFilterOptionArgs = class OrderFilterOptionArgs {
    search;
    limit;
};
exports.OrderFilterOptionArgs = OrderFilterOptionArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], OrderFilterOptionArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true, description: 'Default 20, hard cap 50.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], OrderFilterOptionArgs.prototype, "limit", void 0);
exports.OrderFilterOptionArgs = OrderFilterOptionArgs = __decorate([
    (0, graphql_1.ArgsType)()
], OrderFilterOptionArgs);
let OrderExtraInput = class OrderExtraInput {
    key;
    value;
};
exports.OrderExtraInput = OrderExtraInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], OrderExtraInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], OrderExtraInput.prototype, "value", void 0);
exports.OrderExtraInput = OrderExtraInput = __decorate([
    (0, graphql_1.InputType)()
], OrderExtraInput);
let UpdateOrderClientInput = class UpdateOrderClientInput {
    orderId;
    name;
    phoneCode;
    phone;
    phoneAlt;
    email;
    cityId;
    areaId;
    nationalAddress;
    address;
    lat;
    lng;
    note;
    extra;
};
exports.UpdateOrderClientInput = UpdateOrderClientInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Dial prefix, digits only. A hint — a pasted prefix overrides it.',
    }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(6),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "phoneCode", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'As typed or pasted. Normalised server-side.' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "phoneAlt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(190),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "cityId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "areaId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(190),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "nationalAddress", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "address", void 0);
__decorate([
    (0, graphql_1.Field)({
        nullable: true,
        description: 'Decimal string. Sent WITH lng or not at all.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(24),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "lat", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(24),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "lng", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    __metadata("design:type", String)
], UpdateOrderClientInput.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderExtraInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Array)
], UpdateOrderClientInput.prototype, "extra", void 0);
exports.UpdateOrderClientInput = UpdateOrderClientInput = __decorate([
    (0, graphql_1.InputType)()
], UpdateOrderClientInput);
let OrderPickerArgs = class OrderPickerArgs {
    orderId;
    kind;
    sourceSkuId;
    search;
    categoryId;
    limit;
};
exports.OrderPickerArgs = OrderPickerArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], OrderPickerArgs.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => OrderItemKindGql, {
        description: 'Which list to open. Each kind has its own eligibility rule, and the picker only ever offers what addOrderItem would accept.',
    }),
    (0, class_validator_1.IsEnum)(OrderItemKindGql),
    __metadata("design:type", String)
], OrderPickerArgs.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, {
        nullable: true,
        description: "Cross-sell only (036): the primary line's SKU the picker was opened from. Cross-sell is a SKU→SKU edge, so the list is exactly the targets of THIS variant's `sku_cross_sells` rows.",
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], OrderPickerArgs.prototype, "sourceSkuId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], OrderPickerArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], OrderPickerArgs.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], OrderPickerArgs.prototype, "limit", void 0);
exports.OrderPickerArgs = OrderPickerArgs = __decorate([
    (0, graphql_1.ArgsType)()
], OrderPickerArgs);
//# sourceMappingURL=orders.models.js.map