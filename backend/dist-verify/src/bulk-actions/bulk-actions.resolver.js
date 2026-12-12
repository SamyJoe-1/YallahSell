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
exports.BulkActionsResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const bulk_actions_service_1 = require("./bulk-actions.service");
const bulk_actions_constants_1 = require("./bulk-actions.constants");
const bulk_actions_models_1 = require("./bulk-actions.models");
let BulkActionsResolver = class BulkActionsResolver {
    bulk;
    authz;
    constructor(bulk, authz) {
        this.bulk = bulk;
        this.authz = authz;
    }
    async gate(me, action) {
        if (!bulk_actions_constants_1.BULK_ACTIONS.includes(action)) {
            throw app_exception_1.AppException.validation('Unknown bulk action.');
        }
        const a = action;
        if (!(await this.authz.hasAll(me.id, [bulk_actions_constants_1.BULK_GATE_PERMISSION, bulk_actions_constants_1.BULK_PERMISSION[a]]))) {
            throw app_exception_1.AppException.forbidden(`You do not have permission to bulk-update ${a === 'price' ? 'prices' : a === 'stock' ? 'stock' : 'product status'}.`);
        }
        return a;
    }
    async bulkActionColumns(action, me) {
        return (0, bulk_actions_constants_1.bulkColumns)(await this.gate(me, action));
    }
    async bulkActionMerchants(action, me, search) {
        await this.gate(me, action);
        return this.bulk.merchants(search ?? null, await this.authz.hasAll(me.id, ['users.viewPii']));
    }
    async bulkActionRun(input, me) {
        const action = await this.gate(me, input.action);
        return this.bulk.run({
            action,
            markets: input.markets,
            merchantId: input.merchantId ?? null,
            rows: input.rows,
        }, me.id);
    }
};
exports.BulkActionsResolver = BulkActionsResolver;
__decorate([
    (0, graphql_1.Query)(() => [bulk_actions_models_1.BulkActionColumnModel]),
    __param(0, (0, graphql_1.Args)('action')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], BulkActionsResolver.prototype, "bulkActionColumns", null);
__decorate([
    (0, graphql_1.Query)(() => [bulk_actions_models_1.BulkActionMerchantModel]),
    __param(0, (0, graphql_1.Args)('action')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __param(2, (0, graphql_1.Args)('search', { nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, String]),
    __metadata("design:returntype", Promise)
], BulkActionsResolver.prototype, "bulkActionMerchants", null);
__decorate([
    (0, graphql_1.Mutation)(() => bulk_actions_models_1.BulkActionResultModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bulk_actions_models_1.BulkActionRunInput, Object]),
    __metadata("design:returntype", Promise)
], BulkActionsResolver.prototype, "bulkActionRun", null);
exports.BulkActionsResolver = BulkActionsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __metadata("design:paramtypes", [bulk_actions_service_1.BulkActionsService,
        authz_service_1.AuthzService])
], BulkActionsResolver);
//# sourceMappingURL=bulk-actions.resolver.js.map