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
exports.OpOrdersPageModel = exports.OpOrderRowModel = exports.OpOrdersPageInput = exports.OpSortDir = exports.OpOrdersSort = exports.OpOrdersScope = exports.OperationPerformancePayloadModel = exports.OpLogisticCardModel = exports.OpCallCenterCardModel = exports.OpOrdersCardModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
let OpOrdersCardModel = class OpOrdersCardModel {
    total;
    pending;
    cancelled;
    active;
    completed;
};
exports.OpOrdersCardModel = OpOrdersCardModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpOrdersCardModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpOrdersCardModel.prototype, "pending", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpOrdersCardModel.prototype, "cancelled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpOrdersCardModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpOrdersCardModel.prototype, "completed", void 0);
exports.OpOrdersCardModel = OpOrdersCardModel = __decorate([
    (0, graphql_1.ObjectType)()
], OpOrdersCardModel);
let OpCallCenterCardModel = class OpCallCenterCardModel {
    processingAvg;
    processingCount;
    handlingAvg;
    handlingCount;
    confirmationAvg;
    confirmedCount;
    cancellationAvg;
    cancelledCount;
    confirmDenom;
    confirmationRate;
    cancellationRate;
};
exports.OpCallCenterCardModel = OpCallCenterCardModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Object)
], OpCallCenterCardModel.prototype, "processingAvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpCallCenterCardModel.prototype, "processingCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Object)
], OpCallCenterCardModel.prototype, "handlingAvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpCallCenterCardModel.prototype, "handlingCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Object)
], OpCallCenterCardModel.prototype, "confirmationAvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpCallCenterCardModel.prototype, "confirmedCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Object)
], OpCallCenterCardModel.prototype, "cancellationAvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpCallCenterCardModel.prototype, "cancelledCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpCallCenterCardModel.prototype, "confirmDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], OpCallCenterCardModel.prototype, "confirmationRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], OpCallCenterCardModel.prototype, "cancellationRate", void 0);
exports.OpCallCenterCardModel = OpCallCenterCardModel = __decorate([
    (0, graphql_1.ObjectType)()
], OpCallCenterCardModel);
let OpLogisticCardModel = class OpLogisticCardModel {
    processingAvg;
    processingCount;
    handlingAvg;
    handlingCount;
    deliveryAvg;
    deliveredCount;
    returnAvg;
    returnedCount;
    paymentAvg;
    paidCount;
    shipDenom;
    deliveryRate;
    returnRate;
};
exports.OpLogisticCardModel = OpLogisticCardModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Object)
], OpLogisticCardModel.prototype, "processingAvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpLogisticCardModel.prototype, "processingCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Object)
], OpLogisticCardModel.prototype, "handlingAvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpLogisticCardModel.prototype, "handlingCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Object)
], OpLogisticCardModel.prototype, "deliveryAvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpLogisticCardModel.prototype, "deliveredCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Object)
], OpLogisticCardModel.prototype, "returnAvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpLogisticCardModel.prototype, "returnedCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float, { nullable: true }),
    __metadata("design:type", Object)
], OpLogisticCardModel.prototype, "paymentAvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpLogisticCardModel.prototype, "paidCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpLogisticCardModel.prototype, "shipDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], OpLogisticCardModel.prototype, "deliveryRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], OpLogisticCardModel.prototype, "returnRate", void 0);
exports.OpLogisticCardModel = OpLogisticCardModel = __decorate([
    (0, graphql_1.ObjectType)()
], OpLogisticCardModel);
let OperationPerformancePayloadModel = class OperationPerformancePayloadModel {
    orders;
    callCenter;
    logistic;
};
exports.OperationPerformancePayloadModel = OperationPerformancePayloadModel;
__decorate([
    (0, graphql_1.Field)(() => OpOrdersCardModel),
    __metadata("design:type", OpOrdersCardModel)
], OperationPerformancePayloadModel.prototype, "orders", void 0);
__decorate([
    (0, graphql_1.Field)(() => OpCallCenterCardModel),
    __metadata("design:type", OpCallCenterCardModel)
], OperationPerformancePayloadModel.prototype, "callCenter", void 0);
__decorate([
    (0, graphql_1.Field)(() => OpLogisticCardModel),
    __metadata("design:type", OpLogisticCardModel)
], OperationPerformancePayloadModel.prototype, "logistic", void 0);
exports.OperationPerformancePayloadModel = OperationPerformancePayloadModel = __decorate([
    (0, graphql_1.ObjectType)()
], OperationPerformancePayloadModel);
var OpOrdersScope;
(function (OpOrdersScope) {
    OpOrdersScope["FINISHED"] = "FINISHED";
    OpOrdersScope["OPEN"] = "OPEN";
})(OpOrdersScope || (exports.OpOrdersScope = OpOrdersScope = {}));
(0, graphql_1.registerEnumType)(OpOrdersScope, { name: 'OpOrdersScope' });
var OpOrdersSort;
(function (OpOrdersSort) {
    OpOrdersSort["ID"] = "ID";
    OpOrdersSort["CREATED"] = "CREATED";
    OpOrdersSort["UPDATED"] = "UPDATED";
    OpOrdersSort["STATUS"] = "STATUS";
    OpOrdersSort["HANDLING"] = "HANDLING";
    OpOrdersSort["CONFIRMATION"] = "CONFIRMATION";
    OpOrdersSort["DELIVERY"] = "DELIVERY";
    OpOrdersSort["PAYMENT"] = "PAYMENT";
})(OpOrdersSort || (exports.OpOrdersSort = OpOrdersSort = {}));
(0, graphql_1.registerEnumType)(OpOrdersSort, { name: 'OpOrdersSort' });
var OpSortDir;
(function (OpSortDir) {
    OpSortDir["ASC"] = "ASC";
    OpSortDir["DESC"] = "DESC";
})(OpSortDir || (exports.OpSortDir = OpSortDir = {}));
(0, graphql_1.registerEnumType)(OpSortDir, { name: 'OpSortDir' });
let OpOrdersPageInput = class OpOrdersPageInput {
    scope;
    page;
    pageSize;
    sort;
    dir;
};
exports.OpOrdersPageInput = OpOrdersPageInput;
__decorate([
    (0, graphql_1.Field)(() => OpOrdersScope),
    (0, class_validator_1.IsEnum)(OpOrdersScope),
    __metadata("design:type", String)
], OpOrdersPageInput.prototype, "scope", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100_000),
    __metadata("design:type", Number)
], OpOrdersPageInput.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], OpOrdersPageInput.prototype, "pageSize", void 0);
__decorate([
    (0, graphql_1.Field)(() => OpOrdersSort, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(OpOrdersSort),
    __metadata("design:type", String)
], OpOrdersPageInput.prototype, "sort", void 0);
__decorate([
    (0, graphql_1.Field)(() => OpSortDir, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(OpSortDir),
    __metadata("design:type", String)
], OpOrdersPageInput.prototype, "dir", void 0);
exports.OpOrdersPageInput = OpOrdersPageInput = __decorate([
    (0, graphql_1.InputType)()
], OpOrdersPageInput);
let OpOrderRowModel = class OpOrderRowModel {
    id;
    type;
    status;
    payment;
    createdAt;
    updatedAt;
    handledAt;
    endedAt;
    confirmedAt;
    cancelledAt;
    wfdAt;
    dipAt;
    deliveredAt;
    returnedAt;
    paidAt;
};
exports.OpOrderRowModel = OpOrderRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], OpOrderRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OpOrderRowModel.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OpOrderRowModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OpOrderRowModel.prototype, "payment", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], OpOrderRowModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], OpOrderRowModel.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OpOrderRowModel.prototype, "handledAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OpOrderRowModel.prototype, "endedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OpOrderRowModel.prototype, "confirmedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OpOrderRowModel.prototype, "cancelledAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OpOrderRowModel.prototype, "wfdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OpOrderRowModel.prototype, "dipAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OpOrderRowModel.prototype, "deliveredAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OpOrderRowModel.prototype, "returnedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], OpOrderRowModel.prototype, "paidAt", void 0);
exports.OpOrderRowModel = OpOrderRowModel = __decorate([
    (0, graphql_1.ObjectType)()
], OpOrderRowModel);
let OpOrdersPageModel = class OpOrdersPageModel {
    rows;
    total;
    page;
    pageSize;
    serverNow;
};
exports.OpOrdersPageModel = OpOrdersPageModel;
__decorate([
    (0, graphql_1.Field)(() => [OpOrderRowModel]),
    __metadata("design:type", Array)
], OpOrdersPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpOrdersPageModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpOrdersPageModel.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OpOrdersPageModel.prototype, "pageSize", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], OpOrdersPageModel.prototype, "serverNow", void 0);
exports.OpOrdersPageModel = OpOrdersPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], OpOrdersPageModel);
//# sourceMappingURL=operation-performance.models.js.map