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
exports.AffiliateSetRatesInput = exports.AffiliateRateInput = exports.AffiliateProfileModel = exports.AffiliateRateModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
let AffiliateRateModel = class AffiliateRateModel {
    countryId;
    countryCode;
    countryName;
    currencyCode;
    amount;
    upsellAmount;
    crossAmount;
};
exports.AffiliateRateModel = AffiliateRateModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AffiliateRateModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AffiliateRateModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AffiliateRateModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AffiliateRateModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AffiliateRateModel.prototype, "amount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AffiliateRateModel.prototype, "upsellAmount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AffiliateRateModel.prototype, "crossAmount", void 0);
exports.AffiliateRateModel = AffiliateRateModel = __decorate([
    (0, graphql_1.ObjectType)()
], AffiliateRateModel);
let AffiliateProfileModel = class AffiliateProfileModel {
    userId;
    code;
    referredCount;
    rates;
};
exports.AffiliateProfileModel = AffiliateProfileModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AffiliateProfileModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AffiliateProfileModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AffiliateProfileModel.prototype, "referredCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AffiliateRateModel]),
    __metadata("design:type", Array)
], AffiliateProfileModel.prototype, "rates", void 0);
exports.AffiliateProfileModel = AffiliateProfileModel = __decorate([
    (0, graphql_1.ObjectType)()
], AffiliateProfileModel);
let AffiliateRateInput = class AffiliateRateInput {
    countryId;
    amount;
    upsellAmount;
    crossAmount;
};
exports.AffiliateRateInput = AffiliateRateInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], AffiliateRateInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(12),
    (0, class_validator_1.Matches)(/^(\d{1,9}(\.\d{1,2})?)?$/, {
        message: 'Amount must be a number with up to 2 decimals.',
    }),
    __metadata("design:type", Object)
], AffiliateRateInput.prototype, "amount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(12),
    (0, class_validator_1.Matches)(/^(\d{1,9}(\.\d{1,2})?)?$/, {
        message: 'Amount must be a number with up to 2 decimals.',
    }),
    __metadata("design:type", Object)
], AffiliateRateInput.prototype, "upsellAmount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(12),
    (0, class_validator_1.Matches)(/^(\d{1,9}(\.\d{1,2})?)?$/, {
        message: 'Amount must be a number with up to 2 decimals.',
    }),
    __metadata("design:type", Object)
], AffiliateRateInput.prototype, "crossAmount", void 0);
exports.AffiliateRateInput = AffiliateRateInput = __decorate([
    (0, graphql_1.InputType)()
], AffiliateRateInput);
let AffiliateSetRatesInput = class AffiliateSetRatesInput {
    userId;
    rates;
};
exports.AffiliateSetRatesInput = AffiliateSetRatesInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], AffiliateSetRatesInput.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AffiliateRateInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(400),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => AffiliateRateInput),
    __metadata("design:type", Array)
], AffiliateSetRatesInput.prototype, "rates", void 0);
exports.AffiliateSetRatesInput = AffiliateSetRatesInput = __decorate([
    (0, graphql_1.InputType)()
], AffiliateSetRatesInput);
//# sourceMappingURL=affiliate.models.js.map