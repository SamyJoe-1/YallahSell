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
exports.ToggleIntegrationInput = exports.SkuPickerArgs = exports.SaveIntegrationInput = exports.MappingInputGql = exports.MappingLineInput = exports.IntegrationListArgs = exports.SheetResetResultModel = exports.SheetResetInfoModel = exports.SheetResetSampleCellModel = exports.SheetRetryResultModel = exports.SheetFetchResultModel = exports.SheetHeadersModel = exports.TestResultModel = exports.SheetCheckModel = exports.IntegrationSecretModel = exports.ListenStateModel = exports.IntegrationSigningSecretModel = exports.IntegrationDetailModel = exports.IntegrationPageModel = exports.IntegrationModel = exports.IntegrationFeeProfileOptionModel = exports.IntegrationSkuModel = exports.MappingModel = exports.MappingLineModel = exports.IntegrationTargetModel = exports.IntegrationState = exports.IntegrationMarket = exports.IntegrationTypeGql = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const admin_models_1 = require("../admin/admin.models");
var IntegrationTypeGql;
(function (IntegrationTypeGql) {
    IntegrationTypeGql["google_sheet"] = "google_sheet";
    IntegrationTypeGql["shopify"] = "shopify";
    IntegrationTypeGql["easy_order"] = "easy_order";
    IntegrationTypeGql["custom"] = "custom";
    IntegrationTypeGql["salla"] = "salla";
    IntegrationTypeGql["lightfunnels"] = "lightfunnels";
})(IntegrationTypeGql || (exports.IntegrationTypeGql = IntegrationTypeGql = {}));
(0, graphql_1.registerEnumType)(IntegrationTypeGql, {
    name: 'IntegrationType',
    description: 'Which external platform a connection talks to.',
});
var IntegrationMarket;
(function (IntegrationMarket) {
    IntegrationMarket["dropshipping"] = "dropshipping";
    IntegrationMarket["wholesale"] = "wholesale";
})(IntegrationMarket || (exports.IntegrationMarket = IntegrationMarket = {}));
(0, graphql_1.registerEnumType)(IntegrationMarket, {
    name: 'IntegrationMarket',
    description: 'dropshipping = our stock. wholesale = the merchant’s own stock.',
});
var IntegrationState;
(function (IntegrationState) {
    IntegrationState["pending"] = "pending";
    IntegrationState["live"] = "live";
    IntegrationState["paused"] = "paused";
    IntegrationState["disabled"] = "disabled";
})(IntegrationState || (exports.IntegrationState = IntegrationState = {}));
(0, graphql_1.registerEnumType)(IntegrationState, { name: 'IntegrationState' });
let IntegrationTargetModel = class IntegrationTargetModel {
    storeName;
    storefrontUrl;
    shopDomain;
    sallaMerchantId;
    hasWebhookSecret;
    hasAppSecret;
    hasSigningSecret;
    googleAccountId;
    googleAccountEmail;
    spreadsheetId;
    sheetName;
    spreadsheetTitle;
    hasRefreshToken;
    lastRowImported;
    lastSyncedAt;
};
exports.IntegrationTargetModel = IntegrationTargetModel;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationTargetModel.prototype, "storeName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationTargetModel.prototype, "storefrontUrl", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationTargetModel.prototype, "shopDomain", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationTargetModel.prototype, "sallaMerchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    __metadata("design:type", Boolean)
], IntegrationTargetModel.prototype, "hasWebhookSecret", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    __metadata("design:type", Boolean)
], IntegrationTargetModel.prototype, "hasAppSecret", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    __metadata("design:type", Boolean)
], IntegrationTargetModel.prototype, "hasSigningSecret", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", String)
], IntegrationTargetModel.prototype, "googleAccountId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationTargetModel.prototype, "googleAccountEmail", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationTargetModel.prototype, "spreadsheetId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationTargetModel.prototype, "sheetName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationTargetModel.prototype, "spreadsheetTitle", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    __metadata("design:type", Boolean)
], IntegrationTargetModel.prototype, "hasRefreshToken", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    __metadata("design:type", Number)
], IntegrationTargetModel.prototype, "lastRowImported", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationTargetModel.prototype, "lastSyncedAt", void 0);
exports.IntegrationTargetModel = IntegrationTargetModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationTarget')
], IntegrationTargetModel);
let MappingLineModel = class MappingLineModel {
    key;
    labelKey;
    requirement;
    hint;
    parameter;
};
exports.MappingLineModel = MappingLineModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MappingLineModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MappingLineModel.prototype, "labelKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MappingLineModel.prototype, "requirement", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MappingLineModel.prototype, "hint", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: '' }),
    __metadata("design:type", String)
], MappingLineModel.prototype, "parameter", void 0);
exports.MappingLineModel = MappingLineModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationMappingLine')
], MappingLineModel);
let MappingModel = class MappingModel {
    fields;
    products;
    extras;
};
exports.MappingModel = MappingModel;
__decorate([
    (0, graphql_1.Field)(() => [MappingLineModel]),
    __metadata("design:type", Array)
], MappingModel.prototype, "fields", void 0);
__decorate([
    (0, graphql_1.Field)(() => [MappingLineModel]),
    __metadata("design:type", Array)
], MappingModel.prototype, "products", void 0);
__decorate([
    (0, graphql_1.Field)(() => [MappingLineModel]),
    __metadata("design:type", Array)
], MappingModel.prototype, "extras", void 0);
exports.MappingModel = MappingModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationMapping')
], MappingModel);
let IntegrationSkuModel = class IntegrationSkuModel {
    skuId;
    code;
    productId;
    productTitle;
    thumbnail;
    varietyLabel;
    stock;
    traderPrice;
    active;
};
exports.IntegrationSkuModel = IntegrationSkuModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], IntegrationSkuModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntegrationSkuModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntegrationSkuModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntegrationSkuModel.prototype, "productTitle", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationSkuModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: '' }),
    __metadata("design:type", String)
], IntegrationSkuModel.prototype, "varietyLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntegrationSkuModel.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationSkuModel.prototype, "traderPrice", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], IntegrationSkuModel.prototype, "active", void 0);
exports.IntegrationSkuModel = IntegrationSkuModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationSku')
], IntegrationSkuModel);
let IntegrationFeeProfileOptionModel = class IntegrationFeeProfileOptionModel {
    id;
    name;
    operation;
    public;
};
exports.IntegrationFeeProfileOptionModel = IntegrationFeeProfileOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], IntegrationFeeProfileOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntegrationFeeProfileOptionModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntegrationFeeProfileOptionModel.prototype, "operation", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], IntegrationFeeProfileOptionModel.prototype, "public", void 0);
exports.IntegrationFeeProfileOptionModel = IntegrationFeeProfileOptionModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationFeeProfileOption')
], IntegrationFeeProfileOptionModel);
let IntegrationModel = class IntegrationModel {
    id;
    label;
    type;
    market;
    state;
    status;
    countryId;
    countryName;
    countryCode;
    flagSvg;
    userId;
    userName;
    target;
    feeProfileId;
    webhookPath;
    secretRotatedAt;
    productCount;
    failedCount;
    ordersCreated48h;
    ordersReceived;
    lastReceivedAt;
    verifiedAt;
    blockedAt;
    blockedReason;
    createdAt;
    updatedAt;
};
exports.IntegrationModel = IntegrationModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], IntegrationModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], IntegrationModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntegrationTypeGql),
    __metadata("design:type", String)
], IntegrationModel.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntegrationMarket),
    __metadata("design:type", String)
], IntegrationModel.prototype, "market", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntegrationState),
    __metadata("design:type", String)
], IntegrationModel.prototype, "state", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], IntegrationModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntegrationModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntegrationModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntegrationModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], IntegrationModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationModel.prototype, "userName", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntegrationTargetModel),
    __metadata("design:type", IntegrationTargetModel)
], IntegrationModel.prototype, "target", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntegrationModel.prototype, "feeProfileId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationModel.prototype, "webhookPath", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationModel.prototype, "secretRotatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntegrationModel.prototype, "productCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntegrationModel.prototype, "failedCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntegrationModel.prototype, "ordersCreated48h", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], IntegrationModel.prototype, "ordersReceived", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationModel.prototype, "lastReceivedAt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationModel.prototype, "verifiedAt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationModel.prototype, "blockedAt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationModel.prototype, "blockedReason", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntegrationModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], IntegrationModel.prototype, "updatedAt", void 0);
exports.IntegrationModel = IntegrationModel = __decorate([
    (0, graphql_1.ObjectType)('Integration')
], IntegrationModel);
let IntegrationPageModel = class IntegrationPageModel {
    rows;
    pageInfo;
};
exports.IntegrationPageModel = IntegrationPageModel;
__decorate([
    (0, graphql_1.Field)(() => [IntegrationModel]),
    __metadata("design:type", Array)
], IntegrationPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], IntegrationPageModel.prototype, "pageInfo", void 0);
exports.IntegrationPageModel = IntegrationPageModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationPage')
], IntegrationPageModel);
let IntegrationDetailModel = class IntegrationDetailModel {
    integration;
    mapping;
    products;
};
exports.IntegrationDetailModel = IntegrationDetailModel;
__decorate([
    (0, graphql_1.Field)(() => IntegrationModel),
    __metadata("design:type", IntegrationModel)
], IntegrationDetailModel.prototype, "integration", void 0);
__decorate([
    (0, graphql_1.Field)(() => MappingModel, { nullable: true }),
    __metadata("design:type", MappingModel)
], IntegrationDetailModel.prototype, "mapping", void 0);
__decorate([
    (0, graphql_1.Field)(() => [IntegrationSkuModel]),
    __metadata("design:type", Array)
], IntegrationDetailModel.prototype, "products", void 0);
exports.IntegrationDetailModel = IntegrationDetailModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationDetail')
], IntegrationDetailModel);
let IntegrationSigningSecretModel = class IntegrationSigningSecretModel {
    id;
    signingSecret;
};
exports.IntegrationSigningSecretModel = IntegrationSigningSecretModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], IntegrationSigningSecretModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntegrationSigningSecretModel.prototype, "signingSecret", void 0);
exports.IntegrationSigningSecretModel = IntegrationSigningSecretModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationSigningSecret')
], IntegrationSigningSecretModel);
let ListenStateModel = class ListenStateModel {
    state;
    secondsLeft;
    error;
};
exports.ListenStateModel = ListenStateModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ListenStateModel.prototype, "state", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ListenStateModel.prototype, "secondsLeft", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ListenStateModel.prototype, "error", void 0);
exports.ListenStateModel = ListenStateModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationListenState')
], ListenStateModel);
let IntegrationSecretModel = class IntegrationSecretModel {
    id;
    webhookUrl;
};
exports.IntegrationSecretModel = IntegrationSecretModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], IntegrationSecretModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], IntegrationSecretModel.prototype, "webhookUrl", void 0);
exports.IntegrationSecretModel = IntegrationSecretModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationSecret')
], IntegrationSecretModel);
let SheetCheckModel = class SheetCheckModel {
    id;
    label;
    status;
    detail;
    critical;
};
exports.SheetCheckModel = SheetCheckModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SheetCheckModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SheetCheckModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SheetCheckModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SheetCheckModel.prototype, "detail", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    __metadata("design:type", Boolean)
], SheetCheckModel.prototype, "critical", void 0);
exports.SheetCheckModel = SheetCheckModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationSheetCheck')
], SheetCheckModel);
let TestResultModel = class TestResultModel {
    ok;
    message;
    shopDomain;
    activated;
    rowsSeen;
    headers;
    missingColumns;
    checks;
    verified;
    writerMode;
};
exports.TestResultModel = TestResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], TestResultModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], TestResultModel.prototype, "message", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], TestResultModel.prototype, "shopDomain", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    __metadata("design:type", Boolean)
], TestResultModel.prototype, "activated", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Number)
], TestResultModel.prototype, "rowsSeen", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    __metadata("design:type", Array)
], TestResultModel.prototype, "headers", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    __metadata("design:type", Array)
], TestResultModel.prototype, "missingColumns", void 0);
__decorate([
    (0, graphql_1.Field)(() => [SheetCheckModel], { nullable: true }),
    __metadata("design:type", Array)
], TestResultModel.prototype, "checks", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", Boolean)
], TestResultModel.prototype, "verified", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], TestResultModel.prototype, "writerMode", void 0);
exports.TestResultModel = TestResultModel = __decorate([
    (0, graphql_1.ObjectType)('IntegrationTestResult')
], TestResultModel);
let SheetHeadersModel = class SheetHeadersModel {
    headers;
    dataRows;
};
exports.SheetHeadersModel = SheetHeadersModel;
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], SheetHeadersModel.prototype, "headers", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SheetHeadersModel.prototype, "dataRows", void 0);
exports.SheetHeadersModel = SheetHeadersModel = __decorate([
    (0, graphql_1.ObjectType)('SheetHeaders')
], SheetHeadersModel);
let SheetFetchResultModel = class SheetFetchResultModel {
    ok;
    message;
    scanned;
    enqueued;
    duplicates;
    skippedCount;
};
exports.SheetFetchResultModel = SheetFetchResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], SheetFetchResultModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SheetFetchResultModel.prototype, "message", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SheetFetchResultModel.prototype, "scanned", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SheetFetchResultModel.prototype, "enqueued", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SheetFetchResultModel.prototype, "duplicates", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SheetFetchResultModel.prototype, "skippedCount", void 0);
exports.SheetFetchResultModel = SheetFetchResultModel = __decorate([
    (0, graphql_1.ObjectType)('SheetFetchResult')
], SheetFetchResultModel);
let SheetRetryResultModel = class SheetRetryResultModel {
    cleared;
    message;
};
exports.SheetRetryResultModel = SheetRetryResultModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SheetRetryResultModel.prototype, "cleared", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SheetRetryResultModel.prototype, "message", void 0);
exports.SheetRetryResultModel = SheetRetryResultModel = __decorate([
    (0, graphql_1.ObjectType)('SheetRetryResult')
], SheetRetryResultModel);
let SheetResetSampleCellModel = class SheetResetSampleCellModel {
    header;
    value;
};
exports.SheetResetSampleCellModel = SheetResetSampleCellModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SheetResetSampleCellModel.prototype, "header", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SheetResetSampleCellModel.prototype, "value", void 0);
exports.SheetResetSampleCellModel = SheetResetSampleCellModel = __decorate([
    (0, graphql_1.ObjectType)('SheetResetSampleCell')
], SheetResetSampleCellModel);
let SheetResetInfoModel = class SheetResetInfoModel {
    cursor;
    sheetLastRow;
    lastRowCapped;
    sample;
    note;
};
exports.SheetResetInfoModel = SheetResetInfoModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SheetResetInfoModel.prototype, "cursor", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], SheetResetInfoModel.prototype, "sheetLastRow", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], SheetResetInfoModel.prototype, "lastRowCapped", void 0);
__decorate([
    (0, graphql_1.Field)(() => [SheetResetSampleCellModel]),
    __metadata("design:type", Array)
], SheetResetInfoModel.prototype, "sample", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], SheetResetInfoModel.prototype, "note", void 0);
exports.SheetResetInfoModel = SheetResetInfoModel = __decorate([
    (0, graphql_1.ObjectType)('SheetResetInfo')
], SheetResetInfoModel);
let SheetResetResultModel = class SheetResetResultModel {
    ok;
    message;
    cursor;
};
exports.SheetResetResultModel = SheetResetResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], SheetResetResultModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SheetResetResultModel.prototype, "message", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SheetResetResultModel.prototype, "cursor", void 0);
exports.SheetResetResultModel = SheetResetResultModel = __decorate([
    (0, graphql_1.ObjectType)('SheetResetResult')
], SheetResetResultModel);
let IntegrationListArgs = class IntegrationListArgs {
    page = 1;
    perPage = 25;
    search;
    type;
    market;
    state;
    countryId;
    sort;
    dir;
    userId;
};
exports.IntegrationListArgs = IntegrationListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10_000),
    __metadata("design:type", Number)
], IntegrationListArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], IntegrationListArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], IntegrationListArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntegrationTypeGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(IntegrationTypeGql),
    __metadata("design:type", String)
], IntegrationListArgs.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntegrationMarket, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(IntegrationMarket),
    __metadata("design:type", String)
], IntegrationListArgs.prototype, "market", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntegrationState, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(IntegrationState),
    __metadata("design:type", String)
], IntegrationListArgs.prototype, "state", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], IntegrationListArgs.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], IntegrationListArgs.prototype, "sort", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(4),
    __metadata("design:type", String)
], IntegrationListArgs.prototype, "dir", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], IntegrationListArgs.prototype, "userId", void 0);
exports.IntegrationListArgs = IntegrationListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], IntegrationListArgs);
let MappingLineInput = class MappingLineInput {
    key;
    parameter;
};
exports.MappingLineInput = MappingLineInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], MappingLineInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: '' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], MappingLineInput.prototype, "parameter", void 0);
exports.MappingLineInput = MappingLineInput = __decorate([
    (0, graphql_1.InputType)()
], MappingLineInput);
let MappingInputGql = class MappingInputGql {
    fields;
    products;
    extras;
};
exports.MappingInputGql = MappingInputGql;
__decorate([
    (0, graphql_1.Field)(() => [MappingLineInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(64),
    __metadata("design:type", Array)
], MappingInputGql.prototype, "fields", void 0);
__decorate([
    (0, graphql_1.Field)(() => [MappingLineInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(16),
    __metadata("design:type", Array)
], MappingInputGql.prototype, "products", void 0);
__decorate([
    (0, graphql_1.Field)(() => [MappingLineInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(32),
    __metadata("design:type", Array)
], MappingInputGql.prototype, "extras", void 0);
exports.MappingInputGql = MappingInputGql = __decorate([
    (0, graphql_1.InputType)()
], MappingInputGql);
let SaveIntegrationInput = class SaveIntegrationInput {
    id;
    label;
    type;
    market;
    countryId;
    feeProfileId;
    userId;
    storeName;
    storefrontUrl;
    shopifyAppSecret;
    sallaWebhookSecret;
    sallaMerchantId;
    spreadsheetId;
    sheetName;
    googleAccountId;
    mapping;
    skuIds;
};
exports.SaveIntegrationInput = SaveIntegrationInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntegrationTypeGql),
    (0, class_validator_1.IsEnum)(IntegrationTypeGql),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntegrationMarket, {
        defaultValue: IntegrationMarket.dropshipping,
    }),
    (0, class_validator_1.IsEnum)(IntegrationMarket),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "market", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], SaveIntegrationInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], SaveIntegrationInput.prototype, "feeProfileId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "storeName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(512),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "storefrontUrl", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "shopifyAppSecret", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "sallaWebhookSecret", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(18),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "sallaMerchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(128),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "spreadsheetId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "sheetName", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], SaveIntegrationInput.prototype, "googleAccountId", void 0);
__decorate([
    (0, graphql_1.Field)(() => MappingInputGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", MappingInputGql)
], SaveIntegrationInput.prototype, "mapping", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(5_000),
    __metadata("design:type", Array)
], SaveIntegrationInput.prototype, "skuIds", void 0);
exports.SaveIntegrationInput = SaveIntegrationInput = __decorate([
    (0, graphql_1.InputType)()
], SaveIntegrationInput);
let SkuPickerArgs = class SkuPickerArgs {
    countryId;
    market;
    search;
    userId;
    limit = 50;
};
exports.SkuPickerArgs = SkuPickerArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], SkuPickerArgs.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => IntegrationMarket),
    (0, class_validator_1.IsEnum)(IntegrationMarket),
    __metadata("design:type", String)
], SkuPickerArgs.prototype, "market", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], SkuPickerArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SkuPickerArgs.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 50 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(200),
    __metadata("design:type", Number)
], SkuPickerArgs.prototype, "limit", void 0);
exports.SkuPickerArgs = SkuPickerArgs = __decorate([
    (0, graphql_1.ArgsType)()
], SkuPickerArgs);
let ToggleIntegrationInput = class ToggleIntegrationInput {
    id;
    status;
};
exports.ToggleIntegrationInput = ToggleIntegrationInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ToggleIntegrationInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ToggleIntegrationInput.prototype, "status", void 0);
exports.ToggleIntegrationInput = ToggleIntegrationInput = __decorate([
    (0, graphql_1.InputType)()
], ToggleIntegrationInput);
//# sourceMappingURL=integrations.models.js.map