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
exports.LandingResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const landing_service_1 = require("./landing.service");
const landing_leads_service_1 = require("./landing.leads.service");
const landing_store_service_1 = require("./landing.store.service");
const landing_store_domain_service_1 = require("./landing.store-domain.service");
const landing_safety_service_1 = require("./landing.safety.service");
const landing_safety_models_1 = require("./landing.safety.models");
const landing_store_models_1 = require("./landing.store.models");
const landing_models_1 = require("./landing.models");
let LandingResolver = class LandingResolver {
    service;
    leads;
    stores;
    domains;
    safety;
    constructor(service, leads, stores, domains, safety) {
        this.service = service;
        this.leads = leads;
        this.stores = stores;
        this.domains = domains;
        this.safety = safety;
    }
    duplicateLandingPage(id, me) {
        return this.service.duplicate(id, me.id);
    }
    landingLeads(args, me) {
        return this.leads.list(args, me.id);
    }
    convertLandingLead(id, me) {
        return this.leads.convert(id, me.id);
    }
    dismissLandingLead(id, me) {
        return this.leads.dismiss(id, me.id);
    }
    storeSettings(args, me) {
        return this.stores.settings(me.id, args.merchantId, args.storeId);
    }
    storePreview(args, me) {
        return this.stores.preview(me.id, args.merchantId, args.storeId);
    }
    saveStore(input, me) {
        return this.stores.save(input, me.id);
    }
    async deleteStore(args, me) {
        await this.domains.remove(me.id, args.merchantId, args.storeId);
        return this.stores.deleteStore(me.id, args.merchantId, args.storeId);
    }
    storeDomain(args, me) {
        return this.domains.info(me.id, args.merchantId, args.storeId);
    }
    connectStoreDomain(input, me) {
        return this.domains.connect(input.hostname, me.id, input.merchantId, input.storeId);
    }
    checkStoreDomain(args, me) {
        return this.domains.check(me.id, args.merchantId, false, args.storeId);
    }
    removeStoreDomain(args, me) {
        return this.domains.remove(me.id, args.merchantId, args.storeId);
    }
    setStorePages(input, me) {
        return this.stores.setPages(input, me.id);
    }
    setStoreCategories(input, me) {
        return this.stores.setCategories(input, me.id);
    }
    storesList(args, me) {
        return this.stores.list(args, me.id);
    }
    blockedPhones(args, me) {
        return this.safety.blockedPhones(args, me.id);
    }
    blockPhone(input, me) {
        return this.safety.block(input, me.id);
    }
    unblockPhone(id, me) {
        return this.safety.unblock(id, me.id);
    }
    abuseBlocks(args, me) {
        return this.safety.abuseBlocks(args, me.id);
    }
    liftAbuseBlock(id, me) {
        return this.safety.liftAbuseBlock(id, me.id);
    }
    setStoreProtection(input, me) {
        return this.stores.setProtection(input, me.id);
    }
    setStoreActive(merchantId, active, me, storeId) {
        return this.stores.setActive(merchantId, active, me.id, storeId);
    }
    setStoreTrusted(merchantId, trusted, me, storeId) {
        return this.stores.setTrusted(merchantId, trusted, me.id, storeId);
    }
    landingPages(args, me) {
        return this.service.list(args, me.id);
    }
    landingPageDetail(id, me) {
        return this.service.detail(id, me.id);
    }
    landingPickerFilters() {
        return this.service.pickerFilters();
    }
    landingProductPicker(args, me) {
        return this.service.productSearch(args, me.id);
    }
    landingPageSeed(args, me) {
        return this.service.seed(args, me.id);
    }
    saveLandingPage(input, me) {
        return this.service.save(input, me.id);
    }
    reviewLandingPage(input, me) {
        return this.service.review(input, me.id);
    }
    reopenLandingPage(id, me) {
        return this.service.reopen(id, me.id);
    }
};
exports.LandingResolver = LandingResolver;
__decorate([
    (0, graphql_1.Mutation)(() => landing_models_1.LandingRowModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "duplicateLandingPage", null);
__decorate([
    (0, graphql_1.Query)(() => landing_models_1.LandingLeadListModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_models_1.LandingLeadArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "landingLeads", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_models_1.LandingLeadConvertModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "convertLandingLead", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "dismissLandingLead", null);
__decorate([
    (0, graphql_1.Query)(() => landing_store_models_1.StoreSettingsModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StoreSettingsArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "storeSettings", null);
__decorate([
    (0, graphql_1.Query)(() => landing_store_models_1.StorePublicModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StoreSettingsArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "storePreview", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_store_models_1.StoreSettingsModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.SaveStoreInput, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "saveStore", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StoreSettingsArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "deleteStore", null);
__decorate([
    (0, graphql_1.Query)(() => landing_store_models_1.StoreDomainInfoModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StoreSettingsArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "storeDomain", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_store_models_1.StoreDomainInfoModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.ConnectStoreDomainInput, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "connectStoreDomain", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_store_models_1.StoreDomainInfoModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StoreSettingsArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "checkStoreDomain", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_store_models_1.StoreDomainInfoModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StoreSettingsArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "removeStoreDomain", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StorePagesInput, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "setStorePages", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StoreCategoriesInput, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "setStoreCategories", null);
__decorate([
    (0, graphql_1.Query)(() => landing_store_models_1.StoreListModel, { name: 'stores' }),
    (0, permissions_decorator_1.Permissions)('landing-pages.viewAll'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StoreListArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "storesList", null);
__decorate([
    (0, graphql_1.Query)(() => landing_safety_models_1.BlockedPhoneListModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_safety_models_1.BlockedPhoneArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "blockedPhones", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_safety_models_1.BlockPhoneInput, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "blockPhone", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "unblockPhone", null);
__decorate([
    (0, graphql_1.Query)(() => landing_safety_models_1.AbuseBlockListModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_safety_models_1.AbuseBlockArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "abuseBlocks", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "liftAbuseBlock", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_store_models_1.StoreSettingsModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_store_models_1.StoreProtectionInput, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "setStoreProtection", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('landing-pages.review'),
    __param(0, (0, graphql_1.Args)('merchantId')),
    __param(1, (0, graphql_1.Args)('active')),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __param(3, (0, graphql_1.Args)('storeId', { nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Boolean, Object, String]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "setStoreActive", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('landing-pages.review'),
    __param(0, (0, graphql_1.Args)('merchantId')),
    __param(1, (0, graphql_1.Args)('trusted')),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __param(3, (0, graphql_1.Args)('storeId', { nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Boolean, Object, String]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "setStoreTrusted", null);
__decorate([
    (0, graphql_1.Query)(() => landing_models_1.LandingPageListModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_models_1.LandingListArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "landingPages", null);
__decorate([
    (0, graphql_1.Query)(() => landing_models_1.LandingDetailModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "landingPageDetail", null);
__decorate([
    (0, graphql_1.Query)(() => landing_models_1.LandingPickerFiltersModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "landingPickerFilters", null);
__decorate([
    (0, graphql_1.Query)(() => [landing_models_1.LandingProductCardModel]),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_models_1.LandingProductSearchArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "landingProductPicker", null);
__decorate([
    (0, graphql_1.Query)(() => landing_models_1.LandingSeedModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_models_1.LandingSeedArgs, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "landingPageSeed", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_models_1.LandingRowModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_models_1.SaveLandingPageInput, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "saveLandingPage", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_models_1.LandingRowModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.review'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [landing_models_1.ReviewLandingPageInput, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "reviewLandingPage", null);
__decorate([
    (0, graphql_1.Mutation)(() => landing_models_1.LandingRowModel),
    (0, permissions_decorator_1.Permissions)('landing-pages.review'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], LandingResolver.prototype, "reopenLandingPage", null);
exports.LandingResolver = LandingResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [landing_service_1.LandingService,
        landing_leads_service_1.LandingLeadsService,
        landing_store_service_1.LandingStoreService,
        landing_store_domain_service_1.LandingStoreDomainService,
        landing_safety_service_1.LandingSafetyService])
], LandingResolver);
//# sourceMappingURL=landing.resolver.js.map