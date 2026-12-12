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
exports.WalletCountryModel = exports.WalletTxnListArgs = exports.SetWalletTxnStatusInput = exports.WalletTxnCorrectionInput = exports.WalletCorrectionCostLineInput = exports.WalletCorrectionFeeInput = exports.WalletTxnCorrectionPreviewModel = exports.WalletTxnCorrectionDraftModel = exports.WalletTxnCorrectionFeeModel = exports.WalletTxnCorrectionCostLineModel = exports.WalletTxnDetailModel = exports.WalletTxnBalanceModel = exports.WalletTxnPaymentModel = exports.WalletTxnBreakdownModel = exports.WalletTxnLedgerLineModel = exports.WalletTxnCostLineModel = exports.WalletTxnFeeLineModel = exports.WalletTxnPageModel = exports.WalletDispatchedTotalModel = exports.WalletDispatchedModel = exports.WalletDispatchedRowModel = exports.WalletTotalModel = exports.WalletTxnRowModel = exports.WalletOverviewModel = exports.WalletTxnStatusGql = exports.WalletCategoryGql = exports.WalletDocTypeGql = exports.WalletTxnKindGql = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const admin_args_1 = require("../admin/admin.args");
const admin_models_1 = require("../admin/admin.models");
var WalletTxnKindGql;
(function (WalletTxnKindGql) {
    WalletTxnKindGql["order"] = "order";
    WalletTxnKindGql["adjustment"] = "adjustment";
    WalletTxnKindGql["payout"] = "payout";
    WalletTxnKindGql["refund"] = "refund";
    WalletTxnKindGql["commission"] = "commission";
    WalletTxnKindGql["store_fee"] = "store_fee";
    WalletTxnKindGql["agency_fee"] = "agency_fee";
})(WalletTxnKindGql || (exports.WalletTxnKindGql = WalletTxnKindGql = {}));
(0, graphql_1.registerEnumType)(WalletTxnKindGql, {
    name: 'WalletTxnKind',
    description: 'order = one order settlement; adjustment = manual correction; payout = cash-out (reserved); refund = the negative mirror of a refunded payout; commission = the referring affiliate per-order credit for a referred merchant; store_fee = a store subscription / over-quota order fee; agency_fee = the fees an agency owes for one order of its merchants (Billing on agency).',
});
var WalletDocTypeGql;
(function (WalletDocTypeGql) {
    WalletDocTypeGql["payout"] = "payout";
    WalletDocTypeGql["invoice"] = "invoice";
})(WalletDocTypeGql || (exports.WalletDocTypeGql = WalletDocTypeGql = {}));
var WalletCategoryGql;
(function (WalletCategoryGql) {
    WalletCategoryGql["delivered"] = "delivered";
    WalletCategoryGql["returned"] = "returned";
    WalletCategoryGql["other_order"] = "other_order";
    WalletCategoryGql["withdrawal"] = "withdrawal";
    WalletCategoryGql["invoice_payment"] = "invoice_payment";
    WalletCategoryGql["adjustment"] = "adjustment";
    WalletCategoryGql["payout"] = "payout";
    WalletCategoryGql["refunded"] = "refunded";
})(WalletCategoryGql || (exports.WalletCategoryGql = WalletCategoryGql = {}));
(0, graphql_1.registerEnumType)(WalletCategoryGql, { name: 'WalletCategory' });
(0, graphql_1.registerEnumType)(WalletDocTypeGql, {
    name: 'WalletDocType',
    description: 'payout = we owe the merchant; invoice = he owes us. Derived from the sign of grossBase.',
});
var WalletTxnStatusGql;
(function (WalletTxnStatusGql) {
    WalletTxnStatusGql["approved"] = "approved";
    WalletTxnStatusGql["pending"] = "pending";
    WalletTxnStatusGql["rejected"] = "rejected";
})(WalletTxnStatusGql || (exports.WalletTxnStatusGql = WalletTxnStatusGql = {}));
(0, graphql_1.registerEnumType)(WalletTxnStatusGql, {
    name: 'WalletTxnStatus',
    description: 'approved → Withdrawn Balance; pending → Pending Balance; rejected → neither.',
});
let WalletOverviewModel = class WalletOverviewModel {
    pendingBase;
    withdrawnBase;
    estimatedBase;
    baseCurrency;
    displayCurrencyCode;
    isInvoice;
    invoiceAmount;
    invoiceCurrency;
    pendingLocal;
    pendingCurrency;
    withdrawnLocal;
    withdrawnCurrency;
    estimatedLocal;
    estimatedCurrency;
    unpaidBase;
    unpaidLocal;
    unpaidCurrency;
    totalWithdrawnBase;
    totalWithdrawnLocal;
    totalWithdrawnCurrency;
    feesBase;
    feesLocal;
    feesCurrency;
};
exports.WalletOverviewModel = WalletOverviewModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletOverviewModel.prototype, "pendingBase", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletOverviewModel.prototype, "withdrawnBase", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletOverviewModel.prototype, "estimatedBase", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletOverviewModel.prototype, "baseCurrency", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "displayCurrencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], WalletOverviewModel.prototype, "isInvoice", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletOverviewModel.prototype, "invoiceAmount", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletOverviewModel.prototype, "invoiceCurrency", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "pendingLocal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "pendingCurrency", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "withdrawnLocal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "withdrawnCurrency", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "estimatedLocal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "estimatedCurrency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletOverviewModel.prototype, "unpaidBase", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "unpaidLocal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "unpaidCurrency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletOverviewModel.prototype, "totalWithdrawnBase", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "totalWithdrawnLocal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "totalWithdrawnCurrency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletOverviewModel.prototype, "feesBase", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "feesLocal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletOverviewModel.prototype, "feesCurrency", void 0);
exports.WalletOverviewModel = WalletOverviewModel = __decorate([
    (0, graphql_1.ObjectType)('WalletOverview')
], WalletOverviewModel);
let WalletTxnRowModel = class WalletTxnRowModel {
    id;
    kind;
    docType;
    label;
    status;
    userId;
    userLabel;
    orderId;
    epoch;
    grossBase;
    grossSrc;
    currencyCode;
    codAmount;
    orderStatus;
    primaryTotal;
    feesTotal;
    proofUrl;
    note;
    createdAt;
    decidedAt;
};
exports.WalletTxnRowModel = WalletTxnRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], WalletTxnRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletTxnKindGql),
    __metadata("design:type", String)
], WalletTxnRowModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletDocTypeGql),
    __metadata("design:type", String)
], WalletTxnRowModel.prototype, "docType", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnRowModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletTxnStatusGql),
    __metadata("design:type", String)
], WalletTxnRowModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], WalletTxnRowModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "userLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "epoch", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnRowModel.prototype, "grossBase", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "grossSrc", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "codAmount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "orderStatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "primaryTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "feesTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "proofUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], WalletTxnRowModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnRowModel.prototype, "decidedAt", void 0);
exports.WalletTxnRowModel = WalletTxnRowModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnRow')
], WalletTxnRowModel);
let WalletTotalModel = class WalletTotalModel {
    currencyCode;
    count;
    cod;
    fees;
    commission;
    commissionBase;
};
exports.WalletTotalModel = WalletTotalModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTotalModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], WalletTotalModel.prototype, "count", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTotalModel.prototype, "cod", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTotalModel.prototype, "fees", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTotalModel.prototype, "commission", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTotalModel.prototype, "commissionBase", void 0);
exports.WalletTotalModel = WalletTotalModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTotal')
], WalletTotalModel);
let WalletDispatchedRowModel = class WalletDispatchedRowModel {
    orderId;
    currencyCode;
    cod;
    fees;
};
exports.WalletDispatchedRowModel = WalletDispatchedRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], WalletDispatchedRowModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletDispatchedRowModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletDispatchedRowModel.prototype, "cod", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletDispatchedRowModel.prototype, "fees", void 0);
exports.WalletDispatchedRowModel = WalletDispatchedRowModel = __decorate([
    (0, graphql_1.ObjectType)('WalletDispatchedRow')
], WalletDispatchedRowModel);
let WalletDispatchedModel = class WalletDispatchedModel {
    rows;
    totals;
};
exports.WalletDispatchedModel = WalletDispatchedModel;
__decorate([
    (0, graphql_1.Field)(() => [WalletDispatchedRowModel]),
    __metadata("design:type", Array)
], WalletDispatchedModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => [WalletDispatchedTotalModel]),
    __metadata("design:type", Array)
], WalletDispatchedModel.prototype, "totals", void 0);
exports.WalletDispatchedModel = WalletDispatchedModel = __decorate([
    (0, graphql_1.ObjectType)('WalletDispatched')
], WalletDispatchedModel);
let WalletDispatchedTotalModel = class WalletDispatchedTotalModel {
    currencyCode;
    count;
    cod;
    fees;
};
exports.WalletDispatchedTotalModel = WalletDispatchedTotalModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletDispatchedTotalModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], WalletDispatchedTotalModel.prototype, "count", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletDispatchedTotalModel.prototype, "cod", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletDispatchedTotalModel.prototype, "fees", void 0);
exports.WalletDispatchedTotalModel = WalletDispatchedTotalModel = __decorate([
    (0, graphql_1.ObjectType)('WalletDispatchedTotal')
], WalletDispatchedTotalModel);
let WalletTxnPageModel = class WalletTxnPageModel {
    rows;
    pageInfo;
};
exports.WalletTxnPageModel = WalletTxnPageModel;
__decorate([
    (0, graphql_1.Field)(() => [WalletTxnRowModel]),
    __metadata("design:type", Array)
], WalletTxnPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], WalletTxnPageModel.prototype, "pageInfo", void 0);
exports.WalletTxnPageModel = WalletTxnPageModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnPage')
], WalletTxnPageModel);
let WalletTxnFeeLineModel = class WalletTxnFeeLineModel {
    feeKey;
    label;
    amount;
};
exports.WalletTxnFeeLineModel = WalletTxnFeeLineModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnFeeLineModel.prototype, "feeKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnFeeLineModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnFeeLineModel.prototype, "amount", void 0);
exports.WalletTxnFeeLineModel = WalletTxnFeeLineModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnFeeLine')
], WalletTxnFeeLineModel);
let WalletTxnCostLineModel = class WalletTxnCostLineModel {
    productId;
    kind;
    qty;
    unitCost;
    lineCost;
};
exports.WalletTxnCostLineModel = WalletTxnCostLineModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], WalletTxnCostLineModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCostLineModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], WalletTxnCostLineModel.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCostLineModel.prototype, "unitCost", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCostLineModel.prototype, "lineCost", void 0);
exports.WalletTxnCostLineModel = WalletTxnCostLineModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnCostLine')
], WalletTxnCostLineModel);
let WalletTxnLedgerLineModel = class WalletTxnLedgerLineModel {
    account;
    reason;
    amount;
    baseAmount;
};
exports.WalletTxnLedgerLineModel = WalletTxnLedgerLineModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnLedgerLineModel.prototype, "account", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnLedgerLineModel.prototype, "reason", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnLedgerLineModel.prototype, "amount", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnLedgerLineModel.prototype, "baseAmount", void 0);
exports.WalletTxnLedgerLineModel = WalletTxnLedgerLineModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnLedgerLine')
], WalletTxnLedgerLineModel);
let WalletTxnBreakdownModel = class WalletTxnBreakdownModel {
    primaryTotal;
    primaryCostTotal;
    deliveryFee;
    callcenterFee;
    deliveryLegFee;
    rtoFee;
    primaryNet;
    liftTotal;
    liftCostTotal;
    liftProfit;
    marketerLiftNet;
    liftFeesTotal;
    liftNetAfterFees;
    companyLiftNet;
    freeGiftCost;
    feesTotal;
    payout;
    exchangeRate;
};
exports.WalletTxnBreakdownModel = WalletTxnBreakdownModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "primaryTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "primaryCostTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "deliveryFee", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "callcenterFee", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "deliveryLegFee", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "rtoFee", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "primaryNet", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "liftTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "liftCostTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "liftProfit", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "marketerLiftNet", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "liftFeesTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "liftNetAfterFees", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "companyLiftNet", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "freeGiftCost", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "feesTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "payout", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBreakdownModel.prototype, "exchangeRate", void 0);
exports.WalletTxnBreakdownModel = WalletTxnBreakdownModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnBreakdown')
], WalletTxnBreakdownModel);
let WalletTxnPaymentModel = class WalletTxnPaymentModel {
    direction;
    source;
    note;
    proofUrl;
    currencyCode;
    amountSrc;
    amountBase;
    requestedAt;
    decidedAt;
    decidedByLabel;
    paymentId;
    bankAccountId;
    bankLabel;
    canEdit;
    editableUntil;
};
exports.WalletTxnPaymentModel = WalletTxnPaymentModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnPaymentModel.prototype, "direction", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnPaymentModel.prototype, "source", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnPaymentModel.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnPaymentModel.prototype, "proofUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnPaymentModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnPaymentModel.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnPaymentModel.prototype, "amountBase", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], WalletTxnPaymentModel.prototype, "requestedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnPaymentModel.prototype, "decidedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnPaymentModel.prototype, "decidedByLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], WalletTxnPaymentModel.prototype, "paymentId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnPaymentModel.prototype, "bankAccountId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnPaymentModel.prototype, "bankLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], WalletTxnPaymentModel.prototype, "canEdit", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnPaymentModel.prototype, "editableUntil", void 0);
exports.WalletTxnPaymentModel = WalletTxnPaymentModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnPayment')
], WalletTxnPaymentModel);
let WalletTxnBalanceModel = class WalletTxnBalanceModel {
    beforeBase;
    afterBase;
    changeBase;
    beforeSrc;
    afterSrc;
    changeSrc;
    currencyCode;
};
exports.WalletTxnBalanceModel = WalletTxnBalanceModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBalanceModel.prototype, "beforeBase", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBalanceModel.prototype, "afterBase", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnBalanceModel.prototype, "changeBase", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnBalanceModel.prototype, "beforeSrc", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnBalanceModel.prototype, "afterSrc", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnBalanceModel.prototype, "changeSrc", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnBalanceModel.prototype, "currencyCode", void 0);
exports.WalletTxnBalanceModel = WalletTxnBalanceModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnBalance')
], WalletTxnBalanceModel);
let WalletTxnDetailModel = class WalletTxnDetailModel {
    row;
    orderStatus;
    orderType;
    countryId;
    fees;
    costLines;
    ledger;
    breakdown;
    payment;
    balance;
    revision;
    replacesTxnId;
    replacedByTxnId;
    correctionDraft;
};
exports.WalletTxnDetailModel = WalletTxnDetailModel;
__decorate([
    (0, graphql_1.Field)(() => WalletTxnRowModel),
    __metadata("design:type", WalletTxnRowModel)
], WalletTxnDetailModel.prototype, "row", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnDetailModel.prototype, "orderStatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnDetailModel.prototype, "orderType", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnDetailModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [WalletTxnFeeLineModel]),
    __metadata("design:type", Array)
], WalletTxnDetailModel.prototype, "fees", void 0);
__decorate([
    (0, graphql_1.Field)(() => [WalletTxnCostLineModel]),
    __metadata("design:type", Array)
], WalletTxnDetailModel.prototype, "costLines", void 0);
__decorate([
    (0, graphql_1.Field)(() => [WalletTxnLedgerLineModel]),
    __metadata("design:type", Array)
], WalletTxnDetailModel.prototype, "ledger", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletTxnBreakdownModel, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnDetailModel.prototype, "breakdown", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletTxnPaymentModel, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnDetailModel.prototype, "payment", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletTxnBalanceModel),
    __metadata("design:type", WalletTxnBalanceModel)
], WalletTxnDetailModel.prototype, "balance", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], WalletTxnDetailModel.prototype, "revision", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnDetailModel.prototype, "replacesTxnId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnDetailModel.prototype, "replacedByTxnId", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletTxnCorrectionDraftModel, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnDetailModel.prototype, "correctionDraft", void 0);
exports.WalletTxnDetailModel = WalletTxnDetailModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnDetail')
], WalletTxnDetailModel);
let WalletTxnCorrectionCostLineModel = class WalletTxnCorrectionCostLineModel {
    productId;
    kind;
    qty;
    unitCost;
};
exports.WalletTxnCorrectionCostLineModel = WalletTxnCorrectionCostLineModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], WalletTxnCorrectionCostLineModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionCostLineModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], WalletTxnCorrectionCostLineModel.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionCostLineModel.prototype, "unitCost", void 0);
exports.WalletTxnCorrectionCostLineModel = WalletTxnCorrectionCostLineModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnCorrectionCostLine')
], WalletTxnCorrectionCostLineModel);
let WalletTxnCorrectionFeeModel = class WalletTxnCorrectionFeeModel {
    feeKey;
    label;
    amount;
};
exports.WalletTxnCorrectionFeeModel = WalletTxnCorrectionFeeModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionFeeModel.prototype, "feeKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionFeeModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionFeeModel.prototype, "amount", void 0);
exports.WalletTxnCorrectionFeeModel = WalletTxnCorrectionFeeModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnCorrectionFee')
], WalletTxnCorrectionFeeModel);
let WalletTxnCorrectionDraftModel = class WalletTxnCorrectionDraftModel {
    mode;
    amountSrc;
    primaryTotal;
    primaryCostTotal;
    deliveryLegFee;
    callcenterFee;
    rtoFee;
    primaryOther;
    liftTotal;
    liftCostTotal;
    freeGiftCost;
    liftOther;
    costLines;
    fees;
};
exports.WalletTxnCorrectionDraftModel = WalletTxnCorrectionDraftModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionDraftModel.prototype, "mode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "primaryTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "primaryCostTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "deliveryLegFee", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "callcenterFee", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "rtoFee", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "primaryOther", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "liftTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "liftCostTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "freeGiftCost", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionDraftModel.prototype, "liftOther", void 0);
__decorate([
    (0, graphql_1.Field)(() => [WalletTxnCorrectionCostLineModel]),
    __metadata("design:type", Array)
], WalletTxnCorrectionDraftModel.prototype, "costLines", void 0);
__decorate([
    (0, graphql_1.Field)(() => [WalletTxnCorrectionFeeModel]),
    __metadata("design:type", Array)
], WalletTxnCorrectionDraftModel.prototype, "fees", void 0);
exports.WalletTxnCorrectionDraftModel = WalletTxnCorrectionDraftModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnCorrectionDraft')
], WalletTxnCorrectionDraftModel);
let WalletTxnCorrectionPreviewModel = class WalletTxnCorrectionPreviewModel {
    breakdown;
    costLines;
    fees;
    currencyCode;
    grossSrc;
    grossBase;
    deltaSrc;
    deltaBase;
    affects;
    balanceBeforeBase;
    balanceAfterBase;
};
exports.WalletTxnCorrectionPreviewModel = WalletTxnCorrectionPreviewModel;
__decorate([
    (0, graphql_1.Field)(() => WalletTxnBreakdownModel, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionPreviewModel.prototype, "breakdown", void 0);
__decorate([
    (0, graphql_1.Field)(() => [WalletTxnCostLineModel]),
    __metadata("design:type", Array)
], WalletTxnCorrectionPreviewModel.prototype, "costLines", void 0);
__decorate([
    (0, graphql_1.Field)(() => [WalletTxnFeeLineModel]),
    __metadata("design:type", Array)
], WalletTxnCorrectionPreviewModel.prototype, "fees", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionPreviewModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionPreviewModel.prototype, "grossSrc", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionPreviewModel.prototype, "grossBase", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], WalletTxnCorrectionPreviewModel.prototype, "deltaSrc", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionPreviewModel.prototype, "deltaBase", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionPreviewModel.prototype, "affects", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionPreviewModel.prototype, "balanceBeforeBase", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletTxnCorrectionPreviewModel.prototype, "balanceAfterBase", void 0);
exports.WalletTxnCorrectionPreviewModel = WalletTxnCorrectionPreviewModel = __decorate([
    (0, graphql_1.ObjectType)('WalletTxnCorrectionPreview')
], WalletTxnCorrectionPreviewModel);
const MONEY = /^-?\d{1,10}(\.\d{1,2})?$/;
let WalletCorrectionFeeInput = class WalletCorrectionFeeInput {
    feeKey;
    label;
    amount;
};
exports.WalletCorrectionFeeInput = WalletCorrectionFeeInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], WalletCorrectionFeeInput.prototype, "feeKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], WalletCorrectionFeeInput.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletCorrectionFeeInput.prototype, "amount", void 0);
exports.WalletCorrectionFeeInput = WalletCorrectionFeeInput = __decorate([
    (0, graphql_1.InputType)()
], WalletCorrectionFeeInput);
let WalletCorrectionCostLineInput = class WalletCorrectionCostLineInput {
    productId;
    kind;
    qty;
    unitCost;
};
exports.WalletCorrectionCostLineInput = WalletCorrectionCostLineInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], WalletCorrectionCostLineInput.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], WalletCorrectionCostLineInput.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(100000),
    __metadata("design:type", Number)
], WalletCorrectionCostLineInput.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletCorrectionCostLineInput.prototype, "unitCost", void 0);
exports.WalletCorrectionCostLineInput = WalletCorrectionCostLineInput = __decorate([
    (0, graphql_1.InputType)()
], WalletCorrectionCostLineInput);
let WalletTxnCorrectionInput = class WalletTxnCorrectionInput {
    txnId;
    note;
    primaryTotal;
    primaryCostTotal;
    deliveryLegFee;
    callcenterFee;
    rtoFee;
    primaryOther;
    liftTotal;
    liftCostTotal;
    freeGiftCost;
    liftOther;
    amountSrc;
    costLines;
    fees;
};
exports.WalletTxnCorrectionInput = WalletTxnCorrectionInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "txnId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "primaryTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "primaryCostTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "deliveryLegFee", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "callcenterFee", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "rtoFee", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "primaryOther", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "liftTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "liftCostTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "freeGiftCost", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "liftOther", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(MONEY),
    __metadata("design:type", String)
], WalletTxnCorrectionInput.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(() => [WalletCorrectionCostLineInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => WalletCorrectionCostLineInput),
    __metadata("design:type", Array)
], WalletTxnCorrectionInput.prototype, "costLines", void 0);
__decorate([
    (0, graphql_1.Field)(() => [WalletCorrectionFeeInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(40),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => WalletCorrectionFeeInput),
    __metadata("design:type", Array)
], WalletTxnCorrectionInput.prototype, "fees", void 0);
exports.WalletTxnCorrectionInput = WalletTxnCorrectionInput = __decorate([
    (0, graphql_1.InputType)()
], WalletTxnCorrectionInput);
let SetWalletTxnStatusInput = class SetWalletTxnStatusInput {
    txnId;
    status;
    note;
};
exports.SetWalletTxnStatusInput = SetWalletTxnStatusInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SetWalletTxnStatusInput.prototype, "txnId", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletTxnStatusGql),
    (0, class_validator_1.IsEnum)(WalletTxnStatusGql),
    __metadata("design:type", String)
], SetWalletTxnStatusInput.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], SetWalletTxnStatusInput.prototype, "note", void 0);
exports.SetWalletTxnStatusInput = SetWalletTxnStatusInput = __decorate([
    (0, graphql_1.InputType)()
], SetWalletTxnStatusInput);
let WalletTxnListArgs = class WalletTxnListArgs extends admin_args_1.AdminListArgs {
    userId;
    status;
    kind;
    docType;
    category;
    orderRef;
    orderIds;
    countryIds;
    currencyCode;
    minAmount;
    maxAmount;
};
exports.WalletTxnListArgs = WalletTxnListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], WalletTxnListArgs.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletTxnStatusGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(WalletTxnStatusGql),
    __metadata("design:type", String)
], WalletTxnListArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletTxnKindGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(WalletTxnKindGql),
    __metadata("design:type", String)
], WalletTxnListArgs.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletDocTypeGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(WalletDocTypeGql),
    __metadata("design:type", String)
], WalletTxnListArgs.prototype, "docType", void 0);
__decorate([
    (0, graphql_1.Field)(() => WalletCategoryGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(WalletCategoryGql),
    __metadata("design:type", String)
], WalletTxnListArgs.prototype, "category", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], WalletTxnListArgs.prototype, "orderRef", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.MaxLength)(40, { each: true }),
    __metadata("design:type", Array)
], WalletTxnListArgs.prototype, "orderIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    __metadata("design:type", Array)
], WalletTxnListArgs.prototype, "countryIds", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(3),
    __metadata("design:type", String)
], WalletTxnListArgs.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], WalletTxnListArgs.prototype, "minAmount", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], WalletTxnListArgs.prototype, "maxAmount", void 0);
exports.WalletTxnListArgs = WalletTxnListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], WalletTxnListArgs);
let WalletCountryModel = class WalletCountryModel {
    id;
    code;
    nameEn;
    nameAr;
};
exports.WalletCountryModel = WalletCountryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], WalletCountryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletCountryModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletCountryModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], WalletCountryModel.prototype, "nameAr", void 0);
exports.WalletCountryModel = WalletCountryModel = __decorate([
    (0, graphql_1.ObjectType)('WalletCountry')
], WalletCountryModel);
//# sourceMappingURL=wallet.models.js.map