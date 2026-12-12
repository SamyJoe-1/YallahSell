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
exports.IntakeJobIdsArgs = exports.IntakeJobListArgs = exports.IntakeJobActionResultModel = exports.IntakeJobPageModel = exports.IntakeJobHeaderModel = exports.IntakeJobDetailModel = exports.IntakeJobModel = exports.IntakeJobAttemptModel = exports.IntakeJobSourceGql = exports.IntakeJobStatusGql = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const admin_models_1 = require("../admin/admin.models");
var IntakeJobStatusGql;
(function (IntakeJobStatusGql) {
    IntakeJobStatusGql["pending"] = "pending";
    IntakeJobStatusGql["retrying"] = "retrying";
    IntakeJobStatusGql["dead"] = "dead";
    IntakeJobStatusGql["done"] = "done";
})(IntakeJobStatusGql || (exports.IntakeJobStatusGql = IntakeJobStatusGql = {}));
(0, graphql_1.registerEnumType)(IntakeJobStatusGql, { name: 'IntakeJobStatus' });
var IntakeJobSourceGql;
(function (IntakeJobSourceGql) {
    IntakeJobSourceGql["shopify"] = "shopify";
    IntakeJobSourceGql["easy_order"] = "easy_order";
    IntakeJobSourceGql["custom"] = "custom";
    IntakeJobSourceGql["google_sheet"] = "google_sheet";
    IntakeJobSourceGql["excel"] = "excel";
    IntakeJobSourceGql["salla"] = "salla";
    IntakeJobSourceGql["lightfunnels"] = "lightfunnels";
})(IntakeJobSourceGql || (exports.IntakeJobSourceGql = IntakeJobSourceGql = {}));
(0, graphql_1.registerEnumType)(IntakeJobSourceGql, { name: 'IntakeJobSource' });
let IntakeJobAttemptModel = class IntakeJobAttemptModel {
    attempt;
    at;
    error;
};
exports.IntakeJobAttemptModel = IntakeJobAttemptModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntakeJobAttemptModel.prototype, "attempt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntakeJobAttemptModel.prototype, "at", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntakeJobAttemptModel.prototype, "error", void 0);
exports.IntakeJobAttemptModel = IntakeJobAttemptModel = __decorate([
    (0, graphql_1.ObjectType)('IntakeJobAttempt')
], IntakeJobAttemptModel);
let IntakeJobModel = class IntakeJobModel {
    id;
    integrationId;
    integrationLabel;
    userId;
    userName;
    sourceUrl;
    source;
    status;
    eventId;
    attempts;
    maxAttempts;
    nextAttemptAt;
    lastError;
    orderId;
    createdAt;
    updatedAt;
};
exports.IntakeJobModel = IntakeJobModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], IntakeJobModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], IntakeJobModel.prototype, "integrationId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], IntakeJobModel.prototype, "integrationLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], IntakeJobModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], IntakeJobModel.prototype, "userName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], IntakeJobModel.prototype, "sourceUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntakeJobSourceGql),
    __metadata("design:type", String)
], IntakeJobModel.prototype, "source", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntakeJobStatusGql),
    __metadata("design:type", String)
], IntakeJobModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntakeJobModel.prototype, "eventId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntakeJobModel.prototype, "attempts", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntakeJobModel.prototype, "maxAttempts", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntakeJobModel.prototype, "nextAttemptAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], IntakeJobModel.prototype, "lastError", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], IntakeJobModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntakeJobModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntakeJobModel.prototype, "updatedAt", void 0);
exports.IntakeJobModel = IntakeJobModel = __decorate([
    (0, graphql_1.ObjectType)('IntakeJob')
], IntakeJobModel);
let IntakeJobDetailModel = class IntakeJobDetailModel {
    job;
    rawPayload;
    attemptLog;
    headers;
};
exports.IntakeJobDetailModel = IntakeJobDetailModel;
__decorate([
    (0, graphql_1.Field)(() => IntakeJobModel),
    __metadata("design:type", IntakeJobModel)
], IntakeJobDetailModel.prototype, "job", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntakeJobDetailModel.prototype, "rawPayload", void 0);
__decorate([
    (0, graphql_1.Field)(() => [IntakeJobAttemptModel]),
    __metadata("design:type", Array)
], IntakeJobDetailModel.prototype, "attemptLog", void 0);
__decorate([
    (0, graphql_1.Field)(() => [IntakeJobHeaderModel]),
    __metadata("design:type", Array)
], IntakeJobDetailModel.prototype, "headers", void 0);
exports.IntakeJobDetailModel = IntakeJobDetailModel = __decorate([
    (0, graphql_1.ObjectType)('IntakeJobDetail')
], IntakeJobDetailModel);
let IntakeJobHeaderModel = class IntakeJobHeaderModel {
    name;
    value;
};
exports.IntakeJobHeaderModel = IntakeJobHeaderModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntakeJobHeaderModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntakeJobHeaderModel.prototype, "value", void 0);
exports.IntakeJobHeaderModel = IntakeJobHeaderModel = __decorate([
    (0, graphql_1.ObjectType)('IntakeJobHeader')
], IntakeJobHeaderModel);
let IntakeJobPageModel = class IntakeJobPageModel {
    rows;
    pageInfo;
    pendingCount;
    retryingCount;
    deadCount;
};
exports.IntakeJobPageModel = IntakeJobPageModel;
__decorate([
    (0, graphql_1.Field)(() => [IntakeJobModel]),
    __metadata("design:type", Array)
], IntakeJobPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], IntakeJobPageModel.prototype, "pageInfo", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntakeJobPageModel.prototype, "pendingCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntakeJobPageModel.prototype, "retryingCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntakeJobPageModel.prototype, "deadCount", void 0);
exports.IntakeJobPageModel = IntakeJobPageModel = __decorate([
    (0, graphql_1.ObjectType)('IntakeJobPage')
], IntakeJobPageModel);
let IntakeJobActionResultModel = class IntakeJobActionResultModel {
    affected;
};
exports.IntakeJobActionResultModel = IntakeJobActionResultModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntakeJobActionResultModel.prototype, "affected", void 0);
exports.IntakeJobActionResultModel = IntakeJobActionResultModel = __decorate([
    (0, graphql_1.ObjectType)('IntakeJobActionResult')
], IntakeJobActionResultModel);
let IntakeJobListArgs = class IntakeJobListArgs {
    page = 1;
    perPage = 25;
    status;
    source;
    integrationId;
    userId;
    search;
};
exports.IntakeJobListArgs = IntakeJobListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10_000),
    __metadata("design:type", Number)
], IntakeJobListArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], IntakeJobListArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntakeJobStatusGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(IntakeJobStatusGql),
    __metadata("design:type", String)
], IntakeJobListArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntakeJobSourceGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(IntakeJobSourceGql),
    __metadata("design:type", String)
], IntakeJobListArgs.prototype, "source", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(7),
    __metadata("design:type", String)
], IntakeJobListArgs.prototype, "integrationId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], IntakeJobListArgs.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], IntakeJobListArgs.prototype, "search", void 0);
exports.IntakeJobListArgs = IntakeJobListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], IntakeJobListArgs);
let IntakeJobIdsArgs = class IntakeJobIdsArgs {
    ids;
};
exports.IntakeJobIdsArgs = IntakeJobIdsArgs;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], IntakeJobIdsArgs.prototype, "ids", void 0);
exports.IntakeJobIdsArgs = IntakeJobIdsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], IntakeJobIdsArgs);
//# sourceMappingURL=intake-queue.models.js.map