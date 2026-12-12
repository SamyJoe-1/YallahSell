import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
type Tx = Prisma.TransactionClient;
export interface FeeWaiverState {
    enabled: boolean;
    freeLeft: number;
    granted: number;
}
export declare class FeeWaiverService {
    private readonly db;
    private readonly cache;
    private readonly activity;
    constructor(db: CatalogPrismaService, cache: CacheService, activity: ActivityService);
    private isOn;
    grant(tx: Tx, userId: bigint, n: number): Promise<number>;
    get(userId: bigint): Promise<FeeWaiverState>;
    set(userId: bigint, enabled: boolean, limit: number, actorId: bigint): Promise<FeeWaiverState>;
}
export {};
