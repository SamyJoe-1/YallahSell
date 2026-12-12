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
exports.SaveCrossSellInput = exports.CrossSellTargetInput = exports.CrossSellBoardModel = exports.CrossSellCandidate = exports.CrossSellCandidateSku = exports.SaveProductPricingInput = exports.PricingRowInput = exports.ProductPricingModel = exports.PricingGroup = exports.PricingSkuRow = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
let PricingSkuRow = class PricingSkuRow {
    skuId;
    code;
    variety;
    countryId;
    countryCode;
    currencySymbol;
    traderPrice;
    sellPrice;
    upSellPrice;
    isFreeGift;
    crossSellMode;
    crossSellCount;
    minPrice;
    autoPrice;
    primaryMinPrice;
    primaryAutoPrice;
};
exports.PricingSkuRow = PricingSkuRow;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "variety", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PricingSkuRow.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "traderPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "sellPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "upSellPrice", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], PricingSkuRow.prototype, "isFreeGift", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "crossSellMode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PricingSkuRow.prototype, "crossSellCount", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "minPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "autoPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "primaryMinPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PricingSkuRow.prototype, "primaryAutoPrice", void 0);
exports.PricingSkuRow = PricingSkuRow = __decorate([
    (0, graphql_1.ObjectType)()
], PricingSkuRow);
let PricingGroup = class PricingGroup {
    merchantKey;
    merchantLabel;
    saleType;
    rows;
};
exports.PricingGroup = PricingGroup;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], PricingGroup.prototype, "merchantKey", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PricingGroup.prototype, "merchantLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PricingGroup.prototype, "saleType", void 0);
__decorate([
    (0, graphql_1.Field)(() => [PricingSkuRow]),
    __metadata("design:type", Array)
], PricingGroup.prototype, "rows", void 0);
exports.PricingGroup = PricingGroup = __decorate([
    (0, graphql_1.ObjectType)()
], PricingGroup);
let ProductPricingModel = class ProductPricingModel {
    productId;
    title;
    groups;
    unconfiguredCountries;
};
exports.ProductPricingModel = ProductPricingModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ProductPricingModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductPricingModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => [PricingGroup]),
    __metadata("design:type", Array)
], ProductPricingModel.prototype, "groups", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], ProductPricingModel.prototype, "unconfiguredCountries", void 0);
exports.ProductPricingModel = ProductPricingModel = __decorate([
    (0, graphql_1.ObjectType)()
], ProductPricingModel);
let PricingRowInput = class PricingRowInput {
    skuId;
    merchantKey;
    sellPrice;
    upSellPrice;
    isFreeGift;
    crossSellMode;
};
exports.PricingRowInput = PricingRowInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], PricingRowInput.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], PricingRowInput.prototype, "merchantKey", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], PricingRowInput.prototype, "sellPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], PricingRowInput.prototype, "upSellPrice", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PricingRowInput.prototype, "isFreeGift", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsIn)(['selective', 'opened']),
    __metadata("design:type", String)
], PricingRowInput.prototype, "crossSellMode", void 0);
exports.PricingRowInput = PricingRowInput = __decorate([
    (0, graphql_1.InputType)()
], PricingRowInput);
let SaveProductPricingInput = class SaveProductPricingInput {
    productId;
    rows;
};
exports.SaveProductPricingInput = SaveProductPricingInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], SaveProductPricingInput.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [PricingRowInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PricingRowInput),
    __metadata("design:type", Array)
], SaveProductPricingInput.prototype, "rows", void 0);
exports.SaveProductPricingInput = SaveProductPricingInput = __decorate([
    (0, graphql_1.InputType)()
], SaveProductPricingInput);
let CrossSellCandidateSku = class CrossSellCandidateSku {
    skuId;
    code;
    variety;
    countryId;
    countryCode;
    currencySymbol;
    traderPrice;
    crossSellPrice;
    minPrice;
    autoPrice;
};
exports.CrossSellCandidateSku = CrossSellCandidateSku;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], CrossSellCandidateSku.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CrossSellCandidateSku.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CrossSellCandidateSku.prototype, "variety", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CrossSellCandidateSku.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CrossSellCandidateSku.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CrossSellCandidateSku.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CrossSellCandidateSku.prototype, "traderPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CrossSellCandidateSku.prototype, "crossSellPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CrossSellCandidateSku.prototype, "minPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CrossSellCandidateSku.prototype, "autoPrice", void 0);
exports.CrossSellCandidateSku = CrossSellCandidateSku = __decorate([
    (0, graphql_1.ObjectType)()
], CrossSellCandidateSku);
let CrossSellCandidate = class CrossSellCandidate {
    productId;
    title;
    thumbnail;
    selected;
    skus;
};
exports.CrossSellCandidate = CrossSellCandidate;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CrossSellCandidate.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CrossSellCandidate.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CrossSellCandidate.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], CrossSellCandidate.prototype, "selected", void 0);
__decorate([
    (0, graphql_1.Field)(() => [CrossSellCandidateSku]),
    __metadata("design:type", Array)
], CrossSellCandidate.prototype, "skus", void 0);
exports.CrossSellCandidate = CrossSellCandidate = __decorate([
    (0, graphql_1.ObjectType)()
], CrossSellCandidate);
let CrossSellBoardModel = class CrossSellBoardModel {
    sourceSkuId;
    sourceCode;
    countryCode;
    merchantKey;
    autoFill;
    candidates;
};
exports.CrossSellBoardModel = CrossSellBoardModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], CrossSellBoardModel.prototype, "sourceSkuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CrossSellBoardModel.prototype, "sourceCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CrossSellBoardModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], CrossSellBoardModel.prototype, "merchantKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], CrossSellBoardModel.prototype, "autoFill", void 0);
__decorate([
    (0, graphql_1.Field)(() => [CrossSellCandidate]),
    __metadata("design:type", Array)
], CrossSellBoardModel.prototype, "candidates", void 0);
exports.CrossSellBoardModel = CrossSellBoardModel = __decorate([
    (0, graphql_1.ObjectType)()
], CrossSellBoardModel);
let CrossSellTargetInput = class CrossSellTargetInput {
    skuId;
    price;
};
exports.CrossSellTargetInput = CrossSellTargetInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CrossSellTargetInput.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CrossSellTargetInput.prototype, "price", void 0);
exports.CrossSellTargetInput = CrossSellTargetInput = __decorate([
    (0, graphql_1.InputType)()
], CrossSellTargetInput);
let SaveCrossSellInput = class SaveCrossSellInput {
    sourceSkuId;
    merchantKey;
    targets;
    replace;
};
exports.SaveCrossSellInput = SaveCrossSellInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SaveCrossSellInput.prototype, "sourceSkuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SaveCrossSellInput.prototype, "merchantKey", void 0);
__decorate([
    (0, graphql_1.Field)(() => [CrossSellTargetInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => CrossSellTargetInput),
    __metadata("design:type", Array)
], SaveCrossSellInput.prototype, "targets", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveCrossSellInput.prototype, "replace", void 0);
exports.SaveCrossSellInput = SaveCrossSellInput = __decorate([
    (0, graphql_1.InputType)()
], SaveCrossSellInput);
//# sourceMappingURL=pricing.models.js.map