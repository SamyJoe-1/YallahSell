import type { AuthContextUser } from '../auth/auth.types';
import { AdminAgentPageModel, AdminAgentRowModel } from '../admin/admin.agents.dto';
import { AgencyMerchantsService } from './agency-merchants.service';
import { AgencyMerchantsArgs, CreateAgencyMerchantInput, UpdateAgencyMerchantInput } from './agency-merchants.dto';
export declare class AgencyMerchantsResolver {
    private readonly merchants;
    constructor(merchants: AgencyMerchantsService);
    agencyMerchants(args: AgencyMerchantsArgs, me: AuthContextUser): Promise<AdminAgentPageModel>;
    agencyMerchant(id: string, me: AuthContextUser): Promise<AdminAgentRowModel>;
    agencyCreateMerchant(input: CreateAgencyMerchantInput, me: AuthContextUser): Promise<string>;
    agencyUpdateMerchant(input: UpdateAgencyMerchantInput, me: AuthContextUser): Promise<string>;
    agencySetMerchantActive(id: string, active: boolean, me: AuthContextUser): Promise<boolean>;
}
