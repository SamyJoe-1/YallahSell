import { MerchantScopeService } from '../scope/merchant-scope.service';
import { AuthzService } from '../authz/authz.service';
import type { AuthContextUser } from '../auth/auth.types';
import { ExportJobModel } from '../admin/admin.models';
import { ReportsService } from './reports.service';
import { ReportsExportService } from './report-export.service';
import { ReportExportFormat, ReportFilterInput, ReportPayloadModel } from './reports.models';
export declare class ReportsResolver {
    private readonly reports;
    private readonly exports;
    private readonly authz;
    private readonly scope;
    constructor(reports: ReportsService, exports: ReportsExportService, authz: AuthzService, scope: MerchantScopeService);
    private scopeFilter;
    report(filter: ReportFilterInput, me: AuthContextUser): Promise<ReportPayloadModel>;
    reportsStartExport(filter: ReportFilterInput, format: ReportExportFormat, me: AuthContextUser): Promise<ExportJobModel>;
    reportsExportJob(id: string, me: AuthContextUser): Promise<ExportJobModel>;
}
