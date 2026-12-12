import { CacheService } from '../cache/cache.service';
import { CatalogService } from '../catalog/catalog.service';
import { NextRevalidateService } from './next-revalidate.service';
export interface GroupInventory {
    id: string;
    label: string;
    description: string;
    impact: string;
    strategy: string;
    itemAddressable: boolean;
    cascades: string[];
    nextTags: string[];
    keyCount: number | null;
    countTruncated: boolean;
}
export interface FlushPlanStep {
    groupId: string;
    label: string;
    action: string;
    patterns: string[];
    keys: string[];
}
export interface FlushPlan {
    target: string;
    itemId?: string;
    steps: FlushPlanStep[];
    nextTags: string[];
    rewarm: boolean;
    warnings: string[];
}
export interface FlushResult {
    target: string;
    itemId?: string;
    ok: boolean;
    keysDeleted: number;
    versionsBumped: string[];
    groupsFlushed: string[];
    rewarmed: boolean;
    storefront: string;
    durationMs: number;
    warnings: string[];
}
export declare class CacheAdminService {
    private readonly cache;
    private readonly catalog;
    private readonly next;
    private readonly logger;
    private inFlight;
    constructor(cache: CacheService, catalog: CatalogService, next: NextRevalidateService);
    private get ctx();
    redisStats(): Promise<{
        up: boolean;
        totalKeys: number;
        usedMemory: string;
    } | null>;
    inventory(): Promise<GroupInventory[]>;
    private inspectPatterns;
    plan(target: string, itemId?: string): Promise<FlushPlan>;
    private stepFor;
    flush(target: string, itemId: string | undefined, actorId: bigint): Promise<FlushResult>;
    private execute;
    private sweepOrphans;
}
