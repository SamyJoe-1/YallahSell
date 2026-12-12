import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AdminReadCacheService } from '../admin/admin.read-cache.service';
import { AdminCrudService } from '../admin/admin.crud.service';
import type { AdminAgentPageModel, AdminAgentRowModel } from '../admin/admin.agents.dto';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import type { AgencyMerchantsArgs, CreateAgencyMerchantInput, UpdateAgencyMerchantInput } from './agency-merchants.dto';
export declare class AgencyMerchantsService {
    private readonly prisma;
    private readonly cache;
    private readonly reads;
    private readonly crud;
    private readonly activity;
    private readonly scope;
    private static readonly SORTS;
    constructor(prisma: PrismaService, cache: CacheService, reads: AdminReadCacheService, crud: AdminCrudService, activity: ActivityService, scope: MerchantScopeService);
    private memberWhere;
    list(args: AgencyMerchantsArgs, agencyId: bigint): Promise<AdminAgentPageModel>;
    one(id: bigint, agencyId: bigint): Promise<AdminAgentRowModel>;
    create(input: CreateAgencyMerchantInput, agencyId: bigint): Promise<string>;
    update(input: UpdateAgencyMerchantInput, agencyId: bigint): Promise<string>;
    setActive(id: string, active: boolean, agencyId: bigint): Promise<boolean>;
    private assertTarget;
    private afterWrite;
    private buildWhere;
    private toRow;
}
