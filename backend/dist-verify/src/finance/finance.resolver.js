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
exports.FinanceResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const finance_service_1 = require("./finance.service");
const finance_models_1 = require("./finance.models");
let FinanceResolver = class FinanceResolver {
    finance;
    constructor(finance) {
        this.finance = finance;
    }
    profileFees(countryId, operation, operations, isPublic, search, includeAgency) {
        return this.finance.list({
            countryId,
            operation,
            operations,
            public: isPublic,
            search,
            includeAgency,
        });
    }
    agencyProfileFees(me) {
        return this.finance.listForAgency(me.id);
    }
    profileFee(id) {
        return this.finance.byId(Number(id));
    }
    profileFeeOptions() {
        return this.finance.options().map((o) => ({
            key: o.key,
            group: o.group,
            label: o.label,
            labelKey: o.labelKey,
        }));
    }
    saveProfileFee(input, me) {
        return this.finance.save(input, me.id);
    }
    deleteProfileFee(id, me) {
        return this.finance.remove(Number(id), me.id);
    }
};
exports.FinanceResolver = FinanceResolver;
__decorate([
    (0, graphql_1.Query)(() => [finance_models_1.ProfileFeeModel]),
    (0, permissions_decorator_1.Permissions)('profile-fees.view'),
    __param(0, (0, graphql_1.Args)('countryId', { type: () => graphql_1.Int, nullable: true })),
    __param(1, (0, graphql_1.Args)('operation', { type: () => finance_models_1.ProfileOperation, nullable: true })),
    __param(2, (0, graphql_1.Args)('operations', { type: () => [finance_models_1.ProfileOperation], nullable: true })),
    __param(3, (0, graphql_1.Args)('public', { nullable: true })),
    __param(4, (0, graphql_1.Args)('search', { nullable: true })),
    __param(5, (0, graphql_1.Args)('includeAgency', { nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Number, String, Array, Boolean, String, Boolean]),
    __metadata("design:returntype", Promise)
], FinanceResolver.prototype, "profileFees", null);
__decorate([
    (0, graphql_1.Query)(() => [finance_models_1.ProfileFeeModel]),
    (0, permissions_decorator_1.Permissions)('profile-fees.viewAgency'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], FinanceResolver.prototype, "agencyProfileFees", null);
__decorate([
    (0, graphql_1.Query)(() => finance_models_1.ProfileFeeModel),
    (0, permissions_decorator_1.Permissions)('profile-fees.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], FinanceResolver.prototype, "profileFee", null);
__decorate([
    (0, graphql_1.Query)(() => [finance_models_1.FeeOptionModel]),
    (0, permissions_decorator_1.Permissions)('profile-fees.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Array)
], FinanceResolver.prototype, "profileFeeOptions", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.ID),
    (0, permissions_decorator_1.Permissions)('profile-fees.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [finance_models_1.SaveProfileFeeInput, Object]),
    __metadata("design:returntype", Promise)
], FinanceResolver.prototype, "saveProfileFee", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('profile-fees.manage'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], FinanceResolver.prototype, "deleteProfileFee", null);
exports.FinanceResolver = FinanceResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [finance_service_1.FinanceService])
], FinanceResolver);
//# sourceMappingURL=finance.resolver.js.map