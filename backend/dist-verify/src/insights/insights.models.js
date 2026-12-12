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
exports.InsightsPayloadModel = exports.InsightsCallCellModel = exports.InsightsMerchantModel = exports.InsightsAgentModel = exports.InsightsStatusGroupModel = exports.InsightsStatusChildModel = exports.InsightsTrendBucketModel = exports.InsightsSummaryModel = void 0;
const graphql_1 = require("@nestjs/graphql");
let InsightsSummaryModel = class InsightsSummaryModel {
    marketplaceProducts;
    productsTotal;
    myProductsCount;
    handled;
    handledPrev;
    deliveryDenom;
    delivered;
    deliveryRate;
    deliveryRatePrev;
    returned;
    returnRate;
    returnRatePrev;
    calls;
    callsPrev;
    callsPhone;
    callsWhatsapp;
    callsEmail;
    confirmDenom;
    confirmationRate;
    answerRate;
    answered;
    noAnswer;
    sent;
    pending;
};
exports.InsightsSummaryModel = InsightsSummaryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "marketplaceProducts", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "productsTotal", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], InsightsSummaryModel.prototype, "myProductsCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "handled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "handledPrev", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "deliveryDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "deliveryRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "deliveryRatePrev", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "returned", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "returnRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "returnRatePrev", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "calls", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "callsPrev", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "callsPhone", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "callsWhatsapp", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "callsEmail", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "confirmDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "confirmationRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "answerRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "answered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "noAnswer", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "sent", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsSummaryModel.prototype, "pending", void 0);
exports.InsightsSummaryModel = InsightsSummaryModel = __decorate([
    (0, graphql_1.ObjectType)()
], InsightsSummaryModel);
let InsightsTrendBucketModel = class InsightsTrendBucketModel {
    key;
    label;
    orders;
    handled;
    confirmed;
    confirmDenom;
    delivered;
    returned;
    deliveryDenom;
    inTransit;
    calls;
};
exports.InsightsTrendBucketModel = InsightsTrendBucketModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsTrendBucketModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsTrendBucketModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsTrendBucketModel.prototype, "orders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsTrendBucketModel.prototype, "handled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsTrendBucketModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsTrendBucketModel.prototype, "confirmDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsTrendBucketModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsTrendBucketModel.prototype, "returned", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsTrendBucketModel.prototype, "deliveryDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsTrendBucketModel.prototype, "inTransit", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsTrendBucketModel.prototype, "calls", void 0);
exports.InsightsTrendBucketModel = InsightsTrendBucketModel = __decorate([
    (0, graphql_1.ObjectType)()
], InsightsTrendBucketModel);
let InsightsStatusChildModel = class InsightsStatusChildModel {
    key;
    label;
    statuses;
    count;
    share;
};
exports.InsightsStatusChildModel = InsightsStatusChildModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsStatusChildModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsStatusChildModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], InsightsStatusChildModel.prototype, "statuses", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsStatusChildModel.prototype, "count", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsStatusChildModel.prototype, "share", void 0);
exports.InsightsStatusChildModel = InsightsStatusChildModel = __decorate([
    (0, graphql_1.ObjectType)()
], InsightsStatusChildModel);
let InsightsStatusGroupModel = class InsightsStatusGroupModel {
    key;
    label;
    statuses;
    count;
    share;
    children;
};
exports.InsightsStatusGroupModel = InsightsStatusGroupModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsStatusGroupModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsStatusGroupModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], InsightsStatusGroupModel.prototype, "statuses", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsStatusGroupModel.prototype, "count", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsStatusGroupModel.prototype, "share", void 0);
__decorate([
    (0, graphql_1.Field)(() => [InsightsStatusChildModel]),
    __metadata("design:type", Array)
], InsightsStatusGroupModel.prototype, "children", void 0);
exports.InsightsStatusGroupModel = InsightsStatusGroupModel = __decorate([
    (0, graphql_1.ObjectType)()
], InsightsStatusGroupModel);
let InsightsAgentModel = class InsightsAgentModel {
    agentId;
    name;
    username;
    avatar;
    answered;
    noAnswer;
    calls;
    answerRate;
    orders;
    handled;
    confirmed;
    confirmDenom;
    confirmRate;
    delivered;
    deliveryDenom;
    deliveryRate;
    hold;
    delayed;
    liftOrders;
    upPcs;
    crossPcs;
    expectedRevenue;
    expectedLift;
    sales;
    salesLift;
};
exports.InsightsAgentModel = InsightsAgentModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], InsightsAgentModel.prototype, "agentId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsAgentModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsAgentModel.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], InsightsAgentModel.prototype, "avatar", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "answered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "noAnswer", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "calls", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "answerRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "orders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "handled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "confirmDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "confirmRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "deliveryDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "deliveryRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "hold", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "delayed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "liftOrders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "upPcs", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsAgentModel.prototype, "crossPcs", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsAgentModel.prototype, "expectedRevenue", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsAgentModel.prototype, "expectedLift", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsAgentModel.prototype, "sales", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsAgentModel.prototype, "salesLift", void 0);
exports.InsightsAgentModel = InsightsAgentModel = __decorate([
    (0, graphql_1.ObjectType)()
], InsightsAgentModel);
let InsightsMerchantModel = class InsightsMerchantModel {
    merchantId;
    name;
    leads;
    hold;
    delayed;
    liftOrders;
    upPcs;
    crossPcs;
    confirmed;
    confirmDenom;
    confirmRate;
    cancelled;
    cancelRate;
    delivered;
    deliveryDenom;
    deliveryRate;
    returned;
    returnRate;
    expectedRevenue;
    expectedLift;
    sales;
    salesLift;
};
exports.InsightsMerchantModel = InsightsMerchantModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], InsightsMerchantModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsMerchantModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "leads", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "hold", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "delayed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "liftOrders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "upPcs", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "crossPcs", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "confirmDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "confirmRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "cancelled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "cancelRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "deliveryDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "deliveryRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "returned", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], InsightsMerchantModel.prototype, "returnRate", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsMerchantModel.prototype, "expectedRevenue", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsMerchantModel.prototype, "expectedLift", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsMerchantModel.prototype, "sales", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsMerchantModel.prototype, "salesLift", void 0);
exports.InsightsMerchantModel = InsightsMerchantModel = __decorate([
    (0, graphql_1.ObjectType)()
], InsightsMerchantModel);
let InsightsCallCellModel = class InsightsCallCellModel {
    weekday;
    hour;
    calls;
    answered;
    noAnswer;
    sent;
};
exports.InsightsCallCellModel = InsightsCallCellModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsCallCellModel.prototype, "weekday", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsCallCellModel.prototype, "hour", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsCallCellModel.prototype, "calls", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsCallCellModel.prototype, "answered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsCallCellModel.prototype, "noAnswer", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], InsightsCallCellModel.prototype, "sent", void 0);
exports.InsightsCallCellModel = InsightsCallCellModel = __decorate([
    (0, graphql_1.ObjectType)()
], InsightsCallCellModel);
let InsightsPayloadModel = class InsightsPayloadModel {
    displayCurrency;
    displayCurrencySymbol;
    converted;
    grain;
    summary;
    trend;
    statusGroups;
    agents;
    merchants;
    callLoad;
};
exports.InsightsPayloadModel = InsightsPayloadModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsPayloadModel.prototype, "displayCurrency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsPayloadModel.prototype, "displayCurrencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], InsightsPayloadModel.prototype, "converted", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InsightsPayloadModel.prototype, "grain", void 0);
__decorate([
    (0, graphql_1.Field)(() => InsightsSummaryModel),
    __metadata("design:type", InsightsSummaryModel)
], InsightsPayloadModel.prototype, "summary", void 0);
__decorate([
    (0, graphql_1.Field)(() => [InsightsTrendBucketModel]),
    __metadata("design:type", Array)
], InsightsPayloadModel.prototype, "trend", void 0);
__decorate([
    (0, graphql_1.Field)(() => [InsightsStatusGroupModel]),
    __metadata("design:type", Array)
], InsightsPayloadModel.prototype, "statusGroups", void 0);
__decorate([
    (0, graphql_1.Field)(() => [InsightsAgentModel]),
    __metadata("design:type", Array)
], InsightsPayloadModel.prototype, "agents", void 0);
__decorate([
    (0, graphql_1.Field)(() => [InsightsMerchantModel]),
    __metadata("design:type", Array)
], InsightsPayloadModel.prototype, "merchants", void 0);
__decorate([
    (0, graphql_1.Field)(() => [InsightsCallCellModel]),
    __metadata("design:type", Array)
], InsightsPayloadModel.prototype, "callLoad", void 0);
exports.InsightsPayloadModel = InsightsPayloadModel = __decorate([
    (0, graphql_1.ObjectType)()
], InsightsPayloadModel);
//# sourceMappingURL=insights.models.js.map