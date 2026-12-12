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
exports.AgentsPerformanceResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const agent_team_1 = require("../authz/agent-team");
const prisma_service_1 = require("../prisma/prisma.service");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const app_exception_1 = require("../common/errors/app.exception");
const admin_models_1 = require("../admin/admin.models");
const reports_models_1 = require("../reports/reports.models");
const agents_performance_service_1 = require("./agents-performance.service");
const agents_performance_export_service_1 = require("./agents-performance-export.service");
const agents_performance_models_1 = require("./agents-performance.models");
let AgentsPerformanceResolver = class AgentsPerformanceResolver {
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
    async agentsPerformance(filter, me) {
        return this.service.agentsPerformance(await this.scopeFilter(filter, me));
    }
    async agentsPerformanceStartExport(filter, format, me) {
        if (format !== reports_models_1.ReportExportFormat.PDF) {
            throw app_exception_1.AppException.validation('Only PDF is generated server-side; xlsx is built in the browser.');
        }
        return this.exports.start(me.id, await this.scopeFilter(filter, me));
    }
    agentsPerformanceExportJob(id, me) {
        return this.exports.job(id, me.id);
    }
};
exports.AgentsPerformanceResolver = AgentsPerformanceResolver;
__decorate([
    (0, graphql_1.Query)(() => agents_performance_models_1.AgentPerfPayloadModel, {
        description: 'Agent performance for a window and set of filters: the desk summary, the per-agent scorecard, the daily desk board and the agent-by-day detail. Same filter input and same grants as `report` / `insights`.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [reports_models_1.ReportFilterInput, Object]),
    __metadata("design:returntype", Promise)
], AgentsPerformanceResolver.prototype, "agentsPerformance", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ExportJobModel, {
        description: 'Generate a structured PDF of the current agent performance view. xlsx is produced client-side.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, graphql_1.Args)('format', { type: () => reports_models_1.ReportExportFormat })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [reports_models_1.ReportFilterInput, String, Object]),
    __metadata("design:returntype", Promise)
], AgentsPerformanceResolver.prototype, "agentsPerformanceStartExport", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.ExportJobModel, {
        description: 'Poll an agent performance export job started with agentsPerformanceStartExport.',
    }),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], AgentsPerformanceResolver.prototype, "agentsPerformanceExportJob", null);
exports.AgentsPerformanceResolver = AgentsPerformanceResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [agents_performance_service_1.AgentsPerformanceService,
        agents_performance_export_service_1.AgentsPerformanceExportService,
        authz_service_1.AuthzService,
        prisma_service_1.PrismaService,
        merchant_scope_service_1.MerchantScopeService])
], AgentsPerformanceResolver);
//# sourceMappingURL=agents-performance.resolver.js.map