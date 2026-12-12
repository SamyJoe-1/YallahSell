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
exports.CustomPlatformEnabledArgs = exports.CustomPlatformRunsArgs = exports.CustomPlatformIdArgs = exports.CustomPlatformHookInput = exports.CustomPlatformDeliveryModel = exports.CustomPlatformHookTestModel = exports.CustomPlatformHookModel = exports.CustomPlatformFeedInput = exports.CustomPlatformInput = exports.CustomPlatformHeaderInput = exports.CustomPlatformTestResultModel = exports.CustomPlatformPreviewModel = exports.CustomPlatformRunModel = exports.CustomPlatformFeedModel = exports.CustomPlatformModel = exports.CustomPlatformHeaderModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const catalog_models_1 = require("../catalog/catalog.models");
let CustomPlatformHeaderModel = class CustomPlatformHeaderModel {
    key;
    masked;
};
exports.CustomPlatformHeaderModel = CustomPlatformHeaderModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformHeaderModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformHeaderModel.prototype, "masked", void 0);
exports.CustomPlatformHeaderModel = CustomPlatformHeaderModel = __decorate([
    (0, graphql_1.ObjectType)('CustomPlatformHeader')
], CustomPlatformHeaderModel);
let CustomPlatformModel = class CustomPlatformModel {
    id;
    name;
    baseUrl;
    locale;
    headers;
    marketerId;
    marketerName;
    productsEnabled;
    webhookEnabled;
    createdAt;
};
exports.CustomPlatformModel = CustomPlatformModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformModel.prototype, "baseUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.Locale),
    __metadata("design:type", String)
], CustomPlatformModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(() => [CustomPlatformHeaderModel]),
    __metadata("design:type", Array)
], CustomPlatformModel.prototype, "headers", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformModel.prototype, "marketerId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformModel.prototype, "marketerName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], CustomPlatformModel.prototype, "productsEnabled", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], CustomPlatformModel.prototype, "webhookEnabled", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], CustomPlatformModel.prototype, "createdAt", void 0);
exports.CustomPlatformModel = CustomPlatformModel = __decorate([
    (0, graphql_1.ObjectType)('CustomPlatform')
], CustomPlatformModel);
let CustomPlatformFeedModel = class CustomPlatformFeedModel {
    id;
    platformId;
    kind;
    method;
    path;
    url;
    mappingJson;
    enabled;
    tested;
    testedAt;
    lastRunAt;
    lastRunOk;
};
exports.CustomPlatformFeedModel = CustomPlatformFeedModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformFeedModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformFeedModel.prototype, "platformId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformFeedModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformFeedModel.prototype, "method", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformFeedModel.prototype, "path", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformFeedModel.prototype, "url", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformFeedModel.prototype, "mappingJson", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], CustomPlatformFeedModel.prototype, "enabled", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], CustomPlatformFeedModel.prototype, "tested", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformFeedModel.prototype, "testedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformFeedModel.prototype, "lastRunAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformFeedModel.prototype, "lastRunOk", void 0);
exports.CustomPlatformFeedModel = CustomPlatformFeedModel = __decorate([
    (0, graphql_1.ObjectType)('CustomPlatformFeed')
], CustomPlatformFeedModel);
let CustomPlatformRunModel = class CustomPlatformRunModel {
    id;
    trigger;
    productCount;
    skuCount;
    payloadBytes;
    attempts;
    httpStatus;
    ok;
    durationMs;
    responseExcerpt;
    hasPayload;
    error;
    createdAt;
};
exports.CustomPlatformRunModel = CustomPlatformRunModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformRunModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformRunModel.prototype, "trigger", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformRunModel.prototype, "productCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformRunModel.prototype, "skuCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformRunModel.prototype, "payloadBytes", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformRunModel.prototype, "attempts", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformRunModel.prototype, "httpStatus", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], CustomPlatformRunModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformRunModel.prototype, "durationMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformRunModel.prototype, "responseExcerpt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Boolean),
    __metadata("design:type", Boolean)
], CustomPlatformRunModel.prototype, "hasPayload", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformRunModel.prototype, "error", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], CustomPlatformRunModel.prototype, "createdAt", void 0);
exports.CustomPlatformRunModel = CustomPlatformRunModel = __decorate([
    (0, graphql_1.ObjectType)('CustomPlatformRun')
], CustomPlatformRunModel);
let CustomPlatformPreviewModel = class CustomPlatformPreviewModel {
    productJson;
    bodyJson;
};
exports.CustomPlatformPreviewModel = CustomPlatformPreviewModel;
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformPreviewModel.prototype, "productJson", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformPreviewModel.prototype, "bodyJson", void 0);
exports.CustomPlatformPreviewModel = CustomPlatformPreviewModel = __decorate([
    (0, graphql_1.ObjectType)('CustomPlatformPreview')
], CustomPlatformPreviewModel);
let CustomPlatformTestResultModel = class CustomPlatformTestResultModel {
    run;
    feed;
};
exports.CustomPlatformTestResultModel = CustomPlatformTestResultModel;
__decorate([
    (0, graphql_1.Field)(() => CustomPlatformRunModel),
    __metadata("design:type", CustomPlatformRunModel)
], CustomPlatformTestResultModel.prototype, "run", void 0);
__decorate([
    (0, graphql_1.Field)(() => CustomPlatformFeedModel),
    __metadata("design:type", CustomPlatformFeedModel)
], CustomPlatformTestResultModel.prototype, "feed", void 0);
exports.CustomPlatformTestResultModel = CustomPlatformTestResultModel = __decorate([
    (0, graphql_1.ObjectType)('CustomPlatformTestResult')
], CustomPlatformTestResultModel);
let CustomPlatformHeaderInput = class CustomPlatformHeaderInput {
    key;
    value;
};
exports.CustomPlatformHeaderInput = CustomPlatformHeaderInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], CustomPlatformHeaderInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    __metadata("design:type", String)
], CustomPlatformHeaderInput.prototype, "value", void 0);
exports.CustomPlatformHeaderInput = CustomPlatformHeaderInput = __decorate([
    (0, graphql_1.InputType)('CustomPlatformHeaderInput')
], CustomPlatformHeaderInput);
let CustomPlatformInput = class CustomPlatformInput {
    id;
    name;
    baseUrl;
    locale;
    marketerId;
    headers;
};
exports.CustomPlatformInput = CustomPlatformInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CustomPlatformInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CustomPlatformInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], CustomPlatformInput.prototype, "baseUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.Locale),
    (0, class_validator_1.IsIn)(Object.values(catalog_models_1.Locale)),
    __metadata("design:type", String)
], CustomPlatformInput.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(18),
    __metadata("design:type", String)
], CustomPlatformInput.prototype, "marketerId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [CustomPlatformHeaderInput]),
    (0, class_validator_1.ArrayMaxSize)(10),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => CustomPlatformHeaderInput),
    __metadata("design:type", Array)
], CustomPlatformInput.prototype, "headers", void 0);
exports.CustomPlatformInput = CustomPlatformInput = __decorate([
    (0, graphql_1.InputType)('CustomPlatformInput')
], CustomPlatformInput);
let CustomPlatformFeedInput = class CustomPlatformFeedInput {
    platformId;
    method;
    path;
    mappingJson;
};
exports.CustomPlatformFeedInput = CustomPlatformFeedInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CustomPlatformFeedInput.prototype, "platformId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsIn)(['POST', 'PUT', 'PATCH']),
    __metadata("design:type", String)
], CustomPlatformFeedInput.prototype, "method", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], CustomPlatformFeedInput.prototype, "path", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(5000),
    __metadata("design:type", String)
], CustomPlatformFeedInput.prototype, "mappingJson", void 0);
exports.CustomPlatformFeedInput = CustomPlatformFeedInput = __decorate([
    (0, graphql_1.InputType)('CustomPlatformFeedInput')
], CustomPlatformFeedInput);
let CustomPlatformHookModel = class CustomPlatformHookModel {
    platformId;
    marketerId;
    method;
    path;
    url;
    enabled;
    tested;
    testedAt;
    pending;
    dead;
    sampleJson;
};
exports.CustomPlatformHookModel = CustomPlatformHookModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformHookModel.prototype, "platformId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformHookModel.prototype, "marketerId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformHookModel.prototype, "method", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformHookModel.prototype, "path", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformHookModel.prototype, "url", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], CustomPlatformHookModel.prototype, "enabled", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], CustomPlatformHookModel.prototype, "tested", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformHookModel.prototype, "testedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformHookModel.prototype, "pending", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformHookModel.prototype, "dead", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformHookModel.prototype, "sampleJson", void 0);
exports.CustomPlatformHookModel = CustomPlatformHookModel = __decorate([
    (0, graphql_1.ObjectType)('CustomPlatformHook')
], CustomPlatformHookModel);
let CustomPlatformHookTestModel = class CustomPlatformHookTestModel {
    hook;
    ok;
    httpStatus;
    durationMs;
    responseExcerpt;
    error;
};
exports.CustomPlatformHookTestModel = CustomPlatformHookTestModel;
__decorate([
    (0, graphql_1.Field)(() => CustomPlatformHookModel),
    __metadata("design:type", CustomPlatformHookModel)
], CustomPlatformHookTestModel.prototype, "hook", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], CustomPlatformHookTestModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformHookTestModel.prototype, "httpStatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformHookTestModel.prototype, "durationMs", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformHookTestModel.prototype, "responseExcerpt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformHookTestModel.prototype, "error", void 0);
exports.CustomPlatformHookTestModel = CustomPlatformHookTestModel = __decorate([
    (0, graphql_1.ObjectType)('CustomPlatformHookTest')
], CustomPlatformHookTestModel);
let CustomPlatformDeliveryModel = class CustomPlatformDeliveryModel {
    id;
    orderId;
    statusFrom;
    status;
    state;
    attempts;
    httpStatus;
    error;
    payloadJson;
    createdAt;
};
exports.CustomPlatformDeliveryModel = CustomPlatformDeliveryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformDeliveryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformDeliveryModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformDeliveryModel.prototype, "statusFrom", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformDeliveryModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CustomPlatformDeliveryModel.prototype, "state", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CustomPlatformDeliveryModel.prototype, "attempts", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformDeliveryModel.prototype, "httpStatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformDeliveryModel.prototype, "error", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], CustomPlatformDeliveryModel.prototype, "payloadJson", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], CustomPlatformDeliveryModel.prototype, "createdAt", void 0);
exports.CustomPlatformDeliveryModel = CustomPlatformDeliveryModel = __decorate([
    (0, graphql_1.ObjectType)('CustomPlatformDelivery')
], CustomPlatformDeliveryModel);
let CustomPlatformHookInput = class CustomPlatformHookInput {
    platformId;
    method;
    path;
};
exports.CustomPlatformHookInput = CustomPlatformHookInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CustomPlatformHookInput.prototype, "platformId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsIn)(['POST', 'PUT', 'PATCH']),
    __metadata("design:type", String)
], CustomPlatformHookInput.prototype, "method", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], CustomPlatformHookInput.prototype, "path", void 0);
exports.CustomPlatformHookInput = CustomPlatformHookInput = __decorate([
    (0, graphql_1.InputType)('CustomPlatformHookInput')
], CustomPlatformHookInput);
let CustomPlatformIdArgs = class CustomPlatformIdArgs {
    platformId;
};
exports.CustomPlatformIdArgs = CustomPlatformIdArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CustomPlatformIdArgs.prototype, "platformId", void 0);
exports.CustomPlatformIdArgs = CustomPlatformIdArgs = __decorate([
    (0, graphql_1.ArgsType)()
], CustomPlatformIdArgs);
let CustomPlatformRunsArgs = class CustomPlatformRunsArgs extends CustomPlatformIdArgs {
    limit;
};
exports.CustomPlatformRunsArgs = CustomPlatformRunsArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(200),
    __metadata("design:type", Number)
], CustomPlatformRunsArgs.prototype, "limit", void 0);
exports.CustomPlatformRunsArgs = CustomPlatformRunsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], CustomPlatformRunsArgs);
let CustomPlatformEnabledArgs = class CustomPlatformEnabledArgs extends CustomPlatformIdArgs {
    enabled;
};
exports.CustomPlatformEnabledArgs = CustomPlatformEnabledArgs;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CustomPlatformEnabledArgs.prototype, "enabled", void 0);
exports.CustomPlatformEnabledArgs = CustomPlatformEnabledArgs = __decorate([
    (0, graphql_1.ArgsType)()
], CustomPlatformEnabledArgs);
//# sourceMappingURL=custom-platform.models.js.map