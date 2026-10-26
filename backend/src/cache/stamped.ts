import type { CacheService } from './cache.service';

/**
 * Cache-aside with a freshness STAMP. The stored value carries the stamp it was
 * built under (read BEFORE the loader's queries, so a bump landing mid-load
 * leaves the copy visibly stale rather than silently fresh); a read whose
 * current stamp differs is a miss. Callers pass the version namespaces the value
 * depends on, so invalidation is a bump — never a wildcard scan, never a TTL.
 */
export async function getOrLoadStamped<T>(
  cache: CacheService,
  key: string,
  ttlSec: number,
  stamp: () => Promise<string>,
  load: () => Promise<T>,
): Promise<T> {
  const build = async (): Promise<{ __s: string; d: T }> => {
    const s = await stamp();
    return { __s: s, d: await load() };
  };
  let doc = await cache.getOrLoad(key, ttlSec, build);
  if (doc.__s !== (await stamp())) {
    await cache.del(key);
    doc = await cache.getOrLoad(key, ttlSec, build);
  }
  return doc.d;
}

/** Current stamp of a set of version namespaces, in ONE MGET (null → 0). */
export function nsStamp(cache: CacheService, namespaces: readonly string[]): () => Promise<string> {
  return async () =>
    (await cache.mgetStrings(namespaces.map((n) => `ver:${n}`))).map((v) => v ?? '0').join('.');
}
