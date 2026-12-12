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
exports.PricingResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const pricing_service_1 = require("./pricing.service");
const pricing_models_1 = require("./pricing.models");
let PricingResolver = class PricingResolver {
    pricing;
    constructor(pricing) {
        this.pricing = pricing;
    }
    productPricing(productId, me) {
        return this.pricing.productPricing(productId, me.id);
    }
    saveProductPricing(input, me) {
        return this.pricing.saveProductPricing(input, me.id);
    }
    crossSellBoard(me, sourceSkuId, merchantKey, search, onlySelected) {
        return this.pricing.crossSellBoard(me.id, BigInt(sourceSkuId), BigInt(merchantKey), search, onlySelected ?? false);
    }
    saveCrossSell(input, me) {
        return this.pricing.saveCrossSell(input, me.id);
    }
};
exports.PricingResolver = PricingResolver;
__decorate([
    (0, graphql_1.Query)(() => pricing_models_1.ProductPricingModel),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Object]),
    __metadata("design:returntype", Promise)
], PricingResolver.prototype, "productPricing", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('products.pricing'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [pricing_models_1.SaveProductPricingInput, Object]),
    __metadata("design:returntype", Promise)
], PricingResolver.prototype, "saveProductPricing", null);
__decorate([
    (0, graphql_1.Query)(() => pricing_models_1.CrossSellBoardModel),
    (0, permissions_decorator_1.Permissions)('products.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('sourceSkuId', { type: () => graphql_1.ID })),
    __param(2, (0, graphql_1.Args)('merchantKey', { type: () => graphql_1.ID })),
    __param(3, (0, graphql_1.Args)('search', { type: () => String, nullable: true })),
    __param(4, (0, graphql_1.Args)('onlySelected', { type: () => Boolean, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String, String, Boolean]),
    __metadata("design:returntype", Promise)
], PricingResolver.prototype, "crossSellBoard", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int),
    (0, permissions_decorator_1.Permissions)('products.pricing'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [pricing_models_1.SaveCrossSellInput, Object]),
    __metadata("design:returntype", Promise)
], PricingResolver.prototype, "saveCrossSell", null);
exports.PricingResolver = PricingResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [pricing_service_1.PricingService])
], PricingResolver);
//# sourceMappingURL=pricing.resolver.js.map