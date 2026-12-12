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
exports.CatalogResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const graphql_2 = require("@nestjs/graphql");
const catalog_service_1 = require("./catalog.service");
const catalog_search_service_1 = require("./catalog.search.service");
const catalog_product_service_1 = require("./catalog.product.service");
const catalog_service_request_service_1 = require("./catalog.service-request.service");
const catalog_inputs_1 = require("./dto/catalog.inputs");
const catalog_models_1 = require("./catalog.models");
let BadgeFacetModel = class BadgeFacetModel {
    badge;
    title;
};
__decorate([
    (0, graphql_2.Field)(),
    __metadata("design:type", String)
], BadgeFacetModel.prototype, "badge", void 0);
__decorate([
    (0, graphql_2.Field)(),
    __metadata("design:type", String)
], BadgeFacetModel.prototype, "title", void 0);
BadgeFacetModel = __decorate([
    (0, graphql_2.ObjectType)('BadgeFacet')
], BadgeFacetModel);
let ServiceRequestResultModel = class ServiceRequestResultModel {
    id;
    duplicate;
};
__decorate([
    (0, graphql_2.Field)(),
    __metadata("design:type", String)
], ServiceRequestResultModel.prototype, "id", void 0);
__decorate([
    (0, graphql_2.Field)(),
    __metadata("design:type", Boolean)
], ServiceRequestResultModel.prototype, "duplicate", void 0);
ServiceRequestResultModel = __decorate([
    (0, graphql_2.ObjectType)('ServiceRequestResult')
], ServiceRequestResultModel);
let SitemapEntryModel = class SitemapEntryModel {
    id;
    slug;
    updatedAt;
};
__decorate([
    (0, graphql_2.Field)(() => graphql_2.Int),
    __metadata("design:type", Number)
], SitemapEntryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_2.Field)(),
    __metadata("design:type", String)
], SitemapEntryModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_2.Field)(),
    __metadata("design:type", String)
], SitemapEntryModel.prototype, "updatedAt", void 0);
SitemapEntryModel = __decorate([
    (0, graphql_2.ObjectType)('SitemapEntry')
], SitemapEntryModel);
let CatalogFacetsModel = class CatalogFacetsModel {
    categories;
    countries;
    collections;
    badges;
    minPrice;
    maxPrice;
};
__decorate([
    (0, graphql_2.Field)(() => [catalog_models_1.CategoryTileModel]),
    __metadata("design:type", Array)
], CatalogFacetsModel.prototype, "categories", void 0);
__decorate([
    (0, graphql_2.Field)(() => [catalog_models_1.CountryTileModel]),
    __metadata("design:type", Array)
], CatalogFacetsModel.prototype, "countries", void 0);
__decorate([
    (0, graphql_2.Field)(() => [catalog_models_1.CollectionTileModel]),
    __metadata("design:type", Array)
], CatalogFacetsModel.prototype, "collections", void 0);
__decorate([
    (0, graphql_2.Field)(() => [BadgeFacetModel]),
    __metadata("design:type", Array)
], CatalogFacetsModel.prototype, "badges", void 0);
__decorate([
    (0, graphql_2.Field)(() => graphql_2.Int),
    __metadata("design:type", Number)
], CatalogFacetsModel.prototype, "minPrice", void 0);
__decorate([
    (0, graphql_2.Field)(() => graphql_2.Int),
    __metadata("design:type", Number)
], CatalogFacetsModel.prototype, "maxPrice", void 0);
CatalogFacetsModel = __decorate([
    (0, graphql_2.ObjectType)('CatalogFacets')
], CatalogFacetsModel);
let CatalogResolver = class CatalogResolver {
    catalog;
    search;
    product;
    serviceRequests;
    constructor(catalog, search, product, serviceRequests) {
        this.catalog = catalog;
        this.search = search;
        this.product = product;
        this.serviceRequests = serviceRequests;
    }
    async catalogHome(locale) {
        return this.catalog.homePage(locale);
    }
    async catalogProducts(args) {
        return this.catalog.products(args);
    }
    async catalogFacets(locale) {
        return this.catalog.facets(locale);
    }
    async catalogProduct(slug, locale) {
        return this.product.bySlug(slug, locale);
    }
    async catalogPrivateProduct(token, slug, locale) {
        return this.product.byPrivateToken(token, slug, locale);
    }
    async submitServiceRequest(input, ctx) {
        const raw = ctx?.req?.user?.sub;
        const userId = raw === undefined || raw === null || raw === '' ? null : BigInt(raw);
        return this.serviceRequests.submit(input, userId);
    }
    async catalogSearchSuggest(args) {
        return this.search.suggest(args.q, args.locale, args.limit);
    }
    async catalogSitemapSlugs(afterId, take) {
        const rows = await this.catalog.slugsForSitemap(Math.max(0, afterId), Math.min(Math.max(1, take), 5000));
        return rows.map((r) => ({
            id: r.id,
            slug: r.slug,
            updatedAt: r.updatedAt.toISOString(),
        }));
    }
};
exports.CatalogResolver = CatalogResolver;
__decorate([
    (0, graphql_1.Query)(() => catalog_models_1.HomePageModel),
    __param(0, (0, graphql_1.Args)('locale', { type: () => catalog_models_1.Locale, defaultValue: catalog_models_1.Locale.en })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], CatalogResolver.prototype, "catalogHome", null);
__decorate([
    (0, graphql_1.Query)(() => catalog_models_1.ProductConnectionModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [catalog_inputs_1.ProductsArgs]),
    __metadata("design:returntype", Promise)
], CatalogResolver.prototype, "catalogProducts", null);
__decorate([
    (0, graphql_1.Query)(() => CatalogFacetsModel),
    __param(0, (0, graphql_1.Args)('locale', { type: () => catalog_models_1.Locale, defaultValue: catalog_models_1.Locale.en })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], CatalogResolver.prototype, "catalogFacets", null);
__decorate([
    (0, graphql_1.Query)(() => catalog_models_1.ProductDetailModel, { nullable: true }),
    __param(0, (0, graphql_1.Args)('slug')),
    __param(1, (0, graphql_1.Args)('locale', { type: () => catalog_models_1.Locale, defaultValue: catalog_models_1.Locale.en })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], CatalogResolver.prototype, "catalogProduct", null);
__decorate([
    (0, graphql_1.Query)(() => catalog_models_1.ProductDetailModel, { nullable: true }),
    __param(0, (0, graphql_1.Args)('token')),
    __param(1, (0, graphql_1.Args)('slug')),
    __param(2, (0, graphql_1.Args)('locale', { type: () => catalog_models_1.Locale, defaultValue: catalog_models_1.Locale.en })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", Promise)
], CatalogResolver.prototype, "catalogPrivateProduct", null);
__decorate([
    (0, graphql_1.Mutation)(() => ServiceRequestResultModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_2.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [catalog_inputs_1.ServiceRequestInput, Object]),
    __metadata("design:returntype", Promise)
], CatalogResolver.prototype, "submitServiceRequest", null);
__decorate([
    (0, graphql_1.Query)(() => [catalog_models_1.SearchSuggestionModel]),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [catalog_inputs_1.SearchArgs]),
    __metadata("design:returntype", Promise)
], CatalogResolver.prototype, "catalogSearchSuggest", null);
__decorate([
    (0, graphql_1.Query)(() => [SitemapEntryModel]),
    __param(0, (0, graphql_1.Args)('afterId', { type: () => graphql_2.Int, defaultValue: 0 })),
    __param(1, (0, graphql_1.Args)('take', { type: () => graphql_2.Int, defaultValue: 1000 })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, Number]),
    __metadata("design:returntype", Promise)
], CatalogResolver.prototype, "catalogSitemapSlugs", null);
exports.CatalogResolver = CatalogResolver = __decorate([
    (0, graphql_1.Resolver)(),
    __metadata("design:paramtypes", [catalog_service_1.CatalogService,
        catalog_search_service_1.CatalogSearchService,
        catalog_product_service_1.CatalogProductService,
        catalog_service_request_service_1.CatalogServiceRequestService])
], CatalogResolver);
//# sourceMappingURL=catalog.resolver.js.map