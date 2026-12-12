import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { ActivityService } from '../activity/activity.service';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import type { AgencyAttachResult, AgencyMemberPage, AgencyProfileModel, AgencySettingsInput } from './agency.models';
export declare class AgencyAdminService {
    private readonly prisma;
    private readonly cache;
    private readonly authz;
    private readonly scope;
    private readonly activity;
    constructor(prisma: PrismaService, cache: CacheService, authz: AuthzService, scope: MerchantScopeService, activity: ActivityService);
    profile(userId: bigint): Promise<AgencyProfileModel>;
    enable(userId: bigint, actorId: bigint): Promise<AgencyProfileModel>;
    disable(userId: bigint, actorId: bigint): Promise<AgencyProfileModel>;
    saveSettings(input: AgencySettingsInput, actorId: bigint): Promise<AgencyProfileModel>;
    members(agencyId: bigint, search: string | null, page: number, pageSize: number): Promise<AgencyMemberPage>;
    attachable(search: string | null): Promise<AgencyMemberPage>;
    options(): Promise<{
        id: string;
        label: string;
    }[]>;
    attach(agencyId: bigint, userIds: string[], actorId: bigint): Promise<AgencyAttachResult>;
    detach(agencyId: bigint, userIds: string[], actorId: bigint): Promise<AgencyAttachResult>;
    private swapRole;
    private afterMembershipChange;
    private assertUser;
}
