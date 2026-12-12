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
exports.SkuListResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const admin_product_service_1 = require("../admin/admin.product.service");
const sku_list_models_1 = require("./sku-list.models");
let SkuListResolver = class SkuListResolver {
    products;
    constructor(products) {
        this.products = products;
    }
    skuLists(me, productId, ids, onlyUnallocated) {
        return this.products.skuLists({ productId, ids, onlyUnallocated: !!onlyUnallocated }, me.id);
    }
    skuListSetTotal(me, input) {
        return this.products.setSkuListTotal(input, me.id);
    }
    skuListAllocate(me, input) {
        return this.products.allocate(input, me.id);
    }
    skuListsToAllocateCount() {
        return this.products.countToAllocate();
    }
    skuRowSetStock(me, input) {
        return this.products.setRowStock(input, me.id);
    }
    skuRowSetCode(me, input) {
        return this.products.setRowCode(input, me.id);
    }
};
exports.SkuListResolver = SkuListResolver;
__decorate([
    (0, graphql_1.Query)(() => [sku_list_models_1.SkuListEntryModel], {
        description: 'Physical SKUs of a product, of an id list, or every one with stock left to allocate.',
    }),
    (0, permissions_decorator_1.Permissions)('stock.allocate'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('productId', { type: () => graphql_1.Int, nullable: true })),
    __param(2, (0, graphql_1.Args)('ids', { type: () => [graphql_1.ID], nullable: true })),
    __param(3, (0, graphql_1.Args)('onlyUnallocated', { type: () => Boolean, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Number, Array, Boolean]),
    __metadata("design:returntype", Promise)
], SkuListResolver.prototype, "skuLists", null);
__decorate([
    (0, graphql_1.Mutation)(() => sku_list_models_1.SkuListEntryModel),
    (0, permissions_decorator_1.Permissions)('stock.allocate'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sku_list_models_1.SkuListSetTotalInput]),
    __metadata("design:returntype", Promise)
], SkuListResolver.prototype, "skuListSetTotal", null);
__decorate([
    (0, graphql_1.Mutation)(() => [sku_list_models_1.SkuListEntryModel]),
    (0, permissions_decorator_1.Permissions)('stock.allocate'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sku_list_models_1.SkuListAllocateInput]),
    __metadata("design:returntype", Promise)
], SkuListResolver.prototype, "skuListAllocate", null);
__decorate([
    (0, graphql_1.Query)(() => graphql_1.Int, { description: 'How many physical SKUs have units left to allocate (positive or negative).' }),
    (0, permissions_decorator_1.Permissions)('stock.allocate'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], SkuListResolver.prototype, "skuListsToAllocateCount", null);
__decorate([
    (0, graphql_1.Mutation)(() => sku_list_models_1.SkuListEntryModel, {
        description: 'Edit ONE owner rows stock directly. A sole owner moves the physical total with it; with several owners the units come from (or return to) what is unallocated, and anything beyond that changes the physical total — refused (rule allocation_excess) until confirmExcess.',
    }),
    (0, permissions_decorator_1.Permissions)('products.stock'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sku_list_models_1.SkuRowStockInput]),
    __metadata("design:returntype", Promise)
], SkuListResolver.prototype, "skuRowSetStock", null);
__decorate([
    (0, graphql_1.Mutation)(() => sku_list_models_1.SkuListEntryModel, {
        description: 'Change ONE owner rows SKU code. The row moves to that code (created if new); with several owners the others keep the old code. Refused if another product owns the code or this owner already has it.',
    }),
    (0, permissions_decorator_1.Permissions)('products.skus'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __param(1, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sku_list_models_1.SkuRowCodeInput]),
    __metadata("design:returntype", Promise)
], SkuListResolver.prototype, "skuRowSetCode", null);
exports.SkuListResolver = SkuListResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [admin_product_service_1.AdminProductService])
], SkuListResolver);
//# sourceMappingURL=sku-list.resolver.js.map