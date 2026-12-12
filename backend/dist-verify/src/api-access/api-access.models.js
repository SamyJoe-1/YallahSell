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
exports.ApiAccessLogsArgs = exports.ApiAccessLimitArgs = exports.ApiAccessEnabledArgs = exports.ApiAccessMerchantArgs = exports.ApiAccessIdArgs = exports.ApiAccessListArgs = exports.ApiAccessLogPageModel = exports.ApiAccessLogModel = exports.ApiAccessSecretModel = exports.ApiAccessKeyPageModel = exports.ApiAccessKeyModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const admin_args_1 = require("../admin/admin.args");
const admin_models_1 = require("../admin/admin.models");
let ApiAccessKeyModel = class ApiAccessKeyModel {
    id;
    merchantId;
    merchantName;
    keyLast4;
    enabled;
    canMarketplace;
    canBulkOrders;
    hourlyLimit;
    usedThisHour;
    blocked;
    lastUsedAt;
    createdAt;
    rotatedAt;
};
exports.ApiAccessKeyModel = ApiAccessKeyModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ApiAccessKeyModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ApiAccessKeyModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ApiAccessKeyModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ApiAccessKeyModel.prototype, "keyLast4", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ApiAccessKeyModel.prototype, "enabled", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ApiAccessKeyModel.prototype, "canMarketplace", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ApiAccessKeyModel.prototype, "canBulkOrders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ApiAccessKeyModel.prototype, "hourlyLimit", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ApiAccessKeyModel.prototype, "usedThisHour", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ApiAccessKeyModel.prototype, "blocked", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ApiAccessKeyModel.prototype, "lastUsedAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ApiAccessKeyModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ApiAccessKeyModel.prototype, "rotatedAt", void 0);
exports.ApiAccessKeyModel = ApiAccessKeyModel = __decorate([
    (0, graphql_1.ObjectType)('ApiAccessKey')
], ApiAccessKeyModel);
let ApiAccessKeyPageModel = class ApiAccessKeyPageModel {
    rows;
    pageInfo;
};
exports.ApiAccessKeyPageModel = ApiAccessKeyPageModel;
__decorate([
    (0, graphql_1.Field)(() => [ApiAccessKeyModel]),
    __metadata("design:type", Array)
], ApiAccessKeyPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], ApiAccessKeyPageModel.prototype, "pageInfo", void 0);
exports.ApiAccessKeyPageModel = ApiAccessKeyPageModel = __decorate([
    (0, graphql_1.ObjectType)('ApiAccessKeyPage')
], ApiAccessKeyPageModel);
let ApiAccessSecretModel = class ApiAccessSecretModel {
    id;
    key;
};
exports.ApiAccessSecretModel = ApiAccessSecretModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ApiAccessSecretModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ApiAccessSecretModel.prototype, "key", void 0);
exports.ApiAccessSecretModel = ApiAccessSecretModel = __decorate([
    (0, graphql_1.ObjectType)('ApiAccessSecret')
], ApiAccessSecretModel);
let ApiAccessLogModel = class ApiAccessLogModel {
    id;
    endpoint;
    status;
    latencyMs;
    ip;
    query;
    createdAt;
};
exports.ApiAccessLogModel = ApiAccessLogModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ApiAccessLogModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ApiAccessLogModel.prototype, "endpoint", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ApiAccessLogModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ApiAccessLogModel.prototype, "latencyMs", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ApiAccessLogModel.prototype, "ip", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ApiAccessLogModel.prototype, "query", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ApiAccessLogModel.prototype, "createdAt", void 0);
exports.ApiAccessLogModel = ApiAccessLogModel = __decorate([
    (0, graphql_1.ObjectType)('ApiAccessLog')
], ApiAccessLogModel);
let ApiAccessLogPageModel = class ApiAccessLogPageModel {
    rows;
    pageInfo;
};
exports.ApiAccessLogPageModel = ApiAccessLogPageModel;
__decorate([
    (0, graphql_1.Field)(() => [ApiAccessLogModel]),
    __metadata("design:type", Array)
], ApiAccessLogPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], ApiAccessLogPageModel.prototype, "pageInfo", void 0);
exports.ApiAccessLogPageModel = ApiAccessLogPageModel = __decorate([
    (0, graphql_1.ObjectType)('ApiAccessLogPage')
], ApiAccessLogPageModel);
let ApiAccessListArgs = class ApiAccessListArgs extends admin_args_1.AdminListArgs {
    enabled;
    marketplace;
};
exports.ApiAccessListArgs = ApiAccessListArgs;
__decorate([
    (0, graphql_1.Field)(() => Boolean, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ApiAccessListArgs.prototype, "enabled", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ApiAccessListArgs.prototype, "marketplace", void 0);
exports.ApiAccessListArgs = ApiAccessListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ApiAccessListArgs);
let ApiAccessIdArgs = class ApiAccessIdArgs {
    id;
};
exports.ApiAccessIdArgs = ApiAccessIdArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], ApiAccessIdArgs.prototype, "id", void 0);
exports.ApiAccessIdArgs = ApiAccessIdArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ApiAccessIdArgs);
let ApiAccessMerchantArgs = class ApiAccessMerchantArgs {
    merchantId;
};
exports.ApiAccessMerchantArgs = ApiAccessMerchantArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], ApiAccessMerchantArgs.prototype, "merchantId", void 0);
exports.ApiAccessMerchantArgs = ApiAccessMerchantArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ApiAccessMerchantArgs);
let ApiAccessEnabledArgs = class ApiAccessEnabledArgs extends ApiAccessIdArgs {
    enabled;
};
exports.ApiAccessEnabledArgs = ApiAccessEnabledArgs;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ApiAccessEnabledArgs.prototype, "enabled", void 0);
exports.ApiAccessEnabledArgs = ApiAccessEnabledArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ApiAccessEnabledArgs);
let ApiAccessLimitArgs = class ApiAccessLimitArgs extends ApiAccessIdArgs {
    limit;
};
exports.ApiAccessLimitArgs = ApiAccessLimitArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100000),
    __metadata("design:type", Number)
], ApiAccessLimitArgs.prototype, "limit", void 0);
exports.ApiAccessLimitArgs = ApiAccessLimitArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ApiAccessLimitArgs);
let ApiAccessLogsArgs = class ApiAccessLogsArgs extends ApiAccessIdArgs {
    page = 1;
    perPage = 25;
    status;
};
exports.ApiAccessLogsArgs = ApiAccessLogsArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100000),
    __metadata("design:type", Number)
], ApiAccessLogsArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], ApiAccessLogsArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(100),
    (0, class_validator_1.Max)(599),
    __metadata("design:type", Number)
], ApiAccessLogsArgs.prototype, "status", void 0);
exports.ApiAccessLogsArgs = ApiAccessLogsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ApiAccessLogsArgs);
//# sourceMappingURL=api-access.models.js.map