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
exports.SaveMarginProfileInput = exports.MarginProfileModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const AMOUNT_OR_BLANK = /^(\d+(\.\d{1,2})?)?$/;
let MarginProfileModel = class MarginProfileModel {
    id;
    countryId;
    merchantId;
    merchantLabel;
    agencyId;
    agencyLabel;
    countryName;
    countryCode;
    flagSvg;
    currencyCode;
    currencySymbol;
    merchantProfit;
    systemFee;
    autoUplift;
    floor;
    primaryMargin;
    operationFee;
    updatedAt;
};
exports.MarginProfileModel = MarginProfileModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], MarginProfileModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "merchantLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "agencyLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "merchantProfit", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "systemFee", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "autoUplift", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "floor", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "primaryMargin", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "operationFee", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MarginProfileModel.prototype, "updatedAt", void 0);
exports.MarginProfileModel = MarginProfileModel = __decorate([
    (0, graphql_1.ObjectType)('MarginProfile')
], MarginProfileModel);
let SaveMarginProfileInput = class SaveMarginProfileInput {
    id;
    countryId;
    merchantId;
    agencyId;
    merchantProfit;
    systemFee;
    autoUplift;
    primaryMargin;
};
exports.SaveMarginProfileInput = SaveMarginProfileInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SaveMarginProfileInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], SaveMarginProfileInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SaveMarginProfileInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SaveMarginProfileInput.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(AMOUNT_OR_BLANK, { message: 'merchantProfit must be a positive amount or empty' }),
    __metadata("design:type", String)
], SaveMarginProfileInput.prototype, "merchantProfit", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(AMOUNT_OR_BLANK, { message: 'systemFee must be a positive amount or empty' }),
    __metadata("design:type", String)
], SaveMarginProfileInput.prototype, "systemFee", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(AMOUNT_OR_BLANK, { message: 'autoUplift must be a positive amount or empty' }),
    __metadata("design:type", String)
], SaveMarginProfileInput.prototype, "autoUplift", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SaveMarginProfileInput.prototype, "primaryMargin", void 0);
exports.SaveMarginProfileInput = SaveMarginProfileInput = __decorate([
    (0, graphql_1.InputType)()
], SaveMarginProfileInput);
//# sourceMappingURL=margin-profile.models.js.map