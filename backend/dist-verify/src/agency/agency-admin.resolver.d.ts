import type { AuthContextUser } from '../auth/auth.types';
import { AuthzService } from '../authz/authz.service';
import { AuthThrottleService } from '../auth/auth-throttle.service';
import { AgencyAdminService } from './agency-admin.service';
import { AgencyPublicService } from './agency-public.service';
import { AgencyAttachResult, AgencyBrandingModel, AgencyContactModel, AgencyMemberPage, AgencyMembersInput, AgencyOptionModel, AgencyProfileModel, AgencySettingsInput } from './agency.models';
export declare class AgencyAdminResolver {
    private readonly admin;
    private readonly publicSvc;
    private readonly throttle;
    private readonly authz;
    constructor(admin: AgencyAdminService, publicSvc: AgencyPublicService, throttle: AuthThrottleService, authz: AuthzService);
    agencyProfile(userId: string): Promise<AgencyProfileModel>;
    agencyMembers(agencyId: string, search: string | null, page: number, pageSize: number): Promise<AgencyMemberPage>;
    agencyOptions(me: AuthContextUser): Promise<AgencyOptionModel[]>;
    agencyAttachableMerchants(search: string | null): Promise<AgencyMemberPage>;
    enableAgency(userId: string, me: AuthContextUser): Promise<AgencyProfileModel>;
    disableAgency(userId: string, me: AuthContextUser): Promise<AgencyProfileModel>;
    saveAgencySettings(input: AgencySettingsInput, me: AuthContextUser): Promise<AgencyProfileModel>;
    attachAgencyMerchants(input: AgencyMembersInput, me: AuthContextUser): Promise<AgencyAttachResult>;
    detachAgencyMerchants(input: AgencyMembersInput, me: AuthContextUser): Promise<AgencyAttachResult>;
    agencyBranding(code: string, ctx: {
        req: any;
    }): Promise<AgencyBrandingModel | null>;
    myAgencyContact(me: AuthContextUser): Promise<AgencyContactModel | null>;
}
