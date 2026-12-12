import { MerchantScopeService } from '../scope/merchant-scope.service';
import { AuthzService } from '../authz/authz.service';
import type { AuthContextUser } from '../auth/auth.types';
import { ExportJobModel } from '../admin/admin.models';
import { StockReportService } from './stock-report.service';
import { StockReportExportService } from './stock-report-export.service';
import { StockExportFormat, StockExportTable, StockMovementPageModel, StockMovementQueryArgs, StockProductOptionModel, StockReportFilterInput, StockSkuOptionModel, StockSkuPageModel, StockSkuQueryArgs } from './stock-report.models';
export declare class StockReportResolver {
    private readonly stock;
    private readonly exports;
    private readonly authz;
    private readonly scope;
    constructor(stock: StockReportService, exports: StockReportExportService, authz: AuthzService, scope: MerchantScopeService);
    private scopeFilter;
    private isStaff;
    stockMovements(filter: StockReportFilterInput, query: StockMovementQueryArgs | undefined, me: AuthContextUser): Promise<StockMovementPageModel>;
    stockSkus(filter: StockReportFilterInput, query: StockSkuQueryArgs | undefined, me: AuthContextUser): Promise<StockSkuPageModel>;
    stockSkuSearch(q: string, me: AuthContextUser): Promise<StockSkuOptionModel[]>;
    stockProductSearch(q: string, me: AuthContextUser): Promise<StockProductOptionModel[]>;
    stockReportStartExport(filter: StockReportFilterInput, table: StockExportTable, format: StockExportFormat, me: AuthContextUser): Promise<ExportJobModel>;
    stockReportExportJob(id: string, me: AuthContextUser): Promise<ExportJobModel>;
}
