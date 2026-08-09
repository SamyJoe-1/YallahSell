import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CacheService } from '../cache/cache.service';

/**
 * Cached row counts for admin lists.
 *
 * WHY THIS EXISTS
 * ---------------
 * Numbered pagination needs a total, and the total is the EXPENSIVE half of a
 * list request. The page itself is `LIMIT 25` off an index; the count is
 * `SELECT COUNT(*)` across everything the filter matches. On a products table
 * with ten million rows and a `LIKE '%drill%'` predicate, that is a full scan —
 * per request. The rows come back in milliseconds and the count takes seconds.
 *
 * At 1,000 concurrent operators on the same default view (which is the normal
 * case — everyone opens "this month, page 1, no filter"), that is 1,000
 * identical full scans running simultaneously on a 4-vCPU box. The database
 * does not fall over gracefully from there; it queues, connections pile up, and
 * every OTHER query on the instance slows down with it.
 *
 * WHAT THIS DOES
 * `getOrLoad` gives cache-aside plus IN-PROCESS SINGLE FLIGHT: a thousand
 * simultaneous misses on the same key run the loader ONCE and every caller
 * awaits that one promise. So the worst case is one count per key per TTL,
 * not one per request. This is the same stampede protection the catalog read
 * path uses, applied to the query that needs it most.
 *
 * TTL AND INVALIDATION
 * This used to run a 30s TTL with no invalidation, on the argument that
 * wiring every insert to invalidate every filter combination's count is
 * impossible (the keyspace IS the filter space). The first half of that is
 * still true and the conclusion was still wrong: the counts live under the
 * `admincount` NAMESPACE VERSION, and every admin write already bumps it. One
 * INCR orphans every filter combination at once, which is exactly the thing
 * that was called impossible — it just is not done per key.
 *
 * So invalidation is event-driven like everywhere else, and the TTL is 24h: a
 * backstop for a missed bump and a reclaim path for filter combinations nobody
 * revisits. At 30s an operator paging through a list paid for a fresh COUNT
 * every time they came back to it, on a table that gains tens of rows a week.
 *
 * WHAT IT IS NOT
 * Never used for a mutation decision — doctrine §5.1's hard limit. It renders
 * a page number and a "1,284,301" label. Stock, balances and idempotency are
 * decided inside the transaction, never from here.
 */
@Injectable()
export class AdminCountService {
  private readonly logger = new Logger(AdminCountService.name);

  private static readonly NS = 'admincount';
  /** 24h — same tier and same namespace as `AdminReadCacheService`. */
  private static readonly TTL_SEC = 86_400;

  constructor(private readonly cache: CacheService) {}

  /**
   * `entity` names the table; `filter` is the where-clause object. The key is a
   * hash of the filter, so every distinct filter combination gets its own entry
   * and two operators looking at the same filtered view share one count.
   *
   * Hashing the object rather than a caller-built string on purpose: a
   * hand-assembled key drifts out of sync with the filter the moment a new
   * field is added, and the failure mode is silent — two different queries
   * quietly sharing one cached total.
   */
  async count(
    entity: string,
    filter: unknown,
    loader: () => Promise<number>,
  ): Promise<number> {
    const v = await this.cache.version(AdminCountService.NS);
    const digest = createHash('sha1')
      .update(stableStringify(filter))
      .digest('base64url')
      .slice(0, 22);
    const key = `admin:v${v}:count:${entity}:${digest}`;

    return this.cache.getOrLoad(key, AdminCountService.TTL_SEC, async () => {
      const started = Date.now();
      const n = await loader();
      const ms = Date.now() - started;
      // A count that takes over a second is a missing index or a filter that
      // cannot use one. Silence here is how that reaches production.
      if (ms > 1000) {
        this.logger.warn(`slow count on ${entity}: ${ms}ms (${n} rows)`);
      }
      return n;
    });
  }
}

/**
 * Key-sorted JSON.
 *
 * `JSON.stringify` preserves insertion order, so `{a,b}` and `{b,a}` — the same
 * filter built by two code paths — would hash differently and cache twice.
 * Undefined values are dropped so an absent filter and an explicitly-undefined
 * one are the same key.
 */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}
