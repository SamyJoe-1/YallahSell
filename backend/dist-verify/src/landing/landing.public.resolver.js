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
exports.LandingPublicResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const landing_public_service_1 = require("./landing.public.service");
const landing_funnel_service_1 = require("./landing.funnel.service");
const landing_store_service_1 = require("./landing.store.service");
const landing_store_domain_service_1 = require("./landing.store-domain.service");
const landing_store_models_1 = require("./landing.store.models");
const landing_store_checkout_service_1 = require("./landing.store-checkout.service");
const landing_safety_service_1 = require("./landing.safety.service");
const landing_models_1 = require("./landing.models");
let LandingPublicResolver = class LandingPublicResolver {
    service;
    funnel;
    stores;
    checkout;
    domains;
    safety;
    constructor(service, funnel, stores, checkout, domains, safety) {
        this.service = service;
        this.funnel = funnel;
        this.stores = stores;
        this.checkout = checkout;
        this.domains = domains;
        this.safety = safety;
    }
    storeHost(host) {
        return this.domains.resolveHost(host);
    }
    submitStoreOrder(input, ctx) {
        const { ip, country } = (0, current_user_decorator_1.requestMeta)(ctx.req);
        return this.checkout.submit(input, { ip: ip ?? null, country });
    }
    store(slug) {
        return this.stores.publicStore(slug);
    }
    storefrontAccess(store, landing) {
        return this.stores.access(store, landing);
    }
    storeSitemap() {
        return this.stores.sitemap();
    }
    trackLandingView(landingPageId, ctx) {
        const { ip, userAgent } = (0, current_user_decorator_1.requestMeta)(ctx.req);
        return this.funnel.view(landingPageId, ip, userAgent);
    }
    captureLandingLead(input, ctx) {
        const { ip } = (0, current_user_decorator_1.requestMeta)(ctx.req);
        return this.funnel.captureLead(input, ip);
    }
    landingPage(slug) {
        return this.service.page(slug);
    }
    submitLandingOrder(input, ctx) {
        const { ip, country } = (0, current_user_decorator_1.requestMeta)(ctx.req);
        return this.service.submitOrder(input, { ip: ip ?? null, country });
    }
};
exports.LandingPublicResolver = LandingPublicResolver;
__decorate([
    (0, graphql_1.Query)(() => landing_store_models_1.StoreHostModel, { nullable: true }),
    __param(0, (0, graphql_1.Args)('host')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], LandingPublicResolver.prototype, "storeHost", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_store_models_1.StoreOrderResultModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StoreOrderInput, Object]),
    __metadata("design:returntype", Promise)
], LandingPublicResolver.prototype, "submitStoreOrder", null);
__decorate([
    (0, graphql_1.Query)(() => landing_store_models_1.StorePublicModel, { nullable: true }),
    __param(0, (0, graphql_1.Args)('slug')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], LandingPublicResolver.prototype, "store", null);
__decorate([
    (0, graphql_1.Query)(() => landing_store_models_1.StorefrontAccessModel),
    __param(0, (0, graphql_1.Args)('store', { nullable: true })),
    __param(1, (0, graphql_1.Args)('landing', { nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], LandingPublicResolver.prototype, "storefrontAccess", null);
__decorate([
    (0, graphql_1.Query)(() => [landing_store_models_1.StoreSitemapEntryModel]),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], LandingPublicResolver.prototype, "storeSitemap", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)('landingPageId')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], LandingPublicResolver.prototype, "trackLandingView", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_models_1.LandingLeadInput, Object]),
    __metadata("design:returntype", Promise)
], LandingPublicResolver.prototype, "captureLandingLead", null);
__decorate([
    (0, graphql_1.Query)(() => landing_models_1.LandingPublicModel, { nullable: true }),
    __param(0, (0, graphql_1.Args)('slug')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], LandingPublicResolver.prototype, "landingPage", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_models_1.LandingOrderResultModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_models_1.LandingOrderInput, Object]),
    __metadata("design:returntype", Promise)
], LandingPublicResolver.prototype, "submitLandingOrder", null);
exports.LandingPublicResolver = LandingPublicResolver = __decorate([
    (0, graphql_1.Resolver)(),
    __metadata("design:paramtypes", [landing_public_service_1.LandingPublicService,
        landing_funnel_service_1.LandingFunnelService,
        landing_store_service_1.LandingStoreService,
        landing_store_checkout_service_1.LandingStoreCheckoutService,
        landing_store_domain_service_1.LandingStoreDomainService,
        landing_safety_service_1.LandingSafetyService])
], LandingPublicResolver);
//# sourceMappingURL=landing.public.resolver.js.map