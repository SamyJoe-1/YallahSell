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
exports.StockReportResolver = void 0;
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const admin_models_1 = require("../admin/admin.models");
const stock_report_service_1 = require("./stock-report.service");
const stock_report_export_service_1 = require("./stock-report-export.service");
const stock_report_models_1 = require("./stock-report.models");
let StockReportResolver = class StockReportResolver {
    stock;
    exports;
    authz;
    scope;
    constructor(stock, exports, authz, scope) {
        this.stock = stock;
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
    async isStaff(me) {
        return (await this.authz.getEffectivePermissions(me.id)).has('reports.view');
    }
    async stockMovements(filter, query, me) {
        return this.stock.movements(await this.scopeFilter(filter, me), query ?? new stock_report_models_1.StockMovementQueryArgs());
    }
    async stockSkus(filter, query, me) {
        return this.stock.skus(await this.scopeFilter(filter, me), query ?? new stock_report_models_1.StockSkuQueryArgs(), await this.isStaff(me));
    }
    async stockSkuSearch(q, me) {
        if (!q || q.trim().length < 2)
            return [];
        const perms = await this.authz.getEffectivePermissions(me.id);
        if (!perms.has('reports.view') && !perms.has('reports.viewOwn') && !perms.has('reports.viewAgency')) {
            throw app_exception_1.AppException.forbidden();
        }
        const f = perms.has('reports.view')
            ? null
            : await this.scope.scopeReportFilter(me, {});
        const merchantId = perms.has('reports.view') || f?.agencyScope ? undefined : String(me.id);
        return this.stock.searchSkus(q, merchantId, f?.agencyScope?.ids);
    }
    async stockProductSearch(q, me) {
        if (!q || q.trim().length < 2)
            return [];
        const perms = await this.authz.getEffectivePermissions(me.id);
        if (!perms.has('reports.view') && !perms.has('reports.viewOwn') && !perms.has('reports.viewAgency')) {
            throw app_exception_1.AppException.forbidden();
        }
        const f = perms.has('reports.view')
            ? null
            : await this.scope.scopeReportFilter(me, {});
        const merchantId = perms.has('reports.view') || f?.agencyScope ? undefined : String(me.id);
        return this.stock.searchProducts(q, merchantId, f?.agencyScope?.ids);
    }
    async stockReportStartExport(filter, table, format, me) {
        return this.exports.start(me.id, await this.scopeFilter(filter, me), table, format, await this.isStaff(me));
    }
    async stockReportExportJob(id, me) {
        return this.exports.job(id, me.id);
    }
};
exports.StockReportResolver = StockReportResolver;
__decorate([
    (0, graphql_1.Query)(() => stock_report_models_1.StockMovementPageModel, {
        description: 'Per-SKU stock inc/dec ledger, newest first — order-driven moves merged with manual admin corrections. Server-paginated and server-sorted.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, graphql_1.Args)('query', { type: () => stock_report_models_1.StockMovementQueryArgs, nullable: true })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [stock_report_models_1.StockReportFilterInput, Object, Object]),
    __metadata("design:returntype", Promise)
], StockReportResolver.prototype, "stockMovements", null);
__decorate([
    (0, graphql_1.Query)(() => stock_report_models_1.StockSkuPageModel, {
        description: 'SKU roster with live stock and alert band, for the same shared filter. Server-paginated and server-sorted.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, graphql_1.Args)('query', { type: () => stock_report_models_1.StockSkuQueryArgs, nullable: true })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [stock_report_models_1.StockReportFilterInput, Object, Object]),
    __metadata("design:returntype", Promise)
], StockReportResolver.prototype, "stockSkus", null);
__decorate([
    (0, graphql_1.Query)(() => [stock_report_models_1.StockSkuOptionModel], {
        description: 'SKU type-ahead for the Stock Management filter (code / product title).',
    }),
    __param(0, (0, graphql_1.Args)('q')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], StockReportResolver.prototype, "stockSkuSearch", null);
__decorate([
    (0, graphql_1.Query)(() => [stock_report_models_1.StockProductOptionModel], {
        description: 'Product type-ahead for the Stock Management filter. A `reports.viewOwn` caller is offered only products he owns a SKU on or that ride our pooled marketplace stock; staff see every product.',
    }),
    __param(0, (0, graphql_1.Args)('q')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], StockReportResolver.prototype, "stockProductSearch", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ExportJobModel, {
        description: 'Generate a full-set export (xlsx or PDF) of one Stock Management table for the current filter.',
    }),
    __param(0, (0, graphql_1.Args)('filter')),
    __param(1, (0, graphql_1.Args)('table', { type: () => stock_report_models_1.StockExportTable })),
    __param(2, (0, graphql_1.Args)('format', { type: () => stock_report_models_1.StockExportFormat })),
    __param(3, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [stock_report_models_1.StockReportFilterInput, String, String, Object]),
    __metadata("design:returntype", Promise)
], StockReportResolver.prototype, "stockReportStartExport", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.ExportJobModel),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], StockReportResolver.prototype, "stockReportExportJob", null);
exports.StockReportResolver = StockReportResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [stock_report_service_1.StockReportService,
        stock_report_export_service_1.StockReportExportService,
        authz_service_1.AuthzService,
        merchant_scope_service_1.MerchantScopeService])
], StockReportResolver);
//# sourceMappingURL=stock-report.resolver.js.map