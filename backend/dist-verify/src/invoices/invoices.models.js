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
exports.BankAccountInput = exports.EditInvoicePaymentInput = exports.DecideInvoicePaymentInput = exports.RequestInvoicePaymentInput = exports.RecordInvoicePaymentInput = exports.BankAccountListArgs = exports.InvoicePaymentListArgs = exports.InvoiceListArgs = exports.BankAccountPageModel = exports.InvoicePaymentPageModel = exports.MerchantInvoicePageModel = exports.BankAccountOptionModel = exports.BankAccountModel = exports.BankFieldInput = exports.BankFieldModel = exports.MyInvoiceModel = exports.MerchantInvoiceModel = exports.InvoicePaymentModel = exports.InvoiceDirectionGql = exports.InvoiceDecision = exports.InvoicePaymentSourceGql = exports.InvoicePaymentStatusGql = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const bank_fields_1 = require("./bank-fields");
const world_countries_1 = require("./world-countries");
const admin_args_1 = require("../admin/admin.args");
const admin_models_1 = require("../admin/admin.models");
var InvoicePaymentStatusGql;
(function (InvoicePaymentStatusGql) {
    InvoicePaymentStatusGql["pending"] = "pending";
    InvoicePaymentStatusGql["approved"] = "approved";
    InvoicePaymentStatusGql["rejected"] = "rejected";
})(InvoicePaymentStatusGql || (exports.InvoicePaymentStatusGql = InvoicePaymentStatusGql = {}));
(0, graphql_1.registerEnumType)(InvoicePaymentStatusGql, { name: 'InvoicePaymentStatus' });
var InvoicePaymentSourceGql;
(function (InvoicePaymentSourceGql) {
    InvoicePaymentSourceGql["admin"] = "admin";
    InvoicePaymentSourceGql["merchant"] = "merchant";
})(InvoicePaymentSourceGql || (exports.InvoicePaymentSourceGql = InvoicePaymentSourceGql = {}));
(0, graphql_1.registerEnumType)(InvoicePaymentSourceGql, { name: 'InvoicePaymentSource' });
var InvoiceDecision;
(function (InvoiceDecision) {
    InvoiceDecision["approve"] = "approve";
    InvoiceDecision["reject"] = "reject";
})(InvoiceDecision || (exports.InvoiceDecision = InvoiceDecision = {}));
(0, graphql_1.registerEnumType)(InvoiceDecision, { name: 'InvoiceDecision' });
var InvoiceDirectionGql;
(function (InvoiceDirectionGql) {
    InvoiceDirectionGql["invoice"] = "invoice";
    InvoiceDirectionGql["withdrawal"] = "withdrawal";
})(InvoiceDirectionGql || (exports.InvoiceDirectionGql = InvoiceDirectionGql = {}));
(0, graphql_1.registerEnumType)(InvoiceDirectionGql, { name: 'InvoiceDirection' });
let InvoicePaymentModel = class InvoicePaymentModel {
    id;
    userId;
    userLabel;
    direction;
    bankAccountId;
    bankLabel;
    amountSrc;
    currencyCode;
    amountBase;
    proofUrl;
    status;
    source;
    note;
    decidedByLabel;
    decidedAt;
    createdAt;
};
exports.InvoicePaymentModel = InvoicePaymentModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], InvoicePaymentModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], InvoicePaymentModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], InvoicePaymentModel.prototype, "userLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => InvoiceDirectionGql),
    __metadata("design:type", String)
], InvoicePaymentModel.prototype, "direction", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], InvoicePaymentModel.prototype, "bankAccountId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], InvoicePaymentModel.prototype, "bankLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InvoicePaymentModel.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InvoicePaymentModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], InvoicePaymentModel.prototype, "amountBase", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], InvoicePaymentModel.prototype, "proofUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => InvoicePaymentStatusGql),
    __metadata("design:type", String)
], InvoicePaymentModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => InvoicePaymentSourceGql),
    __metadata("design:type", String)
], InvoicePaymentModel.prototype, "source", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], InvoicePaymentModel.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], InvoicePaymentModel.prototype, "decidedByLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], InvoicePaymentModel.prototype, "decidedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], InvoicePaymentModel.prototype, "createdAt", void 0);
exports.InvoicePaymentModel = InvoicePaymentModel = __decorate([
    (0, graphql_1.ObjectType)()
], InvoicePaymentModel);
let MerchantInvoiceModel = class MerchantInvoiceModel {
    userId;
    userLabel;
    direction;
    bankAccountId;
    bankLabel;
    amountSrc;
    currencyCode;
    amountBase;
    balanceBase;
    openRequest;
};
exports.MerchantInvoiceModel = MerchantInvoiceModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], MerchantInvoiceModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], MerchantInvoiceModel.prototype, "userLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => InvoiceDirectionGql),
    __metadata("design:type", String)
], MerchantInvoiceModel.prototype, "direction", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], MerchantInvoiceModel.prototype, "bankAccountId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], MerchantInvoiceModel.prototype, "bankLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MerchantInvoiceModel.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MerchantInvoiceModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MerchantInvoiceModel.prototype, "amountBase", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MerchantInvoiceModel.prototype, "balanceBase", void 0);
__decorate([
    (0, graphql_1.Field)(() => InvoicePaymentModel, { nullable: true }),
    __metadata("design:type", Object)
], MerchantInvoiceModel.prototype, "openRequest", void 0);
exports.MerchantInvoiceModel = MerchantInvoiceModel = __decorate([
    (0, graphql_1.ObjectType)()
], MerchantInvoiceModel);
let MyInvoiceModel = class MyInvoiceModel {
    direction;
    amountSrc;
    currencyCode;
    amountBase;
    blendedRate;
    openRequest;
};
exports.MyInvoiceModel = MyInvoiceModel;
__decorate([
    (0, graphql_1.Field)(() => InvoiceDirectionGql),
    __metadata("design:type", String)
], MyInvoiceModel.prototype, "direction", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MyInvoiceModel.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MyInvoiceModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MyInvoiceModel.prototype, "amountBase", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], MyInvoiceModel.prototype, "blendedRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => InvoicePaymentModel, { nullable: true }),
    __metadata("design:type", Object)
], MyInvoiceModel.prototype, "openRequest", void 0);
exports.MyInvoiceModel = MyInvoiceModel = __decorate([
    (0, graphql_1.ObjectType)()
], MyInvoiceModel);
let BankFieldModel = class BankFieldModel {
    key;
    value;
};
exports.BankFieldModel = BankFieldModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BankFieldModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BankFieldModel.prototype, "value", void 0);
exports.BankFieldModel = BankFieldModel = __decorate([
    (0, graphql_1.ObjectType)()
], BankFieldModel);
const trim = ({ value }) => typeof value === 'string' ? value.trim() : value;
let BankFieldInput = class BankFieldInput {
    key;
    value;
};
exports.BankFieldInput = BankFieldInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1, { message: 'Every detail needs a name.' }),
    (0, class_validator_1.MaxLength)(bank_fields_1.BANK_FIELD_KEY_MAX),
    __metadata("design:type", String)
], BankFieldInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_transformer_1.Transform)(trim),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1, { message: 'Every detail needs a value.' }),
    (0, class_validator_1.MaxLength)(bank_fields_1.BANK_FIELD_VALUE_MAX),
    __metadata("design:type", String)
], BankFieldInput.prototype, "value", void 0);
exports.BankFieldInput = BankFieldInput = __decorate([
    (0, graphql_1.InputType)()
], BankFieldInput);
let BankAccountModel = class BankAccountModel {
    id;
    userId;
    userLabel;
    bankName;
    fields;
    holderName;
    countryName;
    countryCode;
    isPrimary;
    createdAt;
};
exports.BankAccountModel = BankAccountModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], BankAccountModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], BankAccountModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BankAccountModel.prototype, "userLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BankAccountModel.prototype, "bankName", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BankFieldModel]),
    __metadata("design:type", Array)
], BankAccountModel.prototype, "fields", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BankAccountModel.prototype, "holderName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BankAccountModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BankAccountModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], BankAccountModel.prototype, "isPrimary", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], BankAccountModel.prototype, "createdAt", void 0);
exports.BankAccountModel = BankAccountModel = __decorate([
    (0, graphql_1.ObjectType)()
], BankAccountModel);
let BankAccountOptionModel = class BankAccountOptionModel {
    id;
    label;
    isPrimary;
};
exports.BankAccountOptionModel = BankAccountOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], BankAccountOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BankAccountOptionModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], BankAccountOptionModel.prototype, "isPrimary", void 0);
exports.BankAccountOptionModel = BankAccountOptionModel = __decorate([
    (0, graphql_1.ObjectType)()
], BankAccountOptionModel);
let MerchantInvoicePageModel = class MerchantInvoicePageModel {
    rows;
    pageInfo;
};
exports.MerchantInvoicePageModel = MerchantInvoicePageModel;
__decorate([
    (0, graphql_1.Field)(() => [MerchantInvoiceModel]),
    __metadata("design:type", Array)
], MerchantInvoicePageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], MerchantInvoicePageModel.prototype, "pageInfo", void 0);
exports.MerchantInvoicePageModel = MerchantInvoicePageModel = __decorate([
    (0, graphql_1.ObjectType)()
], MerchantInvoicePageModel);
let InvoicePaymentPageModel = class InvoicePaymentPageModel {
    rows;
    pageInfo;
};
exports.InvoicePaymentPageModel = InvoicePaymentPageModel;
__decorate([
    (0, graphql_1.Field)(() => [InvoicePaymentModel]),
    __metadata("design:type", Array)
], InvoicePaymentPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], InvoicePaymentPageModel.prototype, "pageInfo", void 0);
exports.InvoicePaymentPageModel = InvoicePaymentPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], InvoicePaymentPageModel);
let BankAccountPageModel = class BankAccountPageModel {
    rows;
    pageInfo;
};
exports.BankAccountPageModel = BankAccountPageModel;
__decorate([
    (0, graphql_1.Field)(() => [BankAccountModel]),
    __metadata("design:type", Array)
], BankAccountPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], BankAccountPageModel.prototype, "pageInfo", void 0);
exports.BankAccountPageModel = BankAccountPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], BankAccountPageModel);
let InvoiceListArgs = class InvoiceListArgs extends admin_args_1.AdminListArgs {
};
exports.InvoiceListArgs = InvoiceListArgs;
exports.InvoiceListArgs = InvoiceListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], InvoiceListArgs);
let InvoicePaymentListArgs = class InvoicePaymentListArgs extends admin_args_1.AdminListArgs {
    userId;
    status;
    direction;
};
exports.InvoicePaymentListArgs = InvoicePaymentListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], InvoicePaymentListArgs.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => InvoicePaymentStatusGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(Object.values(InvoicePaymentStatusGql)),
    __metadata("design:type", String)
], InvoicePaymentListArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => InvoiceDirectionGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(Object.values(InvoiceDirectionGql)),
    __metadata("design:type", String)
], InvoicePaymentListArgs.prototype, "direction", void 0);
exports.InvoicePaymentListArgs = InvoicePaymentListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], InvoicePaymentListArgs);
let BankAccountListArgs = class BankAccountListArgs extends admin_args_1.AdminListArgs {
    userId;
};
exports.BankAccountListArgs = BankAccountListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], BankAccountListArgs.prototype, "userId", void 0);
exports.BankAccountListArgs = BankAccountListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], BankAccountListArgs);
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
let RecordInvoicePaymentInput = class RecordInvoicePaymentInput {
    userId;
    amountSrc;
    bankAccountId;
    proofPath;
    note;
};
exports.RecordInvoicePaymentInput = RecordInvoicePaymentInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], RecordInvoicePaymentInput.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(MONEY, { message: 'amount must be like 1200.00' }),
    __metadata("design:type", String)
], RecordInvoicePaymentInput.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], RecordInvoicePaymentInput.prototype, "bankAccountId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], RecordInvoicePaymentInput.prototype, "proofPath", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], RecordInvoicePaymentInput.prototype, "note", void 0);
exports.RecordInvoicePaymentInput = RecordInvoicePaymentInput = __decorate([
    (0, graphql_1.InputType)()
], RecordInvoicePaymentInput);
let RequestInvoicePaymentInput = class RequestInvoicePaymentInput {
    amountSrc;
    bankAccountId;
    proofPath;
    note;
};
exports.RequestInvoicePaymentInput = RequestInvoicePaymentInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(MONEY, { message: 'amount must be like 1200.00' }),
    __metadata("design:type", String)
], RequestInvoicePaymentInput.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], RequestInvoicePaymentInput.prototype, "bankAccountId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", Object)
], RequestInvoicePaymentInput.prototype, "proofPath", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], RequestInvoicePaymentInput.prototype, "note", void 0);
exports.RequestInvoicePaymentInput = RequestInvoicePaymentInput = __decorate([
    (0, graphql_1.InputType)()
], RequestInvoicePaymentInput);
let DecideInvoicePaymentInput = class DecideInvoicePaymentInput {
    id;
    decision;
    note;
    proofPath;
};
exports.DecideInvoicePaymentInput = DecideInvoicePaymentInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], DecideInvoicePaymentInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => InvoiceDecision),
    (0, class_validator_1.IsIn)(Object.values(InvoiceDecision)),
    __metadata("design:type", String)
], DecideInvoicePaymentInput.prototype, "decision", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], DecideInvoicePaymentInput.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", Object)
], DecideInvoicePaymentInput.prototype, "proofPath", void 0);
exports.DecideInvoicePaymentInput = DecideInvoicePaymentInput = __decorate([
    (0, graphql_1.InputType)()
], DecideInvoicePaymentInput);
let EditInvoicePaymentInput = class EditInvoicePaymentInput {
    id;
    amountSrc;
    direction;
    bankAccountId;
    proofPath;
    note;
    reason;
};
exports.EditInvoicePaymentInput = EditInvoicePaymentInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], EditInvoicePaymentInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(MONEY, { message: 'amount must be like 1200.00' }),
    __metadata("design:type", String)
], EditInvoicePaymentInput.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['withdrawal', 'invoice']),
    __metadata("design:type", Object)
], EditInvoicePaymentInput.prototype, "direction", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", Object)
], EditInvoicePaymentInput.prototype, "bankAccountId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", Object)
], EditInvoicePaymentInput.prototype, "proofPath", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(400),
    __metadata("design:type", Object)
], EditInvoicePaymentInput.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], EditInvoicePaymentInput.prototype, "reason", void 0);
exports.EditInvoicePaymentInput = EditInvoicePaymentInput = __decorate([
    (0, graphql_1.InputType)()
], EditInvoicePaymentInput);
let BankAccountInput = class BankAccountInput {
    id;
    userId;
    bankName;
    fields;
    holderName;
    countryCode;
    isPrimary;
};
exports.BankAccountInput = BankAccountInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], BankAccountInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], BankAccountInput.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], BankAccountInput.prototype, "bankName", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BankFieldInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1, { message: 'Add at least one account detail.' }),
    (0, class_validator_1.ArrayMaxSize)(bank_fields_1.BANK_FIELDS_MAX),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => BankFieldInput),
    __metadata("design:type", Array)
], BankAccountInput.prototype, "fields", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], BankAccountInput.prototype, "holderName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)([...world_countries_1.WORLD_COUNTRIES.keys()]),
    __metadata("design:type", Object)
], BankAccountInput.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], BankAccountInput.prototype, "isPrimary", void 0);
exports.BankAccountInput = BankAccountInput = __decorate([
    (0, graphql_1.InputType)()
], BankAccountInput);
//# sourceMappingURL=invoices.models.js.map