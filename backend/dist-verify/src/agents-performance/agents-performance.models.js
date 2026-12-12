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
exports.AgentPerfPayloadModel = exports.AgentPerfDetailModel = exports.AgentPerfDateModel = exports.AgentPerfAgentModel = exports.AgentPerfRowModel = exports.AgentPerfTrendBucketModel = exports.AgentPerfSummaryModel = void 0;
const graphql_1 = require("@nestjs/graphql");
let AgentPerfSummaryModel = class AgentPerfSummaryModel {
    activeAgents;
    activeAgentsPrev;
    handled;
    confirmed;
    confirmDenom;
    confirmRate;
    confirmRatePrev;
    deliveryDenom;
    delivered;
    deliveryRate;
    deliveryRatePrev;
    answered;
    noAnswer;
    answerRate;
    answerRatePrev;
    revenue;
    revenuePrev;
    revenueLift;
};
exports.AgentPerfSummaryModel = AgentPerfSummaryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "activeAgents", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "activeAgentsPrev", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "handled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "confirmDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "confirmRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "confirmRatePrev", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "deliveryDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "deliveryRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "deliveryRatePrev", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "answered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "noAnswer", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "answerRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], AgentPerfSummaryModel.prototype, "answerRatePrev", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfSummaryModel.prototype, "revenue", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfSummaryModel.prototype, "revenuePrev", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfSummaryModel.prototype, "revenueLift", void 0);
exports.AgentPerfSummaryModel = AgentPerfSummaryModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgentPerfSummaryModel);
let AgentPerfTrendBucketModel = class AgentPerfTrendBucketModel {
    key;
    label;
    activeAgents;
    handled;
    confirmed;
    confirmDenom;
    delivered;
    deliveryDenom;
    answered;
    noAnswer;
    revenue;
};
exports.AgentPerfTrendBucketModel = AgentPerfTrendBucketModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfTrendBucketModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfTrendBucketModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfTrendBucketModel.prototype, "activeAgents", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfTrendBucketModel.prototype, "handled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfTrendBucketModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfTrendBucketModel.prototype, "confirmDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfTrendBucketModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfTrendBucketModel.prototype, "deliveryDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfTrendBucketModel.prototype, "answered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfTrendBucketModel.prototype, "noAnswer", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfTrendBucketModel.prototype, "revenue", void 0);
exports.AgentPerfTrendBucketModel = AgentPerfTrendBucketModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgentPerfTrendBucketModel);
let AgentPerfRowModel = class AgentPerfRowModel {
    orders;
    handled;
    confirmed;
    confirmDenom;
    confirmRate;
    delivered;
    deliveryDenom;
    deliveryRate;
    answered;
    noAnswer;
    answerRate;
    hold;
    delayed;
    cancelled;
    returned;
    expectedRevenue;
    expectedLift;
    sales;
    salesLift;
};
exports.AgentPerfRowModel = AgentPerfRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "orders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "handled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "confirmDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "confirmRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "deliveryDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "deliveryRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "answered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "noAnswer", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "answerRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "hold", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "delayed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "cancelled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfRowModel.prototype, "returned", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfRowModel.prototype, "expectedRevenue", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfRowModel.prototype, "expectedLift", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfRowModel.prototype, "sales", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfRowModel.prototype, "salesLift", void 0);
exports.AgentPerfRowModel = AgentPerfRowModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgentPerfRowModel);
let AgentPerfAgentModel = class AgentPerfAgentModel extends AgentPerfRowModel {
    agentId;
    name;
    username;
    avatar;
    daysActive;
};
exports.AgentPerfAgentModel = AgentPerfAgentModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AgentPerfAgentModel.prototype, "agentId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfAgentModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfAgentModel.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AgentPerfAgentModel.prototype, "avatar", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfAgentModel.prototype, "daysActive", void 0);
exports.AgentPerfAgentModel = AgentPerfAgentModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgentPerfAgentModel);
let AgentPerfDateModel = class AgentPerfDateModel extends AgentPerfRowModel {
    date;
    activeAgents;
};
exports.AgentPerfDateModel = AgentPerfDateModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfDateModel.prototype, "date", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgentPerfDateModel.prototype, "activeAgents", void 0);
exports.AgentPerfDateModel = AgentPerfDateModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgentPerfDateModel);
let AgentPerfDetailModel = class AgentPerfDetailModel extends AgentPerfRowModel {
    date;
    agentId;
    name;
    username;
    avatar;
};
exports.AgentPerfDetailModel = AgentPerfDetailModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfDetailModel.prototype, "date", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AgentPerfDetailModel.prototype, "agentId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfDetailModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfDetailModel.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AgentPerfDetailModel.prototype, "avatar", void 0);
exports.AgentPerfDetailModel = AgentPerfDetailModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgentPerfDetailModel);
let AgentPerfPayloadModel = class AgentPerfPayloadModel {
    displayCurrency;
    displayCurrencySymbol;
    converted;
    grain;
    summary;
    trend;
    byAgent;
    byDate;
    detail;
};
exports.AgentPerfPayloadModel = AgentPerfPayloadModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfPayloadModel.prototype, "displayCurrency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfPayloadModel.prototype, "displayCurrencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AgentPerfPayloadModel.prototype, "converted", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgentPerfPayloadModel.prototype, "grain", void 0);
__decorate([
    (0, graphql_1.Field)(() => AgentPerfSummaryModel),
    __metadata("design:type", AgentPerfSummaryModel)
], AgentPerfPayloadModel.prototype, "summary", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AgentPerfTrendBucketModel]),
    __metadata("design:type", Array)
], AgentPerfPayloadModel.prototype, "trend", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AgentPerfAgentModel]),
    __metadata("design:type", Array)
], AgentPerfPayloadModel.prototype, "byAgent", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AgentPerfDateModel]),
    __metadata("design:type", Array)
], AgentPerfPayloadModel.prototype, "byDate", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AgentPerfDetailModel]),
    __metadata("design:type", Array)
], AgentPerfPayloadModel.prototype, "detail", void 0);
exports.AgentPerfPayloadModel = AgentPerfPayloadModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgentPerfPayloadModel);
//# sourceMappingURL=agents-performance.models.js.map