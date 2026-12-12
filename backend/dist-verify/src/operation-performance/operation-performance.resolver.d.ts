import { MerchantScopeService } from '../scope/merchant-scope.service';
import { AuthzService } from '../authz/authz.service';
import type { AuthContextUser } from '../auth/auth.types';
import { ReportFilterInput } from '../reports/reports.models';
import { OperationPerformanceService } from './operation-performance.service';
import { OperationPerformancePayloadModel, OpOrdersPageInput, OpOrdersPageModel } from './operation-performance.models';
export declare class OperationPerformanceResolver {
    private readonly service;
    private readonly authz;
    private readonly scope;
    constructor(service: OperationPerformanceService, authz: AuthzService, scope: MerchantScopeService);
    private scopeFilter;
    operationPerformance(filter: ReportFilterInput, me: AuthContextUser): Promise<OperationPerformancePayloadModel>;
    operationPerformanceOrders(filter: ReportFilterInput, page: OpOrdersPageInput, me: AuthContextUser): Promise<OpOrdersPageModel>;
}
