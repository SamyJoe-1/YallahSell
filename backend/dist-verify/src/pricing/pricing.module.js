"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PricingModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const storefront_module_1 = require("../cache-admin/storefront.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const activity_module_1 = require("../activity/activity.module");
const pricing_resolver_1 = require("./pricing.resolver");
const pricing_service_1 = require("./pricing.service");
const sell_price_service_1 = require("./sell-price.service");
const sell_rules_service_1 = require("./sell-rules.service");
const margin_profile_service_1 = require("./margin-profile.service");
const margin_profile_resolver_1 = require("./margin-profile.resolver");
let PricingModule = class PricingModule {
};
exports.PricingModule = PricingModule;
exports.PricingModule = PricingModule = __decorate([
    (0, common_1.Module)({
        imports: [cache_module_1.CacheModule, storefront_module_1.StorefrontModule, auth_module_1.AuthModule, authz_module_1.AuthzModule, activity_module_1.ActivityModule],
        providers: [
            pricing_resolver_1.PricingResolver,
            pricing_service_1.PricingService,
            sell_price_service_1.SellPriceService,
            sell_rules_service_1.SellRulesService,
            margin_profile_service_1.MarginProfileService,
            margin_profile_resolver_1.MarginProfileResolver,
        ],
        exports: [sell_price_service_1.SellPriceService, sell_rules_service_1.SellRulesService],
    })
], PricingModule);
//# sourceMappingURL=pricing.module.js.map