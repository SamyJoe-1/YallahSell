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
exports.ReportPayloadModel = exports.ReportProductModel = exports.ReportMarketPerfModel = exports.ReportMarketRevenueModel = exports.ReportTrendBucketModel = exports.ReportSummaryModel = exports.ReportFilterInput = exports.ReportExportFormat = exports.ReportGrainGql = exports.ReportDateField = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const orders_models_1 = require("../orders/orders.models");
var ReportDateField;
(function (ReportDateField) {
    ReportDateField["CREATION"] = "CREATION";
    ReportDateField["MODIFICATION"] = "MODIFICATION";
    ReportDateField["ASSIGNED"] = "ASSIGNED";
    ReportDateField["DELIVERED"] = "DELIVERED";
    ReportDateField["CANCELLED"] = "CANCELLED";
    ReportDateField["RETURNED"] = "RETURNED";
})(ReportDateField || (exports.ReportDateField = ReportDateField = {}));
(0, graphql_1.registerEnumType)(ReportDateField, {
    name: 'ReportDateField',
    description: 'Which order timestamp the window filters on: creation / last modification / operator-assigned / delivered / cancelled / returned.',
});
var ReportGrainGql;
(function (ReportGrainGql) {
    ReportGrainGql["day"] = "day";
    ReportGrainGql["week"] = "week";
    ReportGrainGql["month"] = "month";
    ReportGrainGql["year"] = "year";
})(ReportGrainGql || (exports.ReportGrainGql = ReportGrainGql = {}));
(0, graphql_1.registerEnumType)(ReportGrainGql, { name: 'ReportGrain' });
var ReportExportFormat;
(function (ReportExportFormat) {
    ReportExportFormat["XLSX"] = "XLSX";
    ReportExportFormat["PDF"] = "PDF";
})(ReportExportFormat || (exports.ReportExportFormat = ReportExportFormat = {}));
(0, graphql_1.registerEnumType)(ReportExportFormat, { name: 'ReportExportFormat' });
let ReportFilterInput = class ReportFilterInput {
    agencyScope;
    from;
    to;
    dateField = ReportDateField.CREATION;
    countryIds;
    merchantId;
    agencyId;
    productId;
    agentId;
    type;
    types;
    orderIds;
    grain;
};
exports.ReportFilterInput = ReportFilterInput;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], ReportFilterInput.prototype, "agencyScope", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, { message: 'from must be a date' }),
    __metadata("design:type", String)
], ReportFilterInput.prototype, "from", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, { message: 'to must be a date' }),
    __metadata("design:type", String)
], ReportFilterInput.prototype, "to", void 0);
__decorate([
    (0, graphql_1.Field)(() => ReportDateField, { defaultValue: ReportDateField.CREATION }),
    (0, class_validator_1.IsIn)(Object.values(ReportDateField)),
    __metadata("design:type", String)
], ReportFilterInput.prototype, "dateField", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], ReportFilterInput.prototype, "countryIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReportFilterInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], ReportFilterInput.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReportFilterInput.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ReportFilterInput.prototype, "agentId", void 0);
__decorate([
    (0, graphql_1.Field)(() => orders_models_1.OrderTypeGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(Object.values(orders_models_1.OrderTypeGql)),
    __metadata("design:type", String)
], ReportFilterInput.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => [orders_models_1.OrderTypeGql], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(4),
    (0, class_validator_1.IsIn)(Object.values(orders_models_1.OrderTypeGql), { each: true }),
    __metadata("design:type", Array)
], ReportFilterInput.prototype, "types", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(2000),
    (0, class_validator_1.Matches)(/^\d{1,18}$/, { each: true, message: 'order ids must be numeric' }),
    __metadata("design:type", Array)
], ReportFilterInput.prototype, "orderIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => ReportGrainGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(Object.values(ReportGrainGql)),
    __metadata("design:type", String)
], ReportFilterInput.prototype, "grain", void 0);
exports.ReportFilterInput = ReportFilterInput = __decorate([
    (0, graphql_1.InputType)()
], ReportFilterInput);
let ReportSummaryModel = class ReportSummaryModel {
    revenue;
    revenuePrev;
    revenueLift;
    orders;
    ordersPrev;
    delivered;
    deliveredPrev;
    marginProfit;
    marginProfitPrev;
};
exports.ReportSummaryModel = ReportSummaryModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportSummaryModel.prototype, "revenue", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportSummaryModel.prototype, "revenuePrev", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportSummaryModel.prototype, "revenueLift", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportSummaryModel.prototype, "orders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportSummaryModel.prototype, "ordersPrev", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportSummaryModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportSummaryModel.prototype, "deliveredPrev", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportSummaryModel.prototype, "marginProfit", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportSummaryModel.prototype, "marginProfitPrev", void 0);
exports.ReportSummaryModel = ReportSummaryModel = __decorate([
    (0, graphql_1.ObjectType)()
], ReportSummaryModel);
let ReportTrendBucketModel = class ReportTrendBucketModel {
    key;
    label;
    orders;
    confirmed;
    delivered;
    revenue;
    marginProfit;
    mixProcessing;
    mixDelayed;
    mixCancelled;
    mixInTransit;
    mixDelivered;
    mixReturned;
    upsellOrders;
    crossSellOrders;
};
exports.ReportTrendBucketModel = ReportTrendBucketModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportTrendBucketModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportTrendBucketModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "orders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportTrendBucketModel.prototype, "revenue", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportTrendBucketModel.prototype, "marginProfit", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "mixProcessing", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "mixDelayed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "mixCancelled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "mixInTransit", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "mixDelivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "mixReturned", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "upsellOrders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportTrendBucketModel.prototype, "crossSellOrders", void 0);
exports.ReportTrendBucketModel = ReportTrendBucketModel = __decorate([
    (0, graphql_1.ObjectType)()
], ReportTrendBucketModel);
let ReportMarketRevenueModel = class ReportMarketRevenueModel {
    countryId;
    name;
    code;
    currency;
    currencySymbol;
    revenueLocal;
    revenueBase;
};
exports.ReportMarketRevenueModel = ReportMarketRevenueModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportMarketRevenueModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketRevenueModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketRevenueModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketRevenueModel.prototype, "currency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketRevenueModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketRevenueModel.prototype, "revenueLocal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketRevenueModel.prototype, "revenueBase", void 0);
exports.ReportMarketRevenueModel = ReportMarketRevenueModel = __decorate([
    (0, graphql_1.ObjectType)()
], ReportMarketRevenueModel);
let ReportMarketPerfModel = class ReportMarketPerfModel {
    countryId;
    name;
    code;
    currency;
    currencySymbol;
    orders;
    delivered;
    deliveryRate;
    rtoRate;
    revenue;
    revenueLift;
    marginProfit;
};
exports.ReportMarketPerfModel = ReportMarketPerfModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportMarketPerfModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketPerfModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketPerfModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketPerfModel.prototype, "currency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketPerfModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportMarketPerfModel.prototype, "orders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportMarketPerfModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], ReportMarketPerfModel.prototype, "deliveryRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], ReportMarketPerfModel.prototype, "rtoRate", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketPerfModel.prototype, "revenue", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketPerfModel.prototype, "revenueLift", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportMarketPerfModel.prototype, "marginProfit", void 0);
exports.ReportMarketPerfModel = ReportMarketPerfModel = __decorate([
    (0, graphql_1.ObjectType)()
], ReportMarketPerfModel);
let ReportProductModel = class ReportProductModel {
    productId;
    name;
    thumbnail;
    category;
    slug;
    storefront;
    orders;
    delivered;
    deliveryRate;
    revenue;
    revenueLift;
    marginProfit;
};
exports.ReportProductModel = ReportProductModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ReportProductModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportProductModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ReportProductModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ReportProductModel.prototype, "category", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ReportProductModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ReportProductModel.prototype, "storefront", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportProductModel.prototype, "orders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ReportProductModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], ReportProductModel.prototype, "deliveryRate", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportProductModel.prototype, "revenue", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportProductModel.prototype, "revenueLift", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportProductModel.prototype, "marginProfit", void 0);
exports.ReportProductModel = ReportProductModel = __decorate([
    (0, graphql_1.ObjectType)()
], ReportProductModel);
let ReportPayloadModel = class ReportPayloadModel {
    displayCurrency;
    displayCurrencySymbol;
    converted;
    grain;
    summary;
    trend;
    revenueByMarket;
    marketPerformance;
    topProducts;
};
exports.ReportPayloadModel = ReportPayloadModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportPayloadModel.prototype, "displayCurrency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ReportPayloadModel.prototype, "displayCurrencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ReportPayloadModel.prototype, "converted", void 0);
__decorate([
    (0, graphql_1.Field)(() => ReportGrainGql),
    __metadata("design:type", String)
], ReportPayloadModel.prototype, "grain", void 0);
__decorate([
    (0, graphql_1.Field)(() => ReportSummaryModel),
    __metadata("design:type", ReportSummaryModel)
], ReportPayloadModel.prototype, "summary", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ReportTrendBucketModel]),
    __metadata("design:type", Array)
], ReportPayloadModel.prototype, "trend", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ReportMarketRevenueModel]),
    __metadata("design:type", Array)
], ReportPayloadModel.prototype, "revenueByMarket", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ReportMarketPerfModel]),
    __metadata("design:type", Array)
], ReportPayloadModel.prototype, "marketPerformance", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ReportProductModel]),
    __metadata("design:type", Array)
], ReportPayloadModel.prototype, "topProducts", void 0);
exports.ReportPayloadModel = ReportPayloadModel = __decorate([
    (0, graphql_1.ObjectType)()
], ReportPayloadModel);
//# sourceMappingURL=reports.models.js.map