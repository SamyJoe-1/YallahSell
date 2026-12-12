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
exports.SubmitSubscriptionPaymentInput = exports.DecideSubscriptionChargeInput = exports.SaveAgencySubscriptionInput = exports.AgencySubscriptionsArgs = exports.SubscriptionChargePage = exports.AgencySubscriptionPage = exports.AgencySubscriptionModel = exports.SubscriptionChargeModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const admin_models_1 = require("../admin/admin.models");
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT_RE = /^\d{1,12}(\.\d{1,2})?$/;
let SubscriptionChargeModel = class SubscriptionChargeModel {
    id;
    subscriptionId;
    periodFrom;
    periodTo;
    amountSrc;
    currencyCode;
    amountBase;
    status;
    payNote;
    proofPath;
    submittedAt;
    decisionNote;
    decidedAt;
};
exports.SubscriptionChargeModel = SubscriptionChargeModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], SubscriptionChargeModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], SubscriptionChargeModel.prototype, "subscriptionId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SubscriptionChargeModel.prototype, "periodFrom", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SubscriptionChargeModel.prototype, "periodTo", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SubscriptionChargeModel.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SubscriptionChargeModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SubscriptionChargeModel.prototype, "amountBase", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SubscriptionChargeModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], SubscriptionChargeModel.prototype, "payNote", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], SubscriptionChargeModel.prototype, "proofPath", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], SubscriptionChargeModel.prototype, "submittedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], SubscriptionChargeModel.prototype, "decisionNote", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], SubscriptionChargeModel.prototype, "decidedAt", void 0);
exports.SubscriptionChargeModel = SubscriptionChargeModel = __decorate([
    (0, graphql_1.ObjectType)()
], SubscriptionChargeModel);
let AgencySubscriptionModel = class AgencySubscriptionModel {
    id;
    agencyId;
    agencyLabel;
    label;
    period;
    amountSrc;
    currencyCode;
    countryId;
    amountBase;
    startsAt;
    expiresAt;
    status;
    daysLeft;
    expired;
    canPay;
    openCharge;
    closeNote;
};
exports.AgencySubscriptionModel = AgencySubscriptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AgencySubscriptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AgencySubscriptionModel.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AgencySubscriptionModel.prototype, "agencyLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencySubscriptionModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencySubscriptionModel.prototype, "period", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencySubscriptionModel.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencySubscriptionModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgencySubscriptionModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencySubscriptionModel.prototype, "amountBase", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencySubscriptionModel.prototype, "startsAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencySubscriptionModel.prototype, "expiresAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AgencySubscriptionModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AgencySubscriptionModel.prototype, "daysLeft", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AgencySubscriptionModel.prototype, "expired", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AgencySubscriptionModel.prototype, "canPay", void 0);
__decorate([
    (0, graphql_1.Field)(() => SubscriptionChargeModel, { nullable: true }),
    __metadata("design:type", Object)
], AgencySubscriptionModel.prototype, "openCharge", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AgencySubscriptionModel.prototype, "closeNote", void 0);
exports.AgencySubscriptionModel = AgencySubscriptionModel = __decorate([
    (0, graphql_1.ObjectType)()
], AgencySubscriptionModel);
let AgencySubscriptionPage = class AgencySubscriptionPage {
    rows;
    pageInfo;
};
exports.AgencySubscriptionPage = AgencySubscriptionPage;
__decorate([
    (0, graphql_1.Field)(() => [AgencySubscriptionModel]),
    __metadata("design:type", Array)
], AgencySubscriptionPage.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], AgencySubscriptionPage.prototype, "pageInfo", void 0);
exports.AgencySubscriptionPage = AgencySubscriptionPage = __decorate([
    (0, graphql_1.ObjectType)()
], AgencySubscriptionPage);
let SubscriptionChargePage = class SubscriptionChargePage {
    rows;
    total;
};
exports.SubscriptionChargePage = SubscriptionChargePage;
__decorate([
    (0, graphql_1.Field)(() => [SubscriptionChargeModel]),
    __metadata("design:type", Array)
], SubscriptionChargePage.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SubscriptionChargePage.prototype, "total", void 0);
exports.SubscriptionChargePage = SubscriptionChargePage = __decorate([
    (0, graphql_1.ObjectType)()
], SubscriptionChargePage);
let AgencySubscriptionsArgs = class AgencySubscriptionsArgs {
    page;
    perPage;
    agencyId;
    status;
    expiring;
    awaitingDecision;
};
exports.AgencySubscriptionsArgs = AgencySubscriptionsArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], AgencySubscriptionsArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], AgencySubscriptionsArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], AgencySubscriptionsArgs.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['active', 'closed']),
    __metadata("design:type", String)
], AgencySubscriptionsArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], AgencySubscriptionsArgs.prototype, "expiring", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Boolean)
], AgencySubscriptionsArgs.prototype, "awaitingDecision", void 0);
exports.AgencySubscriptionsArgs = AgencySubscriptionsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AgencySubscriptionsArgs);
let SaveAgencySubscriptionInput = class SaveAgencySubscriptionInput {
    id;
    agencyId;
    label;
    period;
    amountSrc;
    countryId;
    startsAt;
    expiresAt;
};
exports.SaveAgencySubscriptionInput = SaveAgencySubscriptionInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], SaveAgencySubscriptionInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], SaveAgencySubscriptionInput.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], SaveAgencySubscriptionInput.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsIn)(['monthly', 'yearly', 'manual']),
    __metadata("design:type", String)
], SaveAgencySubscriptionInput.prototype, "period", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(AMOUNT_RE, { message: 'Amount must be a positive number with up to 2 decimals.' }),
    __metadata("design:type", String)
], SaveAgencySubscriptionInput.prototype, "amountSrc", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], SaveAgencySubscriptionInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(YMD_RE),
    __metadata("design:type", String)
], SaveAgencySubscriptionInput.prototype, "startsAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(YMD_RE),
    __metadata("design:type", Object)
], SaveAgencySubscriptionInput.prototype, "expiresAt", void 0);
exports.SaveAgencySubscriptionInput = SaveAgencySubscriptionInput = __decorate([
    (0, graphql_1.InputType)()
], SaveAgencySubscriptionInput);
let DecideSubscriptionChargeInput = class DecideSubscriptionChargeInput {
    chargeId;
    approve;
    note;
    newExpiresAt;
};
exports.DecideSubscriptionChargeInput = DecideSubscriptionChargeInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], DecideSubscriptionChargeInput.prototype, "chargeId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], DecideSubscriptionChargeInput.prototype, "approve", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", Object)
], DecideSubscriptionChargeInput.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(YMD_RE),
    __metadata("design:type", Object)
], DecideSubscriptionChargeInput.prototype, "newExpiresAt", void 0);
exports.DecideSubscriptionChargeInput = DecideSubscriptionChargeInput = __decorate([
    (0, graphql_1.InputType)()
], DecideSubscriptionChargeInput);
let SubmitSubscriptionPaymentInput = class SubmitSubscriptionPaymentInput {
    note;
    proofPath;
};
exports.SubmitSubscriptionPaymentInput = SubmitSubscriptionPaymentInput;
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", Object)
], SubmitSubscriptionPaymentInput.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    (0, class_validator_1.Matches)(/^\/uploads\/invoice-proofs\/[A-Za-z0-9._-]+$/, { message: 'Invalid proof path.' }),
    __metadata("design:type", Object)
], SubmitSubscriptionPaymentInput.prototype, "proofPath", void 0);
exports.SubmitSubscriptionPaymentInput = SubmitSubscriptionPaymentInput = __decorate([
    (0, graphql_1.InputType)()
], SubmitSubscriptionPaymentInput);
//# sourceMappingURL=subscriptions.models.js.map