import { gql } from "../graphql";

export interface RedisStats {
  up: boolean;
  totalKeys: number;
  usedMemory: string;
}

export interface CacheGroup {
  id: string;
  label: string;
  description: string;
  impact: "low" | "medium" | "high";
  strategy: "version" | "pattern" | "noop";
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
  itemId?: string | null;
  steps: FlushPlanStep[];
  nextTags: string[];
  rewarm: boolean;
  warnings: string[];
}

export interface FlushResult {
  target: string;
  itemId?: string | null;
  ok: boolean;
  keysDeleted: number;
  versionsBumped: string[];
  groupsFlushed: string[];
  rewarmed: boolean;
  storefront: string;
  durationMs: number;
  warnings: string[];
}

const PLAN_FIELDS = `
  target itemId rewarm nextTags warnings
  steps { groupId label action patterns keys }
`;

const RESULT_FIELDS = `
  target itemId ok keysDeleted versionsBumped groupsFlushed
  rewarmed storefront durationMs warnings
`;

/** Live Redis status + the cache map with key counts. One round trip. */
export async function fetchCacheOverview(): Promise<{
  redisStats: RedisStats;
  cacheGroups: CacheGroup[];
}> {
  return gql<{ redisStats: RedisStats; cacheGroups: CacheGroup[] }>(
    `query CacheOverview {
      redisStats { up totalKeys usedMemory }
      cacheGroups {
        id label description impact strategy itemAddressable
        cascades nextTags keyCount countTruncated
      }
    }`,
    {},
    { auth: true },
  );
}

/** Dry run — resolves the blast radius without flushing anything. */
export async function fetchFlushPlan(
  target: string,
  itemId?: string,
): Promise<FlushPlan> {
  const { cacheFlushPlan } = await gql<{ cacheFlushPlan: FlushPlan }>(
    `query CacheFlushPlan($input: FlushCacheInput!) {
      cacheFlushPlan(input: $input) { ${PLAN_FIELDS} }
    }`,
    { input: { target, ...(itemId ? { itemId } : {}) } },
    { auth: true },
  );
  return cacheFlushPlan;
}

export async function flushCache(
  target: string,
  itemId?: string,
): Promise<FlushResult> {
  const { flushCache } = await gql<{ flushCache: FlushResult }>(
    `mutation FlushCache($input: FlushCacheInput!) {
      flushCache(input: $input) { ${RESULT_FIELDS} }
    }`,
    { input: { target, ...(itemId ? { itemId } : {}) } },
    { auth: true },
  );
  return flushCache;
}
