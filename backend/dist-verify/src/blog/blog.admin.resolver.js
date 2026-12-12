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
exports.BlogAdminResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const blog_admin_service_1 = require("./blog.admin.service");
const blog_analytics_service_1 = require("./blog.analytics.service");
const blog_models_1 = require("./blog.models");
let BlogAdminResolver = class BlogAdminResolver {
    svc;
    analytics;
    constructor(svc, analytics) {
        this.svc = svc;
        this.analytics = analytics;
    }
    blogAdminPosts(status, categoryId, q, cursor) {
        return this.svc.list({ status, categoryId, q, cursor });
    }
    blogAdminPost(id) {
        if (!/^\d{1,19}$/.test(id))
            throw new Error('Invalid id');
        return this.svc.detail(id);
    }
    saveBlogPost(input, me) {
        return this.svc.save(input, me.id);
    }
    setBlogPostStatus(input) {
        return this.svc.setStatus(input);
    }
    deleteBlogPost(id) {
        if (!/^\d{1,19}$/.test(id))
            throw new Error('Invalid id');
        return this.svc.remove(id);
    }
    blogAdminCategories() {
        return this.svc.categories();
    }
    saveBlogCategory(input) {
        return this.svc.saveCategory(input);
    }
    deleteBlogCategory(id) {
        return this.svc.removeCategory(id);
    }
    blogAdminAdSlots() {
        return this.svc.slots();
    }
    saveBlogAdSlot(input, me) {
        return this.svc.saveSlot(input, me.id);
    }
    saveBlogAdCreative(input) {
        return this.svc.saveCreative(input);
    }
    deleteBlogAdCreative(id) {
        return this.svc.removeCreative(id);
    }
    blogAnalytics(from, to) {
        return this.analytics.report(from, to);
    }
};
exports.BlogAdminResolver = BlogAdminResolver;
__decorate([
    (0, graphql_1.Query)(() => blog_models_1.BlogAdminPostListModel),
    (0, permissions_decorator_1.Permissions)('blog.posts.view'),
    __param(0, (0, graphql_1.Args)('status', { type: () => blog_models_1.BlogPostStatusEnum, nullable: true })),
    __param(1, (0, graphql_1.Args)('categoryId', { type: () => graphql_1.Int, nullable: true })),
    __param(2, (0, graphql_1.Args)('q', { type: () => String, nullable: true })),
    __param(3, (0, graphql_1.Args)('cursor', { type: () => String, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object, Object]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "blogAdminPosts", null);
__decorate([
    (0, graphql_1.Query)(() => blog_models_1.BlogAdminPostModel),
    (0, permissions_decorator_1.Permissions)('blog.posts.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "blogAdminPost", null);
__decorate([
    (0, graphql_1.Mutation)(() => blog_models_1.BlogAdminPostModel),
    (0, permissions_decorator_1.Permissions)('blog.posts.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [blog_models_1.BlogPostSaveInput, Object]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "saveBlogPost", null);
__decorate([
    (0, graphql_1.Mutation)(() => blog_models_1.BlogAdminPostModel),
    (0, permissions_decorator_1.Permissions)('blog.posts.publish'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [blog_models_1.BlogPostStatusInput]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "setBlogPostStatus", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('blog.posts.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "deleteBlogPost", null);
__decorate([
    (0, graphql_1.Query)(() => [blog_models_1.BlogAdminCategoryModel]),
    (0, permissions_decorator_1.Permissions)('blog.posts.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "blogAdminCategories", null);
__decorate([
    (0, graphql_1.Mutation)(() => blog_models_1.BlogAdminCategoryModel),
    (0, permissions_decorator_1.Permissions)('blog.categories.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [blog_models_1.BlogCategoryInput]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "saveBlogCategory", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('blog.categories.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.Int })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "deleteBlogCategory", null);
__decorate([
    (0, graphql_1.Query)(() => [blog_models_1.BlogAdminSlotModel]),
    (0, permissions_decorator_1.Permissions)('blog.ads.manage'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "blogAdminAdSlots", null);
__decorate([
    (0, graphql_1.Mutation)(() => [blog_models_1.BlogAdminSlotModel]),
    (0, permissions_decorator_1.Permissions)('blog.ads.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [blog_models_1.BlogAdSlotInput, Object]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "saveBlogAdSlot", null);
__decorate([
    (0, graphql_1.Mutation)(() => [blog_models_1.BlogAdminSlotModel]),
    (0, permissions_decorator_1.Permissions)('blog.ads.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [blog_models_1.BlogAdCreativeInput]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "saveBlogAdCreative", null);
__decorate([
    (0, graphql_1.Mutation)(() => [blog_models_1.BlogAdminSlotModel]),
    (0, permissions_decorator_1.Permissions)('blog.ads.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.Int })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "deleteBlogAdCreative", null);
__decorate([
    (0, graphql_1.Query)(() => blog_models_1.BlogAnalyticsModel),
    (0, permissions_decorator_1.Permissions)('blog.analytics.view'),
    __param(0, (0, graphql_1.Args)('from')),
    __param(1, (0, graphql_1.Args)('to')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], BlogAdminResolver.prototype, "blogAnalytics", null);
exports.BlogAdminResolver = BlogAdminResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [blog_admin_service_1.BlogAdminService,
        blog_analytics_service_1.BlogAnalyticsService])
], BlogAdminResolver);
//# sourceMappingURL=blog.admin.resolver.js.map