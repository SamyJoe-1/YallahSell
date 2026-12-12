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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PerishableResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const app_exception_1 = require("../common/errors/app.exception");
const perishable_models_1 = require("./perishable.models");
const perishable_service_1 = require("./perishable.service");
function toModel(b) {
    return {
        id: b.id,
        skuId: b.skuId,
        skuCode: b.skuCode,
        qty: b.qty,
        remaining: b.remaining,
        expiresAt: new Date(b.expiresAt),
        closedAt: b.closedAt ? new Date(b.closedAt) : null,
        closedReason: b.closedReason ?? null,
        expiredQty: b.expiredQty ?? null,
        source: b.source,
    };
}
let PerishableResolver = class PerishableResolver {
    perishable;
    constructor(perishable) {
        this.perishable = perishable;
    }
    async perishableBatches(productId) {
        return (await this.perishable.batchesFor(productId)).map(toModel);
    }
    async perishableStatus(productIds) {
        if (!Array.isArray(productIds) ||
            productIds.length > 100 ||
            productIds.some((n) => !Number.isInteger(n) || n < 1)) {
            throw app_exception_1.AppException.validation('Send between 0 and 100 valid product ids.');
        }
        return this.perishable.statusFor(productIds);
    }
    async productsSetPerishable(input, me) {
        await this.perishable.setPerishable(input.ids, input.on, me.id);
        return new Set(input.ids).size;
    }
    async perishableReset(productId, skuId, me) {
        if (!Number.isInteger(productId) || productId < 1 || !/^\d+$/.test(skuId)) {
            throw app_exception_1.AppException.validation('Invalid product or SKU id.');
        }
        await this.perishable.reset(productId, BigInt(skuId), me.id);
        return (await this.perishable.batchesFor(productId)).map(toModel);
    }
    async perishableSplit(input, me) {
        await this.perishable.split(input.productId, BigInt(input.skuId), input.parts, me.id);
        return (await this.perishable.batchesFor(input.productId)).map(toModel);
    }
    async skuSetExpiredStock(input, me) {
        return this.perishable.setExpiredStock(BigInt(input.skuId), input.value, input.expectedValue, me.id);
    }
};
exports.PerishableResolver = PerishableResolver;
__decorate([
    (0, graphql_1.Query)(() => [perishable_models_1.PerishableBatchModel]),
    (0, permissions_decorator_1.Permissions)('products.view', 'products.stock'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], PerishableResolver.prototype, "perishableBatches", null);
__decorate([
    (0, graphql_1.Query)(() => [perishable_models_1.PerishableStatusModel]),
    (0, permissions_decorator_1.Permissions)('products.view', 'products.stock'),
    __param(0, (0, graphql_1.Args)('productIds', { type: () => [graphql_1.Int] })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Array]),
    __metadata("design:returntype", Promise)
], PerishableResolver.prototype, "perishableStatus", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('products.bulk', 'products.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [perishable_models_1.PerishableSetInput, Object]),
    __metadata("design:returntype", Promise)
], PerishableResolver.prototype, "productsSetPerishable", null);
__decorate([
    (0, graphql_1.Mutation)(() => [perishable_models_1.PerishableBatchModel]),
    (0, permissions_decorator_1.Permissions)('products.stock'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(1, (0, graphql_1.Args)('skuId', { type: () => graphql_1.ID })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Object]),
    __metadata("design:returntype", Promise)
], PerishableResolver.prototype, "perishableReset", null);
__decorate([
    (0, graphql_1.Mutation)(() => [perishable_models_1.PerishableBatchModel]),
    (0, permissions_decorator_1.Permissions)('products.stock'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [perishable_models_1.PerishableSplitInput, Object]),
    __metadata("design:returntype", Promise)
], PerishableResolver.prototype, "perishableSplit", null);
__decorate([
    (0, graphql_1.Mutation)(() => perishable_models_1.SkuExpiredStockModel),
    (0, permissions_decorator_1.Permissions)('products.stock'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [perishable_models_1.SkuExpiredStockInput, Object]),
    __metadata("design:returntype", Promise)
], PerishableResolver.prototype, "skuSetExpiredStock", null);
exports.PerishableResolver = PerishableResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [perishable_service_1.PerishableService])
], PerishableResolver);
//# sourceMappingURL=perishable.resolver.js.map