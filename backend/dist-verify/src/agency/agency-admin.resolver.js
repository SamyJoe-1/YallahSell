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
exports.AgencyAdminResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const auth_throttle_service_1 = require("../auth/auth-throttle.service");
const agency_admin_service_1 = require("./agency-admin.service");
const agency_public_service_1 = require("./agency-public.service");
const agency_models_1 = require("./agency.models");
let AgencyAdminResolver = class AgencyAdminResolver {
    admin;
    publicSvc;
    throttle;
    authz;
    constructor(admin, publicSvc, throttle, authz) {
        this.admin = admin;
        this.publicSvc = publicSvc;
        this.throttle = throttle;
        this.authz = authz;
    }
    agencyProfile(userId) {
        return this.admin.profile(BigInt(userId));
    }
    agencyMembers(agencyId, search, page, pageSize) {
        return this.admin.members(BigInt(agencyId), search ?? null, page, pageSize);
    }
    async agencyOptions(me) {
        const ok = await this.authz.hasAny(me.id, ['profile-fees.manage', 'margin-profiles.manage', 'agencies.manage', 'orders.viewAll', 'reports.view']);
        if (!ok)
            throw app_exception_1.AppException.forbidden();
        return this.admin.options();
    }
    agencyAttachableMerchants(search) {
        return this.admin.attachable(search ?? null);
    }
    enableAgency(userId, me) {
        return this.admin.enable(BigInt(userId), me.id);
    }
    disableAgency(userId, me) {
        return this.admin.disable(BigInt(userId), me.id);
    }
    saveAgencySettings(input, me) {
        return this.admin.saveSettings(input, me.id);
    }
    attachAgencyMerchants(input, me) {
        return this.admin.attach(BigInt(input.agencyId), input.userIds, me.id);
    }
    detachAgencyMerchants(input, me) {
        return this.admin.detach(BigInt(input.agencyId), input.userIds, me.id);
    }
    async agencyBranding(code, ctx) {
        await this.throttle.hit('agency-brand:ip', (0, current_user_decorator_1.requestMeta)(ctx.req).ip, 120, 600);
        return this.publicSvc.branding(code);
    }
    myAgencyContact(me) {
        return this.publicSvc.contactFor(me.id);
    }
};
exports.AgencyAdminResolver = AgencyAdminResolver;
__decorate([
    (0, graphql_1.Query)(() => agency_models_1.AgencyProfileModel),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('agencies.manage'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "agencyProfile", null);
__decorate([
    (0, graphql_1.Query)(() => agency_models_1.AgencyMemberPage),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('agencies.manage'),
    __param(0, (0, graphql_1.Args)('agencyId', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('search', { type: () => String, nullable: true })),
    __param(2, (0, graphql_1.Args)('page', { type: () => graphql_1.Int, defaultValue: 1 })),
    __param(3, (0, graphql_1.Args)('pageSize', { type: () => graphql_1.Int, defaultValue: 20 })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Number, Number]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "agencyMembers", null);
__decorate([
    (0, graphql_1.Query)(() => [agency_models_1.AgencyOptionModel]),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "agencyOptions", null);
__decorate([
    (0, graphql_1.Query)(() => agency_models_1.AgencyMemberPage),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('agencies.manage'),
    __param(0, (0, graphql_1.Args)('search', { type: () => String, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "agencyAttachableMerchants", null);
__decorate([
    (0, graphql_1.Mutation)(() => agency_models_1.AgencyProfileModel),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('agencies.manage'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "enableAgency", null);
__decorate([
    (0, graphql_1.Mutation)(() => agency_models_1.AgencyProfileModel),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('agencies.manage'),
    __param(0, (0, graphql_1.Args)('userId', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "disableAgency", null);
__decorate([
    (0, graphql_1.Mutation)(() => agency_models_1.AgencyProfileModel),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('agencies.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [agency_models_1.AgencySettingsInput, Object]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "saveAgencySettings", null);
__decorate([
    (0, graphql_1.Mutation)(() => agency_models_1.AgencyAttachResult),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('agencies.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [agency_models_1.AgencyMembersInput, Object]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "attachAgencyMerchants", null);
__decorate([
    (0, graphql_1.Mutation)(() => agency_models_1.AgencyAttachResult),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('agencies.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [agency_models_1.AgencyMembersInput, Object]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "detachAgencyMerchants", null);
__decorate([
    (0, graphql_1.Query)(() => agency_models_1.AgencyBrandingModel, { nullable: true }),
    __param(0, (0, graphql_1.Args)('code')),
    __param(1, (0, graphql_1.Context)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "agencyBranding", null);
__decorate([
    (0, graphql_1.Query)(() => agency_models_1.AgencyContactModel, { nullable: true }),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], AgencyAdminResolver.prototype, "myAgencyContact", null);
exports.AgencyAdminResolver = AgencyAdminResolver = __decorate([
    (0, graphql_1.Resolver)(),
    __metadata("design:paramtypes", [agency_admin_service_1.AgencyAdminService,
        agency_public_service_1.AgencyPublicService,
        auth_throttle_service_1.AuthThrottleService,
        authz_service_1.AuthzService])
], AgencyAdminResolver);
//# sourceMappingURL=agency-admin.resolver.js.map