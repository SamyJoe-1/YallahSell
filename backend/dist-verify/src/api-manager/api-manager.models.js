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
exports.ApiManagerLogsArgs = exports.ApiManagerPlatformArgs = exports.ApiManagerTestOrderArgs = exports.ApiManagerTestOrderResultModel = exports.ApiManagerStoreInput = exports.ApiManagerOverviewModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const api_access_models_1 = require("../api-access/api-access.models");
const custom_platform_models_1 = require("../custom-platform/custom-platform.models");
let ApiManagerOverviewModel = class ApiManagerOverviewModel {
    key;
    store;
};
exports.ApiManagerOverviewModel = ApiManagerOverviewModel;
__decorate([
    (0, graphql_1.Field)(() => api_access_models_1.ApiAccessKeyModel, { nullable: true }),
    __metadata("design:type", Object)
], ApiManagerOverviewModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(() => custom_platform_models_1.CustomPlatformModel, { nullable: true }),
    __metadata("design:type", Object)
], ApiManagerOverviewModel.prototype, "store", void 0);
exports.ApiManagerOverviewModel = ApiManagerOverviewModel = __decorate([
    (0, graphql_1.ObjectType)('ApiManagerOverview')
], ApiManagerOverviewModel);
let ApiManagerStoreInput = class ApiManagerStoreInput {
    name;
    baseUrl;
    headers;
};
exports.ApiManagerStoreInput = ApiManagerStoreInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], ApiManagerStoreInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], ApiManagerStoreInput.prototype, "baseUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => [custom_platform_models_1.CustomPlatformHeaderInput]),
    (0, class_validator_1.ArrayMaxSize)(10),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => custom_platform_models_1.CustomPlatformHeaderInput),
    __metadata("design:type", Array)
], ApiManagerStoreInput.prototype, "headers", void 0);
exports.ApiManagerStoreInput = ApiManagerStoreInput = __decorate([
    (0, graphql_1.InputType)('ApiManagerStoreInput')
], ApiManagerStoreInput);
let ApiManagerTestOrderResultModel = class ApiManagerTestOrderResultModel {
    ok;
    httpStatus;
    response;
    error;
};
exports.ApiManagerTestOrderResultModel = ApiManagerTestOrderResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ApiManagerTestOrderResultModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], ApiManagerTestOrderResultModel.prototype, "httpStatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ApiManagerTestOrderResultModel.prototype, "response", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ApiManagerTestOrderResultModel.prototype, "error", void 0);
exports.ApiManagerTestOrderResultModel = ApiManagerTestOrderResultModel = __decorate([
    (0, graphql_1.ObjectType)('ApiManagerTestOrderResult')
], ApiManagerTestOrderResultModel);
let ApiManagerTestOrderArgs = class ApiManagerTestOrderArgs {
    integrationId;
    token;
    signingSecret;
    bodyJson;
};
exports.ApiManagerTestOrderArgs = ApiManagerTestOrderArgs;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(7),
    __metadata("design:type", String)
], ApiManagerTestOrderArgs.prototype, "integrationId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], ApiManagerTestOrderArgs.prototype, "token", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", Object)
], ApiManagerTestOrderArgs.prototype, "signingSecret", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100000),
    __metadata("design:type", String)
], ApiManagerTestOrderArgs.prototype, "bodyJson", void 0);
exports.ApiManagerTestOrderArgs = ApiManagerTestOrderArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ApiManagerTestOrderArgs);
let ApiManagerPlatformArgs = class ApiManagerPlatformArgs {
    platformId;
};
exports.ApiManagerPlatformArgs = ApiManagerPlatformArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], ApiManagerPlatformArgs.prototype, "platformId", void 0);
exports.ApiManagerPlatformArgs = ApiManagerPlatformArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ApiManagerPlatformArgs);
let ApiManagerLogsArgs = class ApiManagerLogsArgs {
    page = 1;
    perPage = 25;
    status;
};
exports.ApiManagerLogsArgs = ApiManagerLogsArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100000),
    __metadata("design:type", Number)
], ApiManagerLogsArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], ApiManagerLogsArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(100),
    (0, class_validator_1.Max)(599),
    __metadata("design:type", Number)
], ApiManagerLogsArgs.prototype, "status", void 0);
exports.ApiManagerLogsArgs = ApiManagerLogsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ApiManagerLogsArgs);
//# sourceMappingURL=api-manager.models.js.map