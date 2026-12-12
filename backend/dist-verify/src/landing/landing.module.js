"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LandingModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const geo_module_1 = require("../geo/geo.module");
const orders_module_1 = require("../orders/orders.module");
const pricing_module_1 = require("../pricing/pricing.module");
const storefront_module_1 = require("../cache-admin/storefront.module");
const landing_resolver_1 = require("./landing.resolver");
const landing_public_resolver_1 = require("./landing.public.resolver");
const landing_service_1 = require("./landing.service");
const landing_public_service_1 = require("./landing.public.service");
const landing_guard_service_1 = require("./landing.guard.service");
const landing_safety_service_1 = require("./landing.safety.service");
const landing_funnel_service_1 = require("./landing.funnel.service");
const landing_leads_service_1 = require("./landing.leads.service");
const landing_store_service_1 = require("./landing.store.service");
const landing_store_checkout_service_1 = require("./landing.store-checkout.service");
const landing_store_domain_service_1 = require("./landing.store-domain.service");
const store_domain_cloudflare_1 = require("./store-domain.cloudflare");
const store_domain_provisioner_1 = require("./store-domain.provisioner");
const store_billing_module_1 = require("../store-billing/store-billing.module");
let LandingModule = class LandingModule {
};
exports.LandingModule = LandingModule;
exports.LandingModule = LandingModule = __decorate([
    (0, common_1.Module)({
        imports: [
            cache_module_1.CacheModule,
            auth_module_1.AuthModule,
            authz_module_1.AuthzModule,
            geo_module_1.GeoModule,
            orders_module_1.OrdersModule,
            pricing_module_1.PricingModule,
            storefront_module_1.StorefrontModule,
            store_billing_module_1.StoreBillingModule,
        ],
        providers: [
            landing_resolver_1.LandingResolver,
            landing_public_resolver_1.LandingPublicResolver,
            landing_service_1.LandingService,
            landing_public_service_1.LandingPublicService,
            landing_guard_service_1.LandingGuardService,
            landing_safety_service_1.LandingSafetyService,
            landing_funnel_service_1.LandingFunnelService,
            landing_leads_service_1.LandingLeadsService,
            landing_store_service_1.LandingStoreService,
            landing_store_checkout_service_1.LandingStoreCheckoutService,
            landing_store_domain_service_1.LandingStoreDomainService,
            store_domain_cloudflare_1.StoreDomainCloudflare,
            store_domain_provisioner_1.StoreDomainProvisioner,
        ],
        exports: [landing_service_1.LandingService],
    })
], LandingModule);
//# sourceMappingURL=landing.module.js.map