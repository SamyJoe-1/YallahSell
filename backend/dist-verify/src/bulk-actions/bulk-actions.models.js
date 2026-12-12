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
exports.BulkActionResultModel = exports.BulkActionOutcomeModel = exports.BulkActionRunInput = exports.BulkActionRowInput = exports.BulkActionMerchantModel = exports.BulkActionColumnModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const bulk_actions_constants_1 = require("./bulk-actions.constants");
let BulkActionColumnModel = class BulkActionColumnModel {
    key;
    label;
    required;
    hint;
    aliases;
};
exports.BulkActionColumnModel = BulkActionColumnModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BulkActionColumnModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BulkActionColumnModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], BulkActionColumnModel.prototype, "required", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BulkActionColumnModel.prototype, "hint", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], BulkActionColumnModel.prototype, "aliases", void 0);
exports.BulkActionColumnModel = BulkActionColumnModel = __decorate([
    (0, graphql_1.ObjectType)('BulkActionColumn')
], BulkActionColumnModel);
let BulkActionMerchantModel = class BulkActionMerchantModel {
    id;
    label;
};
exports.BulkActionMerchantModel = BulkActionMerchantModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BulkActionMerchantModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BulkActionMerchantModel.prototype, "label", void 0);
exports.BulkActionMerchantModel = BulkActionMerchantModel = __decorate([
    (0, graphql_1.ObjectType)('BulkActionMerchant')
], BulkActionMerchantModel);
let BulkActionRowInput = class BulkActionRowInput {
    row;
    sku;
    productId;
    productPrice;
    sellingPrice;
    upsellPrice;
    stock;
    showPrice;
    showStock;
    visibility;
    status;
    expiresAt;
};
exports.BulkActionRowInput = BulkActionRowInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], BulkActionRowInput.prototype, "row", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], BulkActionRowInput.prototype, "sku", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], BulkActionRowInput.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], BulkActionRowInput.prototype, "productPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], BulkActionRowInput.prototype, "sellingPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], BulkActionRowInput.prototype, "upsellPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], BulkActionRowInput.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], BulkActionRowInput.prototype, "showPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], BulkActionRowInput.prototype, "showStock", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], BulkActionRowInput.prototype, "visibility", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], BulkActionRowInput.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDate)(),
    __metadata("design:type", Object)
], BulkActionRowInput.prototype, "expiresAt", void 0);
exports.BulkActionRowInput = BulkActionRowInput = __decorate([
    (0, graphql_1.InputType)()
], BulkActionRowInput);
let BulkActionRunInput = class BulkActionRunInput {
    action;
    markets;
    merchantId;
    rows;
};
exports.BulkActionRunInput = BulkActionRunInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsIn)([...bulk_actions_constants_1.BULK_ACTIONS]),
    __metadata("design:type", String)
], BulkActionRunInput.prototype, "action", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.IsIn)([...bulk_actions_constants_1.BULK_MARKETS], { each: true }),
    __metadata("design:type", Array)
], BulkActionRunInput.prototype, "markets", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^\d{1,20}$/),
    __metadata("design:type", String)
], BulkActionRunInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BulkActionRowInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(bulk_actions_constants_1.BULK_CHUNK_MAX),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => BulkActionRowInput),
    __metadata("design:type", Array)
], BulkActionRunInput.prototype, "rows", void 0);
exports.BulkActionRunInput = BulkActionRunInput = __decorate([
    (0, graphql_1.InputType)()
], BulkActionRunInput);
let BulkActionOutcomeModel = class BulkActionOutcomeModel {
    row;
    status;
    changed;
    same;
    message;
};
exports.BulkActionOutcomeModel = BulkActionOutcomeModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkActionOutcomeModel.prototype, "row", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BulkActionOutcomeModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { description: 'SKU rows this sheet row changed.' }),
    __metadata("design:type", Number)
], BulkActionOutcomeModel.prototype, "changed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { description: 'SKU rows it matched that already held these values.' }),
    __metadata("design:type", Number)
], BulkActionOutcomeModel.prototype, "same", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], BulkActionOutcomeModel.prototype, "message", void 0);
exports.BulkActionOutcomeModel = BulkActionOutcomeModel = __decorate([
    (0, graphql_1.ObjectType)('BulkActionOutcome')
], BulkActionOutcomeModel);
let BulkActionResultModel = class BulkActionResultModel {
    updated;
    unchanged;
    failed;
    outcomes;
};
exports.BulkActionResultModel = BulkActionResultModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkActionResultModel.prototype, "updated", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkActionResultModel.prototype, "unchanged", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkActionResultModel.prototype, "failed", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BulkActionOutcomeModel]),
    __metadata("design:type", Array)
], BulkActionResultModel.prototype, "outcomes", void 0);
exports.BulkActionResultModel = BulkActionResultModel = __decorate([
    (0, graphql_1.ObjectType)('BulkActionResult')
], BulkActionResultModel);
//# sourceMappingURL=bulk-actions.models.js.map