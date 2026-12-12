import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { ActivityService } from '../activity/activity.service';
import { SaveProfileInput, UserProfileModel } from './profile.models';
export declare class ProfileService {
    private readonly prisma;
    private readonly cache;
    private readonly authz;
    private readonly activity;
    private static readonly logger;
    private static readonly TTL_SEC;
    constructor(prisma: PrismaService, cache: CacheService, authz: AuthzService, activity: ActivityService);
    private key;
    private invalidate;
    get(targetId: bigint, viewerId: bigint): Promise<UserProfileModel>;
    private load;
    private orderSocials;
    save(input: SaveProfileInput, viewerId: bigint): Promise<string>;
    private normalizeUsername;
    private normalizeEmail;
    private resolveSocials;
}
