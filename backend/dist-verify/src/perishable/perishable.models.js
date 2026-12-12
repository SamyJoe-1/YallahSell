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
exports.SkuExpiredStockInput = exports.PerishableSplitInput = exports.PerishablePartInput = exports.PerishableSetInput = exports.PerishableStatusModel = exports.PerishableSkuStatusModel = exports.SkuExpiredStockModel = exports.PerishableBatchModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
let PerishableBatchModel = class PerishableBatchModel {
    id;
    skuId;
    skuCode;
    qty;
    remaining;
    expiresAt;
    closedAt;
    closedReason;
    expiredQty;
    source;
};
exports.PerishableBatchModel = PerishableBatchModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], PerishableBatchModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], PerishableBatchModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PerishableBatchModel.prototype, "skuCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PerishableBatchModel.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PerishableBatchModel.prototype, "remaining", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], PerishableBatchModel.prototype, "expiresAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], PerishableBatchModel.prototype, "closedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], PerishableBatchModel.prototype, "closedReason", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], PerishableBatchModel.prototype, "expiredQty", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PerishableBatchModel.prototype, "source", void 0);
exports.PerishableBatchModel = PerishableBatchModel = __decorate([
    (0, graphql_1.ObjectType)('PerishableBatch')
], PerishableBatchModel);
let SkuExpiredStockModel = class SkuExpiredStockModel {
    skuId;
    expiredStock;
};
exports.SkuExpiredStockModel = SkuExpiredStockModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], SkuExpiredStockModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], SkuExpiredStockModel.prototype, "expiredStock", void 0);
exports.SkuExpiredStockModel = SkuExpiredStockModel = __decorate([
    (0, graphql_1.ObjectType)('SkuExpiredStock')
], SkuExpiredStockModel);
let PerishableSkuStatusModel = class PerishableSkuStatusModel {
    skuId;
    expiredStock;
};
exports.PerishableSkuStatusModel = PerishableSkuStatusModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], PerishableSkuStatusModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PerishableSkuStatusModel.prototype, "expiredStock", void 0);
exports.PerishableSkuStatusModel = PerishableSkuStatusModel = __decorate([
    (0, graphql_1.ObjectType)('PerishableSkuStatus')
], PerishableSkuStatusModel);
let PerishableStatusModel = class PerishableStatusModel {
    productId;
    perishable;
    nextExpiryAt;
    lastExpiredAt;
    skus;
};
exports.PerishableStatusModel = PerishableStatusModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PerishableStatusModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], PerishableStatusModel.prototype, "perishable", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], PerishableStatusModel.prototype, "nextExpiryAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], PerishableStatusModel.prototype, "lastExpiredAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => [PerishableSkuStatusModel]),
    __metadata("design:type", Array)
], PerishableStatusModel.prototype, "skus", void 0);
exports.PerishableStatusModel = PerishableStatusModel = __decorate([
    (0, graphql_1.ObjectType)('PerishableStatus')
], PerishableStatusModel);
let PerishableSetInput = class PerishableSetInput {
    ids;
    on;
};
exports.PerishableSetInput = PerishableSetInput;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.IsInt)({ each: true }),
    (0, class_validator_1.Min)(1, { each: true }),
    __metadata("design:type", Array)
], PerishableSetInput.prototype, "ids", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PerishableSetInput.prototype, "on", void 0);
exports.PerishableSetInput = PerishableSetInput = __decorate([
    (0, graphql_1.InputType)()
], PerishableSetInput);
let PerishablePartInput = class PerishablePartInput {
    qty;
    expiresAt;
};
exports.PerishablePartInput = PerishablePartInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100_000_000),
    __metadata("design:type", Number)
], PerishablePartInput.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    (0, class_transformer_1.Type)(() => Date),
    (0, class_validator_1.IsDate)(),
    __metadata("design:type", Date)
], PerishablePartInput.prototype, "expiresAt", void 0);
exports.PerishablePartInput = PerishablePartInput = __decorate([
    (0, graphql_1.InputType)()
], PerishablePartInput);
let PerishableSplitInput = class PerishableSplitInput {
    productId;
    skuId;
    parts;
};
exports.PerishableSplitInput = PerishableSplitInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], PerishableSplitInput.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.Matches)(/^\d+$/),
    __metadata("design:type", String)
], PerishableSplitInput.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [PerishablePartInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PerishablePartInput),
    __metadata("design:type", Array)
], PerishableSplitInput.prototype, "parts", void 0);
exports.PerishableSplitInput = PerishableSplitInput = __decorate([
    (0, graphql_1.InputType)()
], PerishableSplitInput);
let SkuExpiredStockInput = class SkuExpiredStockInput {
    skuId;
    value;
    expectedValue;
};
exports.SkuExpiredStockInput = SkuExpiredStockInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.Matches)(/^\d+$/),
    __metadata("design:type", String)
], SkuExpiredStockInput.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(100_000_000),
    __metadata("design:type", Number)
], SkuExpiredStockInput.prototype, "value", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(100_000_000),
    __metadata("design:type", Number)
], SkuExpiredStockInput.prototype, "expectedValue", void 0);
exports.SkuExpiredStockInput = SkuExpiredStockInput = __decorate([
    (0, graphql_1.InputType)()
], SkuExpiredStockInput);
//# sourceMappingURL=perishable.models.js.map