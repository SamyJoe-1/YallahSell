import type { AuthContextUser } from '../auth/auth.types';
import { CacheAdminService } from './cache-admin.service';
import { FlushCacheInput } from './dto/cache-admin.inputs';
import { CacheGroupModel, FlushPlanModel, FlushResultModel, RedisStatsModel } from './cache-admin.models';
export declare class CacheAdminResolver {
    private readonly admin;
    constructor(admin: CacheAdminService);
    redisStats(): Promise<RedisStatsModel>;
    cacheGroups(): Promise<CacheGroupModel[]>;
    cacheFlushPlan(input: FlushCacheInput): Promise<FlushPlanModel>;
    flushCache(input: FlushCacheInput, user: AuthContextUser): Promise<FlushResultModel>;
}
