export type FlushStrategy = {
    kind: 'version';
    ns: string;
    orphanPrefixes: string[];
} | {
    kind: 'pattern';
    patterns: (ctx: KeyContext) => Promise<string[]>;
} | {
    kind: 'noop';
};
export interface KeyContext {
    version(ns: string): Promise<number>;
}
export interface CacheGroup {
    id: string;
    label: string;
    description: string;
    strategy: FlushStrategy;
    inspect?: (ctx: KeyContext) => Promise<string[]>;
    itemKeys?: (id: string, ctx: KeyContext) => Promise<string[]>;
    cascades?: string[];
    rewarm?: boolean;
    nextTags?: string[];
    impact: 'low' | 'medium' | 'high';
}
export declare const NON_CACHE_KEYS: ReadonlyArray<{
    pattern: string;
    why: string;
}>;
export declare const CACHE_GROUPS: readonly CacheGroup[];
export declare const GROUP_IDS: readonly string[];
export declare function findGroup(id: string): CacheGroup | undefined;
export declare function expandCascades(rootId: string): CacheGroup[];
export declare function nextTagsFor(groups: CacheGroup[]): string[];
export declare function globToRegExp(glob: string): RegExp;
export declare function classifyKey(key: string, ctx: KeyContext): Promise<{
    kind: 'group';
    id: string;
} | {
    kind: 'state';
    why: string;
} | {
    kind: 'unknown';
}>;
