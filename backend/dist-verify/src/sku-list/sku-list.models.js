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
exports.SkuRowCodeInput = exports.SkuRowStockInput = exports.SkuListSetTotalInput = exports.SkuListAllocateInput = exports.SkuListAllocationInput = exports.SkuListMoveInput = exports.SkuListEntryModel = exports.SkuListOwnerModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
let SkuListOwnerModel = class SkuListOwnerModel {
    skuId;
    saleType;
    merchantName;
    variety;
    countryCode;
    stock;
    editable;
    active;
};
exports.SkuListOwnerModel = SkuListOwnerModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], SkuListOwnerModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SkuListOwnerModel.prototype, "saleType", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], SkuListOwnerModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], SkuListOwnerModel.prototype, "variety", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SkuListOwnerModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SkuListOwnerModel.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], SkuListOwnerModel.prototype, "editable", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], SkuListOwnerModel.prototype, "active", void 0);
exports.SkuListOwnerModel = SkuListOwnerModel = __decorate([
    (0, graphql_1.ObjectType)('SkuListOwner')
], SkuListOwnerModel);
let SkuListEntryModel = class SkuListEntryModel {
    id;
    code;
    productId;
    productTitle;
    countryCode;
    isDropshipping;
    isServices;
    stock;
    unallocated;
    owners;
};
exports.SkuListEntryModel = SkuListEntryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], SkuListEntryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SkuListEntryModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SkuListEntryModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SkuListEntryModel.prototype, "productTitle", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SkuListEntryModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], SkuListEntryModel.prototype, "isDropshipping", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], SkuListEntryModel.prototype, "isServices", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SkuListEntryModel.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SkuListEntryModel.prototype, "unallocated", void 0);
__decorate([
    (0, graphql_1.Field)(() => [SkuListOwnerModel]),
    __metadata("design:type", Array)
], SkuListEntryModel.prototype, "owners", void 0);
exports.SkuListEntryModel = SkuListEntryModel = __decorate([
    (0, graphql_1.ObjectType)('SkuListEntry')
], SkuListEntryModel);
let SkuListMoveInput = class SkuListMoveInput {
    skuId;
    qty;
    expiresAt;
};
exports.SkuListMoveInput = SkuListMoveInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+$/),
    __metadata("design:type", String)
], SkuListMoveInput.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(-10_000_000),
    (0, class_validator_1.Max)(10_000_000),
    __metadata("design:type", Number)
], SkuListMoveInput.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDate)(),
    __metadata("design:type", Object)
], SkuListMoveInput.prototype, "expiresAt", void 0);
exports.SkuListMoveInput = SkuListMoveInput = __decorate([
    (0, graphql_1.InputType)()
], SkuListMoveInput);
let SkuListAllocationInput = class SkuListAllocationInput {
    skuListId;
    expectedStock;
    moves;
};
exports.SkuListAllocationInput = SkuListAllocationInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+$/),
    __metadata("design:type", String)
], SkuListAllocationInput.prototype, "skuListId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], SkuListAllocationInput.prototype, "expectedStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => [SkuListMoveInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => SkuListMoveInput),
    __metadata("design:type", Array)
], SkuListAllocationInput.prototype, "moves", void 0);
exports.SkuListAllocationInput = SkuListAllocationInput = __decorate([
    (0, graphql_1.InputType)()
], SkuListAllocationInput);
let SkuListAllocateInput = class SkuListAllocateInput {
    items;
    confirmExcess;
};
exports.SkuListAllocateInput = SkuListAllocateInput;
__decorate([
    (0, graphql_1.Field)(() => [SkuListAllocationInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => SkuListAllocationInput),
    __metadata("design:type", Array)
], SkuListAllocateInput.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SkuListAllocateInput.prototype, "confirmExcess", void 0);
exports.SkuListAllocateInput = SkuListAllocateInput = __decorate([
    (0, graphql_1.InputType)()
], SkuListAllocateInput);
let SkuListSetTotalInput = class SkuListSetTotalInput {
    skuListId;
    stock;
    expectedStock;
    expiresAt;
};
exports.SkuListSetTotalInput = SkuListSetTotalInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+$/),
    __metadata("design:type", String)
], SkuListSetTotalInput.prototype, "skuListId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(100_000_000),
    __metadata("design:type", Number)
], SkuListSetTotalInput.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], SkuListSetTotalInput.prototype, "expectedStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDate)(),
    __metadata("design:type", Object)
], SkuListSetTotalInput.prototype, "expiresAt", void 0);
exports.SkuListSetTotalInput = SkuListSetTotalInput = __decorate([
    (0, graphql_1.InputType)()
], SkuListSetTotalInput);
let SkuRowStockInput = class SkuRowStockInput {
    skuId;
    stock;
    expectedStock;
    virtualStock;
    confirmExcess;
    expiresAt;
};
exports.SkuRowStockInput = SkuRowStockInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+$/),
    __metadata("design:type", String)
], SkuRowStockInput.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(100_000_000),
    __metadata("design:type", Number)
], SkuRowStockInput.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], SkuRowStockInput.prototype, "expectedStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(100_000_000),
    __metadata("design:type", Number)
], SkuRowStockInput.prototype, "virtualStock", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SkuRowStockInput.prototype, "confirmExcess", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDate)(),
    __metadata("design:type", Object)
], SkuRowStockInput.prototype, "expiresAt", void 0);
exports.SkuRowStockInput = SkuRowStockInput = __decorate([
    (0, graphql_1.InputType)()
], SkuRowStockInput);
let SkuRowCodeInput = class SkuRowCodeInput {
    skuId;
    code;
};
exports.SkuRowCodeInput = SkuRowCodeInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+$/),
    __metadata("design:type", String)
], SkuRowCodeInput.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], SkuRowCodeInput.prototype, "code", void 0);
exports.SkuRowCodeInput = SkuRowCodeInput = __decorate([
    (0, graphql_1.InputType)()
], SkuRowCodeInput);
//# sourceMappingURL=sku-list.models.js.map