export declare class RedisStatsModel {
    up: boolean;
    totalKeys: number;
    usedMemory: string;
}
export declare class CacheGroupModel {
    id: string;
    label: string;
    description: string;
    impact: string;
    strategy: string;
    itemAddressable: boolean;
    cascades: string[];
    nextTags: string[];
    keyCount?: number | null;
    countTruncated: boolean;
}
export declare class FlushPlanStepModel {
    groupId: string;
    label: string;
    action: string;
    patterns: string[];
    keys: string[];
}
export declare class FlushPlanModel {
    target: string;
    itemId?: string;
    steps: FlushPlanStepModel[];
    nextTags: string[];
    rewarm: boolean;
    warnings: string[];
}
export declare class FlushResultModel {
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
