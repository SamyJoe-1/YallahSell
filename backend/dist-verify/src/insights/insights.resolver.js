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
exports.InsightsResolver = void 0;
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const agent_team_1 = require("../authz/agent-team");
const prisma_service_1 = require("../prisma/prisma.service");
const app_exception_1 = require("../common/errors/app.exception");
const admin_models_1 = require("../admin/admin.models");
const reports_models_1 = require("../reports/reports.models");
const insights_service_1 = require("./insights.service");
const insights_export_service_1 = require("./insights-export.service");
const insights_models_1 = require("./insights.models");
let InsightsResolver = class InsightsResolver {
    service;
    exports;
    authz;
    prisma;
    scope;
    constructor(service, exports, authz, prisma, scope) {
        this.service = service;
        this.exports = exports;
        this.authz = authz;
        this.prisma = prisma;
        this.scope = scope;
    }
    async scopeFilter(filter, me) {
        const perms = await this.authz.getEffectivePermissions(me.id);
        if (perms.has('reports.view'))
            return this.scope.scopeReportFilter(me, filter);
        if (perms.has('reports.viewAgency'))
            return this.scope.scopeReportFilter(me, filter);
        if (perms.has('agents.viewReports') &&
            filter.agentId &&
            filter.agentId !== String(me.id)) {
            if (!/^[1-9]\d{0,17}$/.test(filter.agentId) ||
                !(await (0, agent_team_1.isAgentTeamMember)(this.prisma, BigInt(filter.agentId)))) {
                throw app_exception_1.AppException.forbidden();
            }
            return filter;
        }
        if (perms.has('reports.viewOwn')) {
            return { ...filter, merchantId: String(me.id) };
        }
        if (perms.has('reports.viewOwnAgent')) {
            return { ...filter, agentId: String(me.id) };
        }
        throw app_exception_1.AppException.forbidden();
    }
    canViewNames(me) {
        return this.authz.hasAll(me.id, ['users.viewPii']);
    }
    async insights(filter, me) {
        const scoped = await this.scopeFilter(filter, me);
        return this.service.insights(scoped, await this.canViewNames(me));
    }
    async insightsStartExport(filter, format, me) {
        if (format !== reports_models_1.ReportExportFormat.PDF) {
            throw app_exception_1.AppException.validation('Only PDF is generated server-side; xlsx is built in the browser.');
        }
        const scoped = await this.scopeFilter(filter, me);
        return this.exports.start(me.id, scoped, await this.canViewNames(me));
    }
    insightsExportJob(id, me) {
        return this.exports.job(id, me.id);
    }
};
exports.InsightsResolver = InsightsResolver;
__decorate([
    (0, graphql_1.Query)(() => insights_models_1.InsightsPayloadModel, {
        description: 'Operational health for a window and set of filters: the settlement rates, the status breakdown, the call-center leaderboard and the call-load grid. Same filter input and same grants as `report`.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [reports_models_1.ReportFilterInput, Object]),
    __metadata("design:returntype", Promise)
], InsightsResolver.prototype, "insights", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ExportJobModel, {
        description: 'Generate a structured PDF of the current insights view (every figure, every row). xlsx is produced client-side.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, graphql_1.Args)('format', { type: () => reports_models_1.ReportExportFormat })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [reports_models_1.ReportFilterInput, String, Object]),
    __metadata("design:returntype", Promise)
], InsightsResolver.prototype, "insightsStartExport", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.ExportJobModel, {
        description: 'Poll an insights export job started with insightsStartExport.',
    }),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], InsightsResolver.prototype, "insightsExportJob", null);
exports.InsightsResolver = InsightsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [insights_service_1.InsightsService,
        insights_export_service_1.InsightsExportService,
        authz_service_1.AuthzService,
        prisma_service_1.PrismaService,
        merchant_scope_service_1.MerchantScopeService])
], InsightsResolver);
//# sourceMappingURL=insights.resolver.js.map