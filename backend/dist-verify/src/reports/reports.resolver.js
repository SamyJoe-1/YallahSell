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
exports.ReportsResolver = void 0;
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const admin_models_1 = require("../admin/admin.models");
const reports_service_1 = require("./reports.service");
const report_export_service_1 = require("./report-export.service");
const reports_models_1 = require("./reports.models");
let ReportsResolver = class ReportsResolver {
    reports;
    exports;
    authz;
    scope;
    constructor(reports, exports, authz, scope) {
        this.reports = reports;
        this.exports = exports;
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
        throw app_exception_1.AppException.forbidden();
    }
    async report(filter, me) {
        return this.reports.report(await this.scopeFilter(filter, me));
    }
    async reportsStartExport(filter, format, me) {
        if (format !== reports_models_1.ReportExportFormat.PDF) {
            throw app_exception_1.AppException.validation('Only PDF is generated server-side; xlsx is built in the browser.');
        }
        return this.exports.start(me.id, await this.scopeFilter(filter, me));
    }
    reportsExportJob(id, me) {
        return this.exports.job(id, me.id);
    }
};
exports.ReportsResolver = ReportsResolver;
__decorate([
    (0, graphql_1.Query)(() => reports_models_1.ReportPayloadModel, {
        description: 'Revenue, orders, fulfilment and the market / product breakdowns for a window and set of filters. `reports.view` sees every merchant; `reports.viewOwn` is force-scoped to the caller.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [reports_models_1.ReportFilterInput, Object]),
    __metadata("design:returntype", Promise)
], ReportsResolver.prototype, "report", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ExportJobModel, {
        description: 'Generate a structured PDF of the current report (every figure, every row). xlsx is produced client-side.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, graphql_1.Args)('format', { type: () => reports_models_1.ReportExportFormat })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [reports_models_1.ReportFilterInput, String, Object]),
    __metadata("design:returntype", Promise)
], ReportsResolver.prototype, "reportsStartExport", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.ExportJobModel, {
        description: 'Poll a report export job started with reportsStartExport.',
    }),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], ReportsResolver.prototype, "reportsExportJob", null);
exports.ReportsResolver = ReportsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [reports_service_1.ReportsService,
        report_export_service_1.ReportsExportService,
        authz_service_1.AuthzService,
        merchant_scope_service_1.MerchantScopeService])
], ReportsResolver);
//# sourceMappingURL=reports.resolver.js.map