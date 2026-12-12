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
exports.BlogPublicResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const blog_public_service_1 = require("./blog.public.service");
const blog_throttle_1 = require("./blog.throttle");
const app_exception_1 = require("../common/errors/app.exception");
const blog_constants_1 = require("./blog.constants");
const blog_models_1 = require("./blog.models");
function loc(v) {
    if (!(0, blog_constants_1.isBlogLocale)(v))
        throw app_exception_1.AppException.validation('locale must be en or ar');
    return v;
}
let BlogPublicResolver = class BlogPublicResolver {
    svc;
    constructor(svc) {
        this.svc = svc;
    }
    blogCategories(locale) {
        return this.svc.categories(loc(locale));
    }
    blogFeed(locale, category, cursor) {
        return this.svc.feed(loc(locale), category?.slice(0, 80) ?? null, cursor);
    }
    blogFeatured(locale) {
        return this.svc.featured(loc(locale));
    }
    blogRecent(locale, limit) {
        return this.svc.recent(loc(locale), limit);
    }
    blogPost(locale, slug) {
        return this.svc.post(loc(locale), slug);
    }
    blogSearch(locale, q) {
        return this.svc.search(loc(locale), q);
    }
    blogSitemap(page) {
        return this.svc.sitemap(page);
    }
    blogAdConfig() {
        return this.svc.adConfig();
    }
};
exports.BlogPublicResolver = BlogPublicResolver;
__decorate([
    (0, graphql_1.Query)(() => [blog_models_1.BlogCategoryModel]),
    (0, blog_throttle_1.BlogLimit)('read', 120),
    __param(0, (0, graphql_1.Args)('locale')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], BlogPublicResolver.prototype, "blogCategories", null);
__decorate([
    (0, graphql_1.Query)(() => blog_models_1.BlogFeedModel),
    (0, blog_throttle_1.BlogLimit)('read', 120),
    __param(0, (0, graphql_1.Args)('locale')),
    __param(1, (0, graphql_1.Args)('category', { type: () => String, nullable: true })),
    __param(2, (0, graphql_1.Args)('cursor', { type: () => String, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], BlogPublicResolver.prototype, "blogFeed", null);
__decorate([
    (0, graphql_1.Query)(() => [blog_models_1.BlogPostCardModel]),
    (0, blog_throttle_1.BlogLimit)('read', 120),
    __param(0, (0, graphql_1.Args)('locale')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], BlogPublicResolver.prototype, "blogFeatured", null);
__decorate([
    (0, graphql_1.Query)(() => [blog_models_1.BlogPostCardModel]),
    (0, blog_throttle_1.BlogLimit)('read', 60),
    __param(0, (0, graphql_1.Args)('locale')),
    __param(1, (0, graphql_1.Args)('limit', { type: () => graphql_1.Int, defaultValue: 20 })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Number]),
    __metadata("design:returntype", Promise)
], BlogPublicResolver.prototype, "blogRecent", null);
__decorate([
    (0, graphql_1.Query)(() => blog_models_1.BlogPostResultModel),
    (0, blog_throttle_1.BlogLimit)('read', 120),
    __param(0, (0, graphql_1.Args)('locale')),
    __param(1, (0, graphql_1.Args)('slug')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], BlogPublicResolver.prototype, "blogPost", null);
__decorate([
    (0, graphql_1.Query)(() => [blog_models_1.BlogPostCardModel]),
    (0, blog_throttle_1.BlogLimit)('search', 20),
    __param(0, (0, graphql_1.Args)('locale')),
    __param(1, (0, graphql_1.Args)('q')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], BlogPublicResolver.prototype, "blogSearch", null);
__decorate([
    (0, graphql_1.Query)(() => blog_models_1.BlogSitemapPageModel),
    (0, blog_throttle_1.BlogLimit)('read', 30),
    __param(0, (0, graphql_1.Args)('page', { type: () => graphql_1.Int, defaultValue: 0 })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number]),
    __metadata("design:returntype", Promise)
], BlogPublicResolver.prototype, "blogSitemap", null);
__decorate([
    (0, graphql_1.Query)(() => blog_models_1.BlogAdConfigModel),
    (0, blog_throttle_1.BlogLimit)('read', 120),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BlogPublicResolver.prototype, "blogAdConfig", null);
exports.BlogPublicResolver = BlogPublicResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(blog_throttle_1.BlogPublicGuard),
    __metadata("design:paramtypes", [blog_public_service_1.BlogPublicService])
], BlogPublicResolver);
//# sourceMappingURL=blog.public.resolver.js.map