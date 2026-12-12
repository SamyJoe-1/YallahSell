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
exports.AbuseBlockArgs = exports.AbuseBlockListModel = exports.AbuseBlockModel = exports.BlockPhoneInput = exports.BlockedPhoneArgs = exports.BlockedPhoneListModel = exports.BlockedPhoneModel = exports.ABUSE_REASONS = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const admin_models_1 = require("../admin/admin.models");
exports.ABUSE_REASONS = [
    'phishing',
    'counterfeit',
    'scam',
    'illegal',
    'other',
];
let BlockedPhoneModel = class BlockedPhoneModel {
    id;
    merchantId;
    phone;
    reason;
    createdAt;
};
exports.BlockedPhoneModel = BlockedPhoneModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], BlockedPhoneModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlockedPhoneModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlockedPhoneModel.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlockedPhoneModel.prototype, "reason", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlockedPhoneModel.prototype, "createdAt", void 0);
exports.BlockedPhoneModel = BlockedPhoneModel = __decorate([
    (0, graphql_1.ObjectType)('BlockedPhone')
], BlockedPhoneModel);
let BlockedPhoneListModel = class BlockedPhoneListModel {
    rows;
    pageInfo;
};
exports.BlockedPhoneListModel = BlockedPhoneListModel;
__decorate([
    (0, graphql_1.Field)(() => [BlockedPhoneModel]),
    __metadata("design:type", Array)
], BlockedPhoneListModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], BlockedPhoneListModel.prototype, "pageInfo", void 0);
exports.BlockedPhoneListModel = BlockedPhoneListModel = __decorate([
    (0, graphql_1.ObjectType)('BlockedPhoneList')
], BlockedPhoneListModel);
let BlockedPhoneArgs = class BlockedPhoneArgs {
    merchantId;
    platform = false;
    search;
    page = 1;
    perPage = 25;
};
exports.BlockedPhoneArgs = BlockedPhoneArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], BlockedPhoneArgs.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], BlockedPhoneArgs.prototype, "platform", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], BlockedPhoneArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10_000),
    __metadata("design:type", Number)
], BlockedPhoneArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], BlockedPhoneArgs.prototype, "perPage", void 0);
exports.BlockedPhoneArgs = BlockedPhoneArgs = __decorate([
    (0, graphql_1.ArgsType)()
], BlockedPhoneArgs);
let BlockPhoneInput = class BlockPhoneInput {
    merchantId;
    platform = false;
    phoneCode;
    phone;
    reason;
};
exports.BlockPhoneInput = BlockPhoneInput;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], BlockPhoneInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], BlockPhoneInput.prototype, "platform", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(6),
    __metadata("design:type", String)
], BlockPhoneInput.prototype, "phoneCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(4),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], BlockPhoneInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], BlockPhoneInput.prototype, "reason", void 0);
exports.BlockPhoneInput = BlockPhoneInput = __decorate([
    (0, graphql_1.InputType)('BlockPhoneInput')
], BlockPhoneInput);
let AbuseBlockModel = class AbuseBlockModel {
    id;
    kind;
    value;
    mode;
    reason;
    strike;
    until;
    merchantId;
    createdAt;
};
exports.AbuseBlockModel = AbuseBlockModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AbuseBlockModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AbuseBlockModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AbuseBlockModel.prototype, "value", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AbuseBlockModel.prototype, "mode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AbuseBlockModel.prototype, "reason", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AbuseBlockModel.prototype, "strike", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AbuseBlockModel.prototype, "until", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AbuseBlockModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AbuseBlockModel.prototype, "createdAt", void 0);
exports.AbuseBlockModel = AbuseBlockModel = __decorate([
    (0, graphql_1.ObjectType)('AbuseBlock')
], AbuseBlockModel);
let AbuseBlockListModel = class AbuseBlockListModel {
    rows;
    pageInfo;
};
exports.AbuseBlockListModel = AbuseBlockListModel;
__decorate([
    (0, graphql_1.Field)(() => [AbuseBlockModel]),
    __metadata("design:type", Array)
], AbuseBlockListModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], AbuseBlockListModel.prototype, "pageInfo", void 0);
exports.AbuseBlockListModel = AbuseBlockListModel = __decorate([
    (0, graphql_1.ObjectType)('AbuseBlockList')
], AbuseBlockListModel);
let AbuseBlockArgs = class AbuseBlockArgs {
    merchantId;
    all = false;
    page = 1;
    perPage = 25;
};
exports.AbuseBlockArgs = AbuseBlockArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AbuseBlockArgs.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AbuseBlockArgs.prototype, "all", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10_000),
    __metadata("design:type", Number)
], AbuseBlockArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], AbuseBlockArgs.prototype, "perPage", void 0);
exports.AbuseBlockArgs = AbuseBlockArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AbuseBlockArgs);
//# sourceMappingURL=landing.safety.models.js.map