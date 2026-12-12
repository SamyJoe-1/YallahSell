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
exports.ShipmentTrackingModel = exports.ShipmentTrackingEventModel = exports.QsUpdateNameArgs = exports.QsListArgs = exports.QsAwbsArgs = exports.QsSkusArgs = exports.QsIdsArgs = exports.QsAccountIdArgs = exports.QsOrderIdsArgs = exports.QsSandboxOrderInput = exports.QsSandboxItemInput = exports.QsSandboxResultModel = exports.QsTrackRowModel = exports.QsQuantityModel = exports.QsCycleResultModel = exports.QsSyncResultModel = exports.QsPushResultModel = exports.QsCallLogPageModel = exports.QsCallLogModel = exports.QsShipmentPageModel = exports.QsAttemptPageModel = exports.QsAttemptModel = exports.QsShipmentModel = exports.QsTestResultModel = exports.QsSettingsInput = exports.QsAccountInput = exports.QsAccountModel = exports.QsWebhookSetupModel = exports.QsSettingsModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const admin_models_1 = require("../admin/admin.models");
let QsSettingsModel = class QsSettingsModel {
    enabled;
    integrated;
    canEditConnection;
    canEditCron;
    hasWebhook;
    cronEnabled;
    cronIntervalMin;
    maxPushAttempts;
    systemActorId;
    deliveredCodes;
    returnedCodes;
    cancelledCodes;
    lastCronAt;
    lastCronSummary;
};
exports.QsSettingsModel = QsSettingsModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsSettingsModel.prototype, "enabled", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsSettingsModel.prototype, "integrated", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsSettingsModel.prototype, "canEditConnection", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsSettingsModel.prototype, "canEditCron", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsSettingsModel.prototype, "hasWebhook", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsSettingsModel.prototype, "cronEnabled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsSettingsModel.prototype, "cronIntervalMin", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsSettingsModel.prototype, "maxPushAttempts", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], QsSettingsModel.prototype, "systemActorId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], QsSettingsModel.prototype, "deliveredCodes", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], QsSettingsModel.prototype, "returnedCodes", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], QsSettingsModel.prototype, "cancelledCodes", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], QsSettingsModel.prototype, "lastCronAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsSettingsModel.prototype, "lastCronSummary", void 0);
exports.QsSettingsModel = QsSettingsModel = __decorate([
    (0, graphql_1.ObjectType)('QsSettings')
], QsSettingsModel);
let QsWebhookSetupModel = class QsWebhookSetupModel {
    url;
    headerName;
    token;
};
exports.QsWebhookSetupModel = QsWebhookSetupModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsWebhookSetupModel.prototype, "url", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsWebhookSetupModel.prototype, "headerName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsWebhookSetupModel.prototype, "token", void 0);
exports.QsWebhookSetupModel = QsWebhookSetupModel = __decorate([
    (0, graphql_1.ObjectType)('QsWebhookSetup')
], QsWebhookSetupModel);
let QsAccountModel = class QsAccountModel {
    id;
    countryCode;
    label;
    priority;
    enabled;
    baseUrl;
    accountNumber;
    hasAccessToken;
    timeoutMs;
    lastTestAt;
    lastTestOk;
    lastTestMessage;
};
exports.QsAccountModel = QsAccountModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsAccountModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsAccountModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsAccountModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsAccountModel.prototype, "priority", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsAccountModel.prototype, "enabled", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsAccountModel.prototype, "baseUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsAccountModel.prototype, "accountNumber", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsAccountModel.prototype, "hasAccessToken", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsAccountModel.prototype, "timeoutMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], QsAccountModel.prototype, "lastTestAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, { nullable: true }),
    __metadata("design:type", Object)
], QsAccountModel.prototype, "lastTestOk", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsAccountModel.prototype, "lastTestMessage", void 0);
exports.QsAccountModel = QsAccountModel = __decorate([
    (0, graphql_1.ObjectType)('QsAccount')
], QsAccountModel);
let QsAccountInput = class QsAccountInput {
    id;
    countryCode;
    label;
    priority;
    enabled;
    baseUrl;
    accountNumber;
    accessToken;
    timeoutMs;
};
exports.QsAccountInput = QsAccountInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], QsAccountInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2),
    __metadata("design:type", String)
], QsAccountInput.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], QsAccountInput.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(100000),
    __metadata("design:type", Number)
], QsAccountInput.prototype, "priority", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], QsAccountInput.prototype, "enabled", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(190),
    __metadata("design:type", String)
], QsAccountInput.prototype, "baseUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], QsAccountInput.prototype, "accountNumber", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], QsAccountInput.prototype, "accessToken", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(2000),
    (0, class_validator_1.Max)(120000),
    __metadata("design:type", Number)
], QsAccountInput.prototype, "timeoutMs", void 0);
exports.QsAccountInput = QsAccountInput = __decorate([
    (0, graphql_1.InputType)()
], QsAccountInput);
let QsSettingsInput = class QsSettingsInput {
    cronEnabled;
    cronIntervalMin;
    maxPushAttempts;
    systemActorId;
    deliveredCodes;
    returnedCodes;
    cancelledCodes;
};
exports.QsSettingsInput = QsSettingsInput;
__decorate([
    (0, graphql_1.Field)(() => Boolean, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], QsSettingsInput.prototype, "cronEnabled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(15),
    (0, class_validator_1.Max)(1440),
    __metadata("design:type", Number)
], QsSettingsInput.prototype, "cronIntervalMin", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(20),
    __metadata("design:type", Number)
], QsSettingsInput.prototype, "maxPushAttempts", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], QsSettingsInput.prototype, "systemActorId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    __metadata("design:type", Array)
], QsSettingsInput.prototype, "deliveredCodes", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    __metadata("design:type", Array)
], QsSettingsInput.prototype, "returnedCodes", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    __metadata("design:type", Array)
], QsSettingsInput.prototype, "cancelledCodes", void 0);
exports.QsSettingsInput = QsSettingsInput = __decorate([
    (0, graphql_1.InputType)()
], QsSettingsInput);
let QsTestResultModel = class QsTestResultModel {
    ok;
    message;
};
exports.QsTestResultModel = QsTestResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsTestResultModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsTestResultModel.prototype, "message", void 0);
exports.QsTestResultModel = QsTestResultModel = __decorate([
    (0, graphql_1.ObjectType)('QsTestResult')
], QsTestResultModel);
let QsShipmentModel = class QsShipmentModel {
    id;
    orderId;
    epoch;
    reference;
    countryCode;
    awb;
    state;
    qsStatusCode;
    qsSubstatus;
    qsUpdatedOn;
    attempts;
    lastError;
    moveError;
    orderMovedAt;
    finalMovedAt;
    pushedAt;
    lastPolledAt;
    createdAt;
};
exports.QsShipmentModel = QsShipmentModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], QsShipmentModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], QsShipmentModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsShipmentModel.prototype, "epoch", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsShipmentModel.prototype, "reference", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "awb", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsShipmentModel.prototype, "state", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "qsStatusCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "qsSubstatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "qsUpdatedOn", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsShipmentModel.prototype, "attempts", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "lastError", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "moveError", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "orderMovedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "finalMovedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "pushedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], QsShipmentModel.prototype, "lastPolledAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], QsShipmentModel.prototype, "createdAt", void 0);
exports.QsShipmentModel = QsShipmentModel = __decorate([
    (0, graphql_1.ObjectType)('QsShipment')
], QsShipmentModel);
let QsAttemptModel = class QsAttemptModel {
    id;
    orderId;
    epoch;
    source;
    ok;
    awb;
    message;
    createdAt;
    shipmentState;
    orderStatus;
};
exports.QsAttemptModel = QsAttemptModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], QsAttemptModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], QsAttemptModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsAttemptModel.prototype, "epoch", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsAttemptModel.prototype, "source", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsAttemptModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsAttemptModel.prototype, "awb", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsAttemptModel.prototype, "message", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], QsAttemptModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsAttemptModel.prototype, "shipmentState", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsAttemptModel.prototype, "orderStatus", void 0);
exports.QsAttemptModel = QsAttemptModel = __decorate([
    (0, graphql_1.ObjectType)('QsAttempt')
], QsAttemptModel);
let QsAttemptPageModel = class QsAttemptPageModel {
    items;
    pageInfo;
};
exports.QsAttemptPageModel = QsAttemptPageModel;
__decorate([
    (0, graphql_1.Field)(() => [QsAttemptModel]),
    __metadata("design:type", Array)
], QsAttemptPageModel.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], QsAttemptPageModel.prototype, "pageInfo", void 0);
exports.QsAttemptPageModel = QsAttemptPageModel = __decorate([
    (0, graphql_1.ObjectType)('QsAttemptPage')
], QsAttemptPageModel);
let QsShipmentPageModel = class QsShipmentPageModel {
    items;
    pageInfo;
};
exports.QsShipmentPageModel = QsShipmentPageModel;
__decorate([
    (0, graphql_1.Field)(() => [QsShipmentModel]),
    __metadata("design:type", Array)
], QsShipmentPageModel.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], QsShipmentPageModel.prototype, "pageInfo", void 0);
exports.QsShipmentPageModel = QsShipmentPageModel = __decorate([
    (0, graphql_1.ObjectType)('QsShipmentPage')
], QsShipmentPageModel);
let QsCallLogModel = class QsCallLogModel {
    id;
    endpoint;
    orderId;
    ok;
    qsCode;
    durationMs;
    request;
    response;
    error;
    createdAt;
};
exports.QsCallLogModel = QsCallLogModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], QsCallLogModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsCallLogModel.prototype, "endpoint", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], QsCallLogModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsCallLogModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsCallLogModel.prototype, "qsCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsCallLogModel.prototype, "durationMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsCallLogModel.prototype, "request", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsCallLogModel.prototype, "response", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsCallLogModel.prototype, "error", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], QsCallLogModel.prototype, "createdAt", void 0);
exports.QsCallLogModel = QsCallLogModel = __decorate([
    (0, graphql_1.ObjectType)('QsCallLog')
], QsCallLogModel);
let QsCallLogPageModel = class QsCallLogPageModel {
    items;
    pageInfo;
};
exports.QsCallLogPageModel = QsCallLogPageModel;
__decorate([
    (0, graphql_1.Field)(() => [QsCallLogModel]),
    __metadata("design:type", Array)
], QsCallLogPageModel.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], QsCallLogPageModel.prototype, "pageInfo", void 0);
exports.QsCallLogPageModel = QsCallLogPageModel = __decorate([
    (0, graphql_1.ObjectType)('QsCallLogPage')
], QsCallLogPageModel);
let QsPushResultModel = class QsPushResultModel {
    orderId;
    outcome;
    awb;
    moved;
    message;
};
exports.QsPushResultModel = QsPushResultModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], QsPushResultModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsPushResultModel.prototype, "outcome", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsPushResultModel.prototype, "awb", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsPushResultModel.prototype, "moved", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsPushResultModel.prototype, "message", void 0);
exports.QsPushResultModel = QsPushResultModel = __decorate([
    (0, graphql_1.ObjectType)('QsPushResult')
], QsPushResultModel);
let QsSyncResultModel = class QsSyncResultModel {
    checked;
    delivered;
    returned;
    cancelled;
    unknownAwb;
    unrecognisedCodes;
    error;
};
exports.QsSyncResultModel = QsSyncResultModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsSyncResultModel.prototype, "checked", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsSyncResultModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsSyncResultModel.prototype, "returned", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsSyncResultModel.prototype, "cancelled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], QsSyncResultModel.prototype, "unknownAwb", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], QsSyncResultModel.prototype, "unrecognisedCodes", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsSyncResultModel.prototype, "error", void 0);
exports.QsSyncResultModel = QsSyncResultModel = __decorate([
    (0, graphql_1.ObjectType)('QsSyncResult')
], QsSyncResultModel);
let QsCycleResultModel = class QsCycleResultModel {
    ran;
    summary;
};
exports.QsCycleResultModel = QsCycleResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsCycleResultModel.prototype, "ran", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsCycleResultModel.prototype, "summary", void 0);
exports.QsCycleResultModel = QsCycleResultModel = __decorate([
    (0, graphql_1.ObjectType)('QsCycleResult')
], QsCycleResultModel);
let QsQuantityModel = class QsQuantityModel {
    sku;
    found;
    name;
    available;
    message;
};
exports.QsQuantityModel = QsQuantityModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsQuantityModel.prototype, "sku", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsQuantityModel.prototype, "found", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsQuantityModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], QsQuantityModel.prototype, "available", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsQuantityModel.prototype, "message", void 0);
exports.QsQuantityModel = QsQuantityModel = __decorate([
    (0, graphql_1.ObjectType)('QsQuantity')
], QsQuantityModel);
let QsTrackRowModel = class QsTrackRowModel {
    awb;
    reference;
    code;
    substatus;
    updatedOn;
    orderStatus;
    hold;
    recognised;
};
exports.QsTrackRowModel = QsTrackRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsTrackRowModel.prototype, "awb", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsTrackRowModel.prototype, "reference", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsTrackRowModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsTrackRowModel.prototype, "substatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsTrackRowModel.prototype, "updatedOn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsTrackRowModel.prototype, "orderStatus", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsTrackRowModel.prototype, "hold", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsTrackRowModel.prototype, "recognised", void 0);
exports.QsTrackRowModel = QsTrackRowModel = __decorate([
    (0, graphql_1.ObjectType)('QsTrackRow')
], QsTrackRowModel);
let QsSandboxResultModel = class QsSandboxResultModel {
    ok;
    awb;
    reference;
    message;
    stockRefused;
};
exports.QsSandboxResultModel = QsSandboxResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsSandboxResultModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsSandboxResultModel.prototype, "awb", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], QsSandboxResultModel.prototype, "reference", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], QsSandboxResultModel.prototype, "message", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], QsSandboxResultModel.prototype, "stockRefused", void 0);
exports.QsSandboxResultModel = QsSandboxResultModel = __decorate([
    (0, graphql_1.ObjectType)('QsSandboxResult')
], QsSandboxResultModel);
let QsSandboxItemInput = class QsSandboxItemInput {
    sku;
    pieces;
    price;
};
exports.QsSandboxItemInput = QsSandboxItemInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], QsSandboxItemInput.prototype, "sku", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100000),
    __metadata("design:type", Number)
], QsSandboxItemInput.prototype, "pieces", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], QsSandboxItemInput.prototype, "price", void 0);
exports.QsSandboxItemInput = QsSandboxItemInput = __decorate([
    (0, graphql_1.InputType)()
], QsSandboxItemInput);
let QsSandboxOrderInput = class QsSandboxOrderInput {
    accountId;
    name;
    mobile;
    city;
    area;
    address;
    codAmount;
    items;
    skipStockCheck;
    reference;
};
exports.QsSandboxOrderInput = QsSandboxOrderInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], QsSandboxOrderInput.prototype, "accountId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], QsSandboxOrderInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], QsSandboxOrderInput.prototype, "mobile", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], QsSandboxOrderInput.prototype, "city", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], QsSandboxOrderInput.prototype, "area", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], QsSandboxOrderInput.prototype, "address", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], QsSandboxOrderInput.prototype, "codAmount", void 0);
__decorate([
    (0, graphql_1.Field)(() => [QsSandboxItemInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    __metadata("design:type", Array)
], QsSandboxOrderInput.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], QsSandboxOrderInput.prototype, "skipStockCheck", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(50),
    __metadata("design:type", String)
], QsSandboxOrderInput.prototype, "reference", void 0);
exports.QsSandboxOrderInput = QsSandboxOrderInput = __decorate([
    (0, graphql_1.InputType)()
], QsSandboxOrderInput);
let QsOrderIdsArgs = class QsOrderIdsArgs {
    orderIds;
    moveOrders;
};
exports.QsOrderIdsArgs = QsOrderIdsArgs;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    __metadata("design:type", Array)
], QsOrderIdsArgs.prototype, "orderIds", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], QsOrderIdsArgs.prototype, "moveOrders", void 0);
exports.QsOrderIdsArgs = QsOrderIdsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], QsOrderIdsArgs);
let QsAccountIdArgs = class QsAccountIdArgs {
    id;
};
exports.QsAccountIdArgs = QsAccountIdArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], QsAccountIdArgs.prototype, "id", void 0);
exports.QsAccountIdArgs = QsAccountIdArgs = __decorate([
    (0, graphql_1.ArgsType)()
], QsAccountIdArgs);
let QsIdsArgs = class QsIdsArgs {
    ids;
};
exports.QsIdsArgs = QsIdsArgs;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    __metadata("design:type", Array)
], QsIdsArgs.prototype, "ids", void 0);
exports.QsIdsArgs = QsIdsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], QsIdsArgs);
let QsSkusArgs = class QsSkusArgs {
    accountId;
    skus;
};
exports.QsSkusArgs = QsSkusArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], QsSkusArgs.prototype, "accountId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    __metadata("design:type", Array)
], QsSkusArgs.prototype, "skus", void 0);
exports.QsSkusArgs = QsSkusArgs = __decorate([
    (0, graphql_1.ArgsType)()
], QsSkusArgs);
let QsAwbsArgs = class QsAwbsArgs {
    accountId;
    awbs;
};
exports.QsAwbsArgs = QsAwbsArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], QsAwbsArgs.prototype, "accountId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    __metadata("design:type", Array)
], QsAwbsArgs.prototype, "awbs", void 0);
exports.QsAwbsArgs = QsAwbsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], QsAwbsArgs);
let QsListArgs = class QsListArgs {
    page;
    perPage;
    state;
    search;
    from;
    to;
    onlyFailed;
};
exports.QsListArgs = QsListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], QsListArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], QsListArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], QsListArgs.prototype, "state", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], QsListArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Date)
], QsListArgs.prototype, "from", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Date)
], QsListArgs.prototype, "to", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], QsListArgs.prototype, "onlyFailed", void 0);
exports.QsListArgs = QsListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], QsListArgs);
let QsUpdateNameArgs = class QsUpdateNameArgs {
    accountId;
    sku;
    name;
};
exports.QsUpdateNameArgs = QsUpdateNameArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], QsUpdateNameArgs.prototype, "accountId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], QsUpdateNameArgs.prototype, "sku", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(190),
    __metadata("design:type", String)
], QsUpdateNameArgs.prototype, "name", void 0);
exports.QsUpdateNameArgs = QsUpdateNameArgs = __decorate([
    (0, graphql_1.ArgsType)()
], QsUpdateNameArgs);
let ShipmentTrackingEventModel = class ShipmentTrackingEventModel {
    status;
    at;
    reason;
    proofUrl;
};
exports.ShipmentTrackingEventModel = ShipmentTrackingEventModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ShipmentTrackingEventModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ShipmentTrackingEventModel.prototype, "at", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ShipmentTrackingEventModel.prototype, "reason", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ShipmentTrackingEventModel.prototype, "proofUrl", void 0);
exports.ShipmentTrackingEventModel = ShipmentTrackingEventModel = __decorate([
    (0, graphql_1.ObjectType)('ShipmentTrackingEvent')
], ShipmentTrackingEventModel);
let ShipmentTrackingModel = class ShipmentTrackingModel {
    awb;
    orderId;
    currentStatus;
    updatedAt;
    syncedAt;
    nextRefreshAt;
    events;
};
exports.ShipmentTrackingModel = ShipmentTrackingModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ShipmentTrackingModel.prototype, "awb", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ShipmentTrackingModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ShipmentTrackingModel.prototype, "currentStatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ShipmentTrackingModel.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ShipmentTrackingModel.prototype, "syncedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], ShipmentTrackingModel.prototype, "nextRefreshAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ShipmentTrackingEventModel]),
    __metadata("design:type", Array)
], ShipmentTrackingModel.prototype, "events", void 0);
exports.ShipmentTrackingModel = ShipmentTrackingModel = __decorate([
    (0, graphql_1.ObjectType)('ShipmentTracking')
], ShipmentTrackingModel);
//# sourceMappingURL=qs-integration.models.js.map