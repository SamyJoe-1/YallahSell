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
exports.SaveProfileFeeInput = exports.ProfileFeeLineInput = exports.ProfileFeeModel = exports.ProfileFeeLineModel = exports.FeeOptionModel = exports.ProfileOperation = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
var ProfileOperation;
(function (ProfileOperation) {
    ProfileOperation["call_center"] = "call_center";
    ProfileOperation["logistic"] = "logistic";
    ProfileOperation["full_operation"] = "full_operation";
    ProfileOperation["dropshipping"] = "dropshipping";
})(ProfileOperation || (exports.ProfileOperation = ProfileOperation = {}));
(0, graphql_1.registerEnumType)(ProfileOperation, {
    name: 'ProfileOperation',
    description: 'Which side of the business a fee profile prices.',
});
let FeeOptionModel = class FeeOptionModel {
    key;
    group;
    label;
    labelKey;
};
exports.FeeOptionModel = FeeOptionModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], FeeOptionModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], FeeOptionModel.prototype, "group", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], FeeOptionModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], FeeOptionModel.prototype, "labelKey", void 0);
exports.FeeOptionModel = FeeOptionModel = __decorate([
    (0, graphql_1.ObjectType)('FeeOption')
], FeeOptionModel);
let ProfileFeeLineModel = class ProfileFeeLineModel {
    key;
    group;
    label;
    labelKey;
    amount;
};
exports.ProfileFeeLineModel = ProfileFeeLineModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProfileFeeLineModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProfileFeeLineModel.prototype, "group", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProfileFeeLineModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProfileFeeLineModel.prototype, "labelKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProfileFeeLineModel.prototype, "amount", void 0);
exports.ProfileFeeLineModel = ProfileFeeLineModel = __decorate([
    (0, graphql_1.ObjectType)('ProfileFeeLine')
], ProfileFeeLineModel);
let ProfileFeeModel = class ProfileFeeModel {
    id;
    name;
    countryId;
    countryName;
    countryCode;
    flagSvg;
    currencyCode;
    operation;
    payment;
    deductCost;
    idPrefix;
    idSuffix;
    inventory;
    public;
    agencyId;
    agencyLabel;
    callCenterOn;
    logisticOn;
    lines;
    lineCount;
};
exports.ProfileFeeModel = ProfileFeeModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ProfileFeeModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProfileFeeModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ProfileFeeModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProfileFeeModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProfileFeeModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProfileFeeModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProfileFeeModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => ProfileOperation),
    __metadata("design:type", String)
], ProfileFeeModel.prototype, "operation", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ProfileFeeModel.prototype, "payment", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ProfileFeeModel.prototype, "deductCost", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ProfileFeeModel.prototype, "idPrefix", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ProfileFeeModel.prototype, "idSuffix", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ProfileFeeModel.prototype, "inventory", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ProfileFeeModel.prototype, "public", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", String)
], ProfileFeeModel.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProfileFeeModel.prototype, "agencyLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ProfileFeeModel.prototype, "callCenterOn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ProfileFeeModel.prototype, "logisticOn", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ProfileFeeLineModel]),
    __metadata("design:type", Array)
], ProfileFeeModel.prototype, "lines", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ProfileFeeModel.prototype, "lineCount", void 0);
exports.ProfileFeeModel = ProfileFeeModel = __decorate([
    (0, graphql_1.ObjectType)('ProfileFee')
], ProfileFeeModel);
let ProfileFeeLineInput = class ProfileFeeLineInput {
    key;
    amount;
};
exports.ProfileFeeLineInput = ProfileFeeLineInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], ProfileFeeLineInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(24),
    __metadata("design:type", String)
], ProfileFeeLineInput.prototype, "amount", void 0);
exports.ProfileFeeLineInput = ProfileFeeLineInput = __decorate([
    (0, graphql_1.InputType)()
], ProfileFeeLineInput);
let SaveProfileFeeInput = class SaveProfileFeeInput {
    id;
    name;
    countryId;
    operation;
    payment;
    inventory;
    deductCost;
    idPrefix;
    idSuffix;
    public;
    agencyId;
    callCenterOn;
    logisticOn;
    lines;
};
exports.SaveProfileFeeInput = SaveProfileFeeInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SaveProfileFeeInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], SaveProfileFeeInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.IsPositive)(),
    __metadata("design:type", Number)
], SaveProfileFeeInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => ProfileOperation),
    (0, class_validator_1.IsEnum)(ProfileOperation),
    __metadata("design:type", String)
], SaveProfileFeeInput.prototype, "operation", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveProfileFeeInput.prototype, "payment", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveProfileFeeInput.prototype, "inventory", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveProfileFeeInput.prototype, "deductCost", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(5),
    __metadata("design:type", Object)
], SaveProfileFeeInput.prototype, "idPrefix", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(5),
    __metadata("design:type", Object)
], SaveProfileFeeInput.prototype, "idSuffix", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveProfileFeeInput.prototype, "public", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SaveProfileFeeInput.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveProfileFeeInput.prototype, "callCenterOn", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveProfileFeeInput.prototype, "logisticOn", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ProfileFeeLineInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(64),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ProfileFeeLineInput),
    __metadata("design:type", Array)
], SaveProfileFeeInput.prototype, "lines", void 0);
exports.SaveProfileFeeInput = SaveProfileFeeInput = __decorate([
    (0, graphql_1.InputType)()
], SaveProfileFeeInput);
//# sourceMappingURL=finance.models.js.map