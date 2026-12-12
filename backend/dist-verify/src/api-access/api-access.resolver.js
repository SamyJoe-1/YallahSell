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
exports.ApiAccessResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const graphql_2 = require("@nestjs/graphql");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const api_access_service_1 = require("./api-access.service");
const api_access_models_1 = require("./api-access.models");
const ACCESS = 'api-access.manage';
let ApiAccessIpArgs = class ApiAccessIpArgs {
    ip;
};
__decorate([
    (0, graphql_2.Field)(),
    (0, class_validator_1.IsIP)(),
    __metadata("design:type", String)
], ApiAccessIpArgs.prototype, "ip", void 0);
ApiAccessIpArgs = __decorate([
    (0, graphql_2.ArgsType)()
], ApiAccessIpArgs);
let ApiAccessResolver = class ApiAccessResolver {
    svc;
    constructor(svc) {
        this.svc = svc;
    }
    apiAccessKeys(a) {
        return this.svc.list({
            page: a.page,
            perPage: a.perPage,
            search: a.search,
            sort: a.sort,
            dir: a.dir === 'asc' ? 'asc' : 'desc',
            enabled: a.enabled,
            marketplace: a.marketplace,
        });
    }
    apiAccessLogs(a) {
        return this.svc.logs(BigInt(a.id), a.page, a.perPage, a.status);
    }
    apiAccessGenerate(a, me) {
        return this.svc.generate(BigInt(a.merchantId), me.id);
    }
    apiAccessRegenerate(a, me) {
        return this.svc.regenerate(BigInt(a.id), me.id);
    }
    async apiAccessSetEnabled(a) {
        await this.svc.setEnabled(BigInt(a.id), a.enabled);
        return true;
    }
    async apiAccessSetMarketplace(a) {
        await this.svc.setMarketplace(BigInt(a.id), a.enabled);
        return true;
    }
    async apiAccessSetBulkOrders(a) {
        await this.svc.setBulkOrders(BigInt(a.id), a.enabled);
        return true;
    }
    async apiAccessSetLimit(a) {
        await this.svc.setLimit(BigInt(a.id), a.limit);
        return true;
    }
    async apiAccessDelete(a, me) {
        await this.svc.remove(BigInt(a.id), me.id);
        return true;
    }
    async apiAccessUnblock(a) {
        await this.svc.unblock(BigInt(a.id));
        return true;
    }
    async apiAccessUnblockIp(a) {
        await this.svc.unblockIp(a.ip);
        return true;
    }
};
exports.ApiAccessResolver = ApiAccessResolver;
__decorate([
    (0, graphql_1.Query)(() => api_access_models_1.ApiAccessKeyPageModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_access_models_1.ApiAccessListArgs]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessKeys", null);
__decorate([
    (0, graphql_1.Query)(() => api_access_models_1.ApiAccessLogPageModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_access_models_1.ApiAccessLogsArgs]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessLogs", null);
__decorate([
    (0, graphql_1.Mutation)(() => api_access_models_1.ApiAccessSecretModel, {
        description: 'Create the merchant’s key. The plaintext is returned ONCE.',
    }),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_access_models_1.ApiAccessMerchantArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessGenerate", null);
__decorate([
    (0, graphql_1.Mutation)(() => api_access_models_1.ApiAccessSecretModel, {
        description: 'Replace the secret. The old key stops working. Plaintext returned ONCE.',
    }),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_access_models_1.ApiAccessIdArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessRegenerate", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_access_models_1.ApiAccessEnabledArgs]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessSetEnabled", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_access_models_1.ApiAccessEnabledArgs]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessSetMarketplace", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_access_models_1.ApiAccessEnabledArgs]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessSetBulkOrders", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_access_models_1.ApiAccessLimitArgs]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessSetLimit", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_access_models_1.ApiAccessIdArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessDelete", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, { description: 'Clear an auto-block and this hour’s counter.' }),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_access_models_1.ApiAccessIdArgs]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessUnblock", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, { description: 'Lift a temporary IP ban.' }),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ApiAccessIpArgs]),
    __metadata("design:returntype", Promise)
], ApiAccessResolver.prototype, "apiAccessUnblockIp", null);
exports.ApiAccessResolver = ApiAccessResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)(ACCESS),
    __metadata("design:paramtypes", [api_access_service_1.ApiAccessService])
], ApiAccessResolver);
//# sourceMappingURL=api-access.resolver.js.map