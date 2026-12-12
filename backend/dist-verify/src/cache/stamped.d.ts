import type { CacheService } from './cache.service';
export declare function getOrLoadStamped<T>(cache: CacheService, key: string, ttlSec: number, stamp: () => Promise<string>, load: () => Promise<T>): Promise<T>;
export declare function nsStamp(cache: CacheService, namespaces: readonly string[]): () => Promise<string>;
