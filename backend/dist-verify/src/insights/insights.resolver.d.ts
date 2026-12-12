import { MerchantScopeService } from '../scope/merchant-scope.service';
import { AuthzService } from '../authz/authz.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthContextUser } from '../auth/auth.types';
import { ExportJobModel } from '../admin/admin.models';
import { ReportExportFormat, ReportFilterInput } from '../reports/reports.models';
import { InsightsService } from './insights.service';
import { InsightsExportService } from './insights-export.service';
import { InsightsPayloadModel } from './insights.models';
export declare class InsightsResolver {
    private readonly service;
    private readonly exports;
    private readonly authz;
    private readonly prisma;
    private readonly scope;
    constructor(service: InsightsService, exports: InsightsExportService, authz: AuthzService, prisma: PrismaService, scope: MerchantScopeService);
    private scopeFilter;
    private canViewNames;
    insights(filter: ReportFilterInput, me: AuthContextUser): Promise<InsightsPayloadModel>;
    insightsStartExport(filter: ReportFilterInput, format: ReportExportFormat, me: AuthContextUser): Promise<ExportJobModel>;
    insightsExportJob(id: string, me: AuthContextUser): Promise<ExportJobModel>;
}
