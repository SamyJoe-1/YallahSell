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
exports.MarginProfileResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const margin_profile_service_1 = require("./margin-profile.service");
const margin_profile_models_1 = require("./margin-profile.models");
let MarginProfileResolver = class MarginProfileResolver {
    profiles;
    constructor(profiles) {
        this.profiles = profiles;
    }
    marginProfiles(countryId, search) {
        return this.profiles.list({ countryId, search });
    }
    marginProfile(id) {
        return this.profiles.byId(Number(id));
    }
    agencyMarginProfiles(me) {
        return this.profiles.listForAgency(me.id);
    }
    saveMarginProfile(input, me) {
        return this.profiles.save(input, me.id);
    }
    deleteMarginProfile(id, me) {
        return this.profiles.remove(Number(id), me.id);
    }
};
exports.MarginProfileResolver = MarginProfileResolver;
__decorate([
    (0, graphql_1.Query)(() => [margin_profile_models_1.MarginProfileModel]),
    (0, permissions_decorator_1.Permissions)('margin-profiles.view'),
    __param(0, (0, graphql_1.Args)('countryId', { type: () => graphql_1.Int, nullable: true })),
    __param(1, (0, graphql_1.Args)('search', { nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String]),
    __metadata("design:returntype", Promise)
], MarginProfileResolver.prototype, "marginProfiles", null);
__decorate([
    (0, graphql_1.Query)(() => margin_profile_models_1.MarginProfileModel),
    (0, permissions_decorator_1.Permissions)('margin-profiles.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], MarginProfileResolver.prototype, "marginProfile", null);
__decorate([
    (0, graphql_1.Query)(() => [margin_profile_models_1.MarginProfileModel]),
    (0, permissions_decorator_1.Permissions)('margin-profiles.viewAgency'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], MarginProfileResolver.prototype, "agencyMarginProfiles", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('margin-profiles.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [margin_profile_models_1.SaveMarginProfileInput, Object]),
    __metadata("design:returntype", Promise)
], MarginProfileResolver.prototype, "saveMarginProfile", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('margin-profiles.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], MarginProfileResolver.prototype, "deleteMarginProfile", null);
exports.MarginProfileResolver = MarginProfileResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [margin_profile_service_1.MarginProfileService])
], MarginProfileResolver);
//# sourceMappingURL=margin-profile.resolver.js.map