import { AuthzService } from '../authz/authz.service';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthContextUser } from '../auth/auth.types';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import { ExportJobModel } from '../admin/admin.models';
import { ReportExportFormat, ReportFilterInput } from '../reports/reports.models';
import { AgentsPerformanceService } from './agents-performance.service';
import { AgentsPerformanceExportService } from './agents-performance-export.service';
import { AgentPerfPayloadModel } from './agents-performance.models';
export declare class AgentsPerformanceResolver {
    private readonly service;
    private readonly exports;
    private readonly authz;
    private readonly prisma;
    private readonly scope;
    constructor(service: AgentsPerformanceService, exports: AgentsPerformanceExportService, authz: AuthzService, prisma: PrismaService, scope: MerchantScopeService);
    private scopeFilter;
    agentsPerformance(filter: ReportFilterInput, me: AuthContextUser): Promise<AgentPerfPayloadModel>;
    agentsPerformanceStartExport(filter: ReportFilterInput, format: ReportExportFormat, me: AuthContextUser): Promise<ExportJobModel>;
    agentsPerformanceExportJob(id: string, me: AuthContextUser): Promise<ExportJobModel>;
}
