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
exports.OperationPerformanceResolver = void 0;
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const reports_models_1 = require("../reports/reports.models");
const operation_performance_service_1 = require("./operation-performance.service");
const operation_performance_models_1 = require("./operation-performance.models");
let OperationPerformanceResolver = class OperationPerformanceResolver {
    service;
    authz;
    scope;
    constructor(service, authz, scope) {
        this.service = service;
        this.authz = authz;
        this.scope = scope;
    }
    async scopeFilter(filter, me) {
        const perms = await this.authz.getEffectivePermissions(me.id);
        if (perms.has('reports.view'))
            return this.scope.scopeReportFilter(me, filter);
        if (perms.has('reports.viewAgency'))
            return this.scope.scopeReportFilter(me, filter);
        if (perms.has('reports.viewOwn')) {
            return { ...filter, merchantId: String(me.id) };
        }
        if (perms.has('reports.viewOwnAgent')) {
            return { ...filter, agentId: String(me.id) };
        }
        throw app_exception_1.AppException.forbidden();
    }
    async operationPerformance(filter, me) {
        return this.service.cards(await this.scopeFilter(filter, me));
    }
    async operationPerformanceOrders(filter, page, me) {
        return this.service.ordersPage(await this.scopeFilter(filter, me), page);
    }
};
exports.OperationPerformanceResolver = OperationPerformanceResolver;
__decorate([
    (0, graphql_1.Query)(() => operation_performance_models_1.OperationPerformancePayloadModel, {
        description: 'Average time per order leg (call centre, logistics, payment) plus the order-state counts, for a window and set of filters. Same filter input and grants as `insights`.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [reports_models_1.ReportFilterInput, Object]),
    __metadata("design:returntype", Promise)
], OperationPerformanceResolver.prototype, "operationPerformance", null);
__decorate([
    (0, graphql_1.Query)(() => operation_performance_models_1.OpOrdersPageModel, {
        description: 'One page (max 100) of finished or still-open orders in the window, with every stage timestamp. Server-sorted on a whitelisted key.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, graphql_1.Args)('page')),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [reports_models_1.ReportFilterInput,
        operation_performance_models_1.OpOrdersPageInput, Object]),
    __metadata("design:returntype", Promise)
], OperationPerformanceResolver.prototype, "operationPerformanceOrders", null);
exports.OperationPerformanceResolver = OperationPerformanceResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [operation_performance_service_1.OperationPerformanceService,
        authz_service_1.AuthzService,
        merchant_scope_service_1.MerchantScopeService])
], OperationPerformanceResolver);
//# sourceMappingURL=operation-performance.resolver.js.map