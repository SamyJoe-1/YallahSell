import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { ActivityService } from '../activity/activity.service';
import { LandingService } from './landing.service';
import { LandingGuardService } from './landing.guard.service';
import type { AbuseBlockArgs, AbuseBlockListModel, BlockPhoneInput, BlockedPhoneArgs, BlockedPhoneListModel } from './landing.safety.models';
export declare class LandingSafetyService {
    private readonly db;
    private readonly cache;
    private readonly authz;
    private readonly activity;
    private readonly landing;
    private readonly guard;
    private static readonly logger;
    private static readonly REPORTS_PER_IP_HOUR;
    constructor(db: CatalogPrismaService, cache: CacheService, authz: AuthzService, activity: ActivityService, landing: LandingService, guard: LandingGuardService);
    private scope;
    blockedPhones(args: BlockedPhoneArgs, actorId: bigint): Promise<BlockedPhoneListModel>;
    block(input: BlockPhoneInput, actorId: bigint): Promise<boolean>;
    unblock(id: string, actorId: bigint): Promise<boolean>;
    abuseBlocks(args: AbuseBlockArgs, actorId: bigint): Promise<AbuseBlockListModel>;
    liftAbuseBlock(id: string, actorId: bigint): Promise<boolean>;
}
