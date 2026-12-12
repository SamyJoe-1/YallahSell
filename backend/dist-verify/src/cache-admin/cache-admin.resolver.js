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
exports.CacheAdminResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const cache_admin_service_1 = require("./cache-admin.service");
const cache_admin_inputs_1 = require("./dto/cache-admin.inputs");
const cache_admin_models_1 = require("./cache-admin.models");
let CacheAdminResolver = class CacheAdminResolver {
    admin;
    constructor(admin) {
        this.admin = admin;
    }
    async redisStats() {
        const s = await this.admin.redisStats();
        return s ?? { up: false, totalKeys: 0, usedMemory: '—' };
    }
    async cacheGroups() {
        return this.admin.inventory();
    }
    async cacheFlushPlan(input) {
        return this.admin.plan(input.target, input.itemId);
    }
    async flushCache(input, user) {
        return this.admin.flush(input.target, input.itemId, user.id);
    }
};
exports.CacheAdminResolver = CacheAdminResolver;
__decorate([
    (0, graphql_1.Query)(() => cache_admin_models_1.RedisStatsModel, {
        description: 'Live Redis connection, key count and memory usage.',
    }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], CacheAdminResolver.prototype, "redisStats", null);
__decorate([
    (0, graphql_1.Query)(() => [cache_admin_models_1.CacheGroupModel], {
        description: 'Every flushable cache group with its live key count. Rendered from the backend registry, so it can never drift from what is actually cached.',
    }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], CacheAdminResolver.prototype, "cacheGroups", null);
__decorate([
    (0, graphql_1.Query)(() => cache_admin_models_1.FlushPlanModel, {
        description: 'Dry run — resolves the full blast radius (cascades, patterns, storefront tags) without flushing anything.',
    }),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [cache_admin_inputs_1.FlushCacheInput]),
    __metadata("design:returntype", Promise)
], CacheAdminResolver.prototype, "cacheFlushPlan", null);
__decorate([
    (0, graphql_1.Mutation)(() => cache_admin_models_1.FlushResultModel, {
        description: 'Flush a cache group (optionally one item), re-warm the backend caches, then revalidate the storefront — in that order.',
    }),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [cache_admin_inputs_1.FlushCacheInput, Object]),
    __metadata("design:returntype", Promise)
], CacheAdminResolver.prototype, "flushCache", null);
exports.CacheAdminResolver = CacheAdminResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('cache.flush'),
    __metadata("design:paramtypes", [cache_admin_service_1.CacheAdminService])
], CacheAdminResolver);
//# sourceMappingURL=cache-admin.resolver.js.map