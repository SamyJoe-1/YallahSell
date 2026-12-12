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
exports.ServiceRequestInput = exports.SearchArgs = exports.ProductsArgs = exports.FulfillmentType = exports.ProductSort = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const catalog_models_1 = require("../catalog.models");
var ProductSort;
(function (ProductSort) {
    ProductSort["DEFAULT"] = "DEFAULT";
    ProductSort["NEWEST"] = "NEWEST";
    ProductSort["PRICE_ASC"] = "PRICE_ASC";
    ProductSort["PRICE_DESC"] = "PRICE_DESC";
})(ProductSort || (exports.ProductSort = ProductSort = {}));
(0, graphql_1.registerEnumType)(ProductSort, { name: 'ProductSort' });
var FulfillmentType;
(function (FulfillmentType) {
    FulfillmentType["IN_HOUSE"] = "IN_HOUSE";
    FulfillmentType["SERVICES"] = "SERVICES";
})(FulfillmentType || (exports.FulfillmentType = FulfillmentType = {}));
(0, graphql_1.registerEnumType)(FulfillmentType, { name: 'FulfillmentType' });
let ProductsArgs = class ProductsArgs {
    locale = catalog_models_1.Locale.en;
    categories;
    countries;
    collections;
    badges;
    minPrice;
    maxPrice;
    availableOnly;
    fulfillmentTypes;
    q;
    sort = ProductSort.DEFAULT;
    after;
    page;
    limit = 40;
};
exports.ProductsArgs = ProductsArgs;
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.Locale, { defaultValue: catalog_models_1.Locale.en }),
    (0, class_validator_1.IsEnum)(catalog_models_1.Locale),
    __metadata("design:type", String)
], ProductsArgs.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.Length)(1, 150, { each: true }),
    __metadata("design:type", Array)
], ProductsArgs.prototype, "categories", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.Length)(2, 2, { each: true }),
    __metadata("design:type", Array)
], ProductsArgs.prototype, "countries", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.Length)(1, 150, { each: true }),
    __metadata("design:type", Array)
], ProductsArgs.prototype, "collections", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.Length)(1, 120, { each: true }),
    __metadata("design:type", Array)
], ProductsArgs.prototype, "badges", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ProductsArgs.prototype, "minPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ProductsArgs.prototype, "maxPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true, deprecationReason: 'No longer has any effect.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductsArgs.prototype, "availableOnly", void 0);
__decorate([
    (0, graphql_1.Field)(() => [FulfillmentType], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsEnum)(FulfillmentType, { each: true }),
    __metadata("design:type", Array)
], ProductsArgs.prototype, "fulfillmentTypes", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 120),
    __metadata("design:type", String)
], ProductsArgs.prototype, "q", void 0);
__decorate([
    (0, graphql_1.Field)(() => ProductSort, { defaultValue: ProductSort.DEFAULT }),
    (0, class_validator_1.IsEnum)(ProductSort),
    __metadata("design:type", String)
], ProductsArgs.prototype, "sort", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 200),
    __metadata("design:type", String)
], ProductsArgs.prototype, "after", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10_000),
    __metadata("design:type", Number)
], ProductsArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 40 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(60),
    __metadata("design:type", Number)
], ProductsArgs.prototype, "limit", void 0);
exports.ProductsArgs = ProductsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ProductsArgs);
let SearchArgs = class SearchArgs {
    locale = catalog_models_1.Locale.en;
    q;
    limit = 8;
};
exports.SearchArgs = SearchArgs;
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.Locale, { defaultValue: catalog_models_1.Locale.en }),
    (0, class_validator_1.IsEnum)(catalog_models_1.Locale),
    __metadata("design:type", String)
], SearchArgs.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 120),
    __metadata("design:type", String)
], SearchArgs.prototype, "q", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 8 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(20),
    __metadata("design:type", Number)
], SearchArgs.prototype, "limit", void 0);
exports.SearchArgs = SearchArgs = __decorate([
    (0, graphql_1.ArgsType)()
], SearchArgs);
let ServiceRequestInput = class ServiceRequestInput {
    name;
    phone;
    email;
    wantsLogistics = false;
    wantsCallcenter = false;
    note;
    productSlug;
    countryCode;
    locale = catalog_models_1.Locale.en;
};
exports.ServiceRequestInput = ServiceRequestInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(2, 120),
    __metadata("design:type", String)
], ServiceRequestInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(6, 32),
    (0, class_validator_1.Matches)(/^\+?[\d\s()-]{6,32}$/, { message: 'phone must be a valid number' }),
    __metadata("design:type", String)
], ServiceRequestInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEmail)({}, { message: 'email must be a valid address' }),
    (0, class_validator_1.Length)(3, 191),
    __metadata("design:type", String)
], ServiceRequestInput.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ServiceRequestInput.prototype, "wantsLogistics", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ServiceRequestInput.prototype, "wantsCallcenter", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(0, 1000),
    __metadata("design:type", String)
], ServiceRequestInput.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(1, 255),
    __metadata("design:type", String)
], ServiceRequestInput.prototype, "productSlug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Length)(2, 3),
    __metadata("design:type", String)
], ServiceRequestInput.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.Locale, { defaultValue: catalog_models_1.Locale.en }),
    (0, class_validator_1.IsEnum)(catalog_models_1.Locale),
    __metadata("design:type", String)
], ServiceRequestInput.prototype, "locale", void 0);
exports.ServiceRequestInput = ServiceRequestInput = __decorate([
    (0, graphql_1.InputType)()
], ServiceRequestInput);
//# sourceMappingURL=catalog.inputs.js.map