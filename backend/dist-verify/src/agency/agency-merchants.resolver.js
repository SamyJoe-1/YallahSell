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
exports.AgencyMerchantsResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const app_exception_1 = require("../common/errors/app.exception");
const admin_agents_dto_1 = require("../admin/admin.agents.dto");
const agency_merchants_service_1 = require("./agency-merchants.service");
const agency_merchants_dto_1 = require("./agency-merchants.dto");
let AgencyMerchantsResolver = class AgencyMerchantsResolver {
    merchants;
    constructor(merchants) {
        this.merchants = merchants;
    }
    agencyMerchants(args, me) {
        return this.merchants.list(args, me.id);
    }
    agencyMerchant(id, me) {
        if (!/^[1-9]\d{0,17}$/.test(id))
            throw app_exception_1.AppException.notFound('That account does not exist.');
        return this.merchants.one(BigInt(id), me.id);
    }
    agencyCreateMerchant(input, me) {
        return this.merchants.create(input, me.id);
    }
    agencyUpdateMerchant(input, me) {
        return this.merchants.update(input, me.id);
    }
    agencySetMerchantActive(id, active, me) {
        return this.merchants.setActive(id, active, me.id);
    }
};
exports.AgencyMerchantsResolver = AgencyMerchantsResolver;
__decorate([
    (0, graphql_1.Query)(() => admin_agents_dto_1.AdminAgentPageModel),
    (0, permissions_decorator_1.Permissions)('agency.merchants.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [agency_merchants_dto_1.AgencyMerchantsArgs, Object]),
    __metadata("design:returntype", Promise)
], AgencyMerchantsResolver.prototype, "agencyMerchants", null);
__decorate([
    (0, graphql_1.Query)(() => admin_agents_dto_1.AdminAgentRowModel),
    (0, permissions_decorator_1.Permissions)('agency.merchants.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AgencyMerchantsResolver.prototype, "agencyMerchant", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('agency.merchants.create'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [agency_merchants_dto_1.CreateAgencyMerchantInput, Object]),
    __metadata("design:returntype", Promise)
], AgencyMerchantsResolver.prototype, "agencyCreateMerchant", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('agency.merchants.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [agency_merchants_dto_1.UpdateAgencyMerchantInput, Object]),
    __metadata("design:returntype", Promise)
], AgencyMerchantsResolver.prototype, "agencyUpdateMerchant", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('agency.merchants.setStatus'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, graphql_1.Args)('active', { type: () => Boolean })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Boolean, Object]),
    __metadata("design:returntype", Promise)
], AgencyMerchantsResolver.prototype, "agencySetMerchantActive", null);
exports.AgencyMerchantsResolver = AgencyMerchantsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [agency_merchants_service_1.AgencyMerchantsService])
], AgencyMerchantsResolver);
//# sourceMappingURL=agency-merchants.resolver.js.map