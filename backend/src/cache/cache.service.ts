import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Redis cache layer — the doctrine's "reads hit cache, not MySQL" seam.
 *
 * Design decisions (×100-load reasoning):
 * - `enableOfflineQueue: false` + short timeouts: a down/restarting Redis must
 *   FAIL FAST and fall through to the loader — it must never queue commands
 *   and stall every request in flight. Cache outage degrades to DB reads
 *   (slower, correct), never to an outage.
 * - Single-flight per process: when a hot key misses, 10k concurrent requests
 *   must produce ONE loader call, not a thundering herd on MySQL. Concurrent
 *   callers await the same in-flight promise.
 * - `getOrLoad` is the only read path callers need; invalidation is explicit
 *   (`del`) or versioned (`bumpVersion` → old keys orphan and expire by TTL,
 *   which is race-free where delete-then-refill is not).
 * - Values are JSON; BigInt-free DTOs only (callers serialize ids to string).
 */
@Injectable()
export class CacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CacheService.name);
  private redis?: Redis;
  private up = false;
  private readonly inflight = new Map<string, Promise<unknown>>();
  /** In-process memo of namespace versions (5s) — saves a GET per read. */
  private readonly verMemo = new Map<string, { v: number; at: number }>();
  private static readonly VER_MEMO_MS = 5_000;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    const url = this.config.get<string>('redisUrl') || 'redis://localhost:6379';
    this.redis = new Redis(url, {
      lazyConnect: false,
      enableOfflineQueue: false,
      connectTimeout: 2_000,
      commandTimeout: 1_000,
      maxRetriesPerRequest: 0,
      retryStrategy: (times) => Math.min(30_000, 1_000 * 2 ** times),
    });
    this.redis.on('ready', () => {
      this.up = true;
      this.logger.log(
        `Redis cache connected (${url.replace(/\/\/.*@/, '//***@')})`,
      );
    });
    let failureLogged = false;
    this.redis.on('error', (e) => {
      // Log the transition (up→down) AND the very first failure — a backend
      // that silently runs without its cache layer hides a capacity cliff.
      if (this.up || !failureLogged) {
        this.logger.error(
          `Redis cache unavailable — falling back to DB reads: ${e.message}`,
        );
        failureLogged = true;
      }
      this.up = false;
    });
    this.redis.on('end', () => {
      this.up = false;
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis?.quit().catch(() => this.redis?.disconnect());
  }

  get isUp(): boolean {
    return this.up;
  }

  /**
   * Cache-aside read: return cached value, else run `loader` (single-flight),
   * store the result for `ttlSec`, and return it. Redis being down means the
   * loader runs directly — callers never see cache errors.
   */
  async getOrLoad<T>(
    key: string,
    ttlSec: number,
    loader: () => Promise<T>,
  ): Promise<T> {
    if (this.up && this.redis) {
      try {
        const hit = await this.redis.get(key);
        if (hit !== null) return JSON.parse(hit) as T;
      } catch {
        /* treat as miss */
      }
    }

    const pending = this.inflight.get(key);
    if (pending) return pending as Promise<T>;

    const p = (async () => {
      const value = await loader();
      if (this.up && this.redis) {
        try {
          await this.redis.set(key, JSON.stringify(value), 'EX', ttlSec);
        } catch {
          /* cache write is best-effort */
        }
      }
      return value;
    })().finally(() => this.inflight.delete(key));

    this.inflight.set(key, p);
    return p;
  }

  /**
   * Plain read, no loader.
   *
   * Distinct from `getOrLoad` on purpose: this is for values whose ONLY home is
   * Redis and that cannot be recomputed on a miss — export-job progress, for
   * instance. A miss here is a real answer ("no such job"), not a cue to go
   * build one, so a loader would have nothing to run.
   *
   * Redis down ⇒ null, same as a miss. Callers already handle the miss branch;
   * making them handle an outage separately is how an outage becomes a 500.
   */
  async get<T>(key: string): Promise<T | null> {
    if (!this.up || !this.redis) return null;
    try {
      const raw = await this.redis.get(key);
      return raw === null ? null : (JSON.parse(raw) as T);
    } catch {
      return null;
    }
  }

  /** Write-through: update the cached value (used right after a DB write). */
  async set(key: string, value: unknown, ttlSec: number): Promise<void> {
    if (!this.up || !this.redis) return;
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSec);
    } catch {
      /* best-effort */
    }
  }

  /**
   * Atomic claim: set the key only if absent. Returns true for the caller that
   * won it, false for everyone after.
   *
   * This is a LOCK primitive, not a cache write, so unlike `get`/`set` above it
   * cannot silently no-op when Redis is down — a claim that always "succeeds"
   * because the store is missing would let every duplicate through while
   * reporting that it deduplicated them. It throws instead, and the caller
   * decides: the activity consumer chooses to write anyway (a duplicate audit
   * row is visible and harmless; a dropped one is invisible and permanent).
   *
   * SET NX EX is one round trip and atomic on the server — never GET-then-SET,
   * which races exactly when two consumers replay the same batch at once.
   */
  async setNx(key: string, value: string, ttlSec: number): Promise<boolean> {
    if (!this.up || !this.redis) {
      throw new Error('Redis unavailable — cannot claim key');
    }
    const res = await this.redis.set(key, value, 'EX', ttlSec, 'NX');
    return res === 'OK';
  }

  /**
   * Atomic single-use read: GETDEL — return the value and delete the key in
   * one round trip. For one-time tokens, where a second read (replay) must be
   * a guaranteed miss rather than a race between a GET and a DEL.
   */
  async getDel(key: string): Promise<string | null> {
    if (!this.up || !this.redis) return null;
    try {
      return await this.redis.getdel(key);
    } catch {
      return null;
    }
  }

  /**
   * One round trip for many string keys (a page of rows). Missing keys — and
   * every key when Redis is down — come back null, so the caller loads them
   * from the DB exactly as on a plain miss.
   */
  async mgetStrings(keys: string[]): Promise<Array<string | null>> {
    if (keys.length === 0) return [];
    if (!this.up || !this.redis) return keys.map(() => null);
    try {
      return await this.redis.mget(...keys);
    } catch {
      return keys.map(() => null);
    }
  }

  /** Many SET … EX in one pipeline round trip. Best-effort, like `set`. */
  async msetEx(
    entries: Array<[string, string]>,
    ttlSec: number,
  ): Promise<void> {
    if (!this.up || !this.redis || entries.length === 0) return;
    try {
      const p = this.redis.pipeline();
      for (const [k, v] of entries) p.set(k, v, 'EX', ttlSec);
      await p.exec();
    } catch {
      /* treat as not cached */
    }
  }

  /** Invalidate specific keys (after the DB write commits). */
  async del(...keys: string[]): Promise<void> {
    if (!this.up || !this.redis || keys.length === 0) return;
    try {
      await this.redis.del(...keys);
    } catch (e) {
      // Connection is "up" but this specific command still failed (timeout,
      // transient blip, cluster failover) — the write commits, but a reader
      // keeps serving the pre-write value until its TTL. That's the exact
      // "changed on save, stale for a few minutes" symptom, and without this
      // log it is invisible: `up` never flips, so the connection-level error
      // handler above never fires. Log it loudly per doctrine §5.1.
      this.logger.warn(
        `cache.del failed for [${keys.join(', ')}] — reader falls back to TTL: ${(e as Error).message}`,
      );
    }
  }

  /**
   * Versioned-namespace invalidation: keys embed `v{N}`; bumping N orphans
   * every key in the namespace atomically (they expire via TTL). Use for
   * "invalidate ALL users' permission sets" after a role edit — no wildcard
   * DEL scans at scale.
   */
  async bumpVersion(ns: string): Promise<void> {
    this.verMemo.delete(ns);
    if (!this.up || !this.redis) return;
    try {
      await this.redis.incr(`ver:${ns}`);
    } catch (e) {
      // Same reasoning as `del` above: this namespace's readers keep serving
      // the pre-write version key until its own TTL, silently, unless logged.
      this.logger.warn(
        `cache.bumpVersion failed for "${ns}" — reader falls back to TTL: ${(e as Error).message}`,
      );
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Admin / inspection primitives (used by the cache-admin module)
  // ───────────────────────────────────────────────────────────────────────────
  //
  // Everything below walks the keyspace with SCAN — never KEYS. KEYS is O(N)
  // *blocking*: on a 1M-key production Redis it stalls every other client for
  // the duration, which is a self-inflicted outage. SCAN is O(N) amortised
  // across cursor calls, so the server keeps serving between batches.
  //
  // Deletes use UNLINK (frees memory on a background thread) rather than DEL,
  // and are pipelined in batches so a 50k-key flush is ~100 round-trips, not
  // 50k. Both walks are bounded by MAX_SCAN_ITERATIONS so a pathological
  // pattern can never pin a request forever.

  private static readonly SCAN_COUNT = 500;
  private static readonly UNLINK_BATCH = 500;
  private static readonly MAX_SCAN_ITERATIONS = 20_000;

  /**
   * Walk every key matching `pattern`, handing each batch to `onBatch`.
   * Returns the number of keys visited and whether the walk was truncated by
   * the iteration guard (truncated ⇒ caller should report a partial result
   * rather than claim success).
   */
  private async scan(
    pattern: string,
    onBatch: (keys: string[]) => Promise<void>,
  ): Promise<{ visited: number; truncated: boolean }> {
    if (!this.up || !this.redis) return { visited: 0, truncated: false };
    let cursor = '0';
    let visited = 0;
    let iterations = 0;
    do {
      const [next, keys] = await this.redis.scan(
        cursor,
        'MATCH',
        pattern,
        'COUNT',
        CacheService.SCAN_COUNT,
      );
      cursor = next;
      if (keys.length > 0) {
        visited += keys.length;
        await onBatch(keys);
      }
      if (++iterations >= CacheService.MAX_SCAN_ITERATIONS) {
        this.logger.warn(
          `SCAN "${pattern}" hit the iteration guard after ${visited} keys — result is partial.`,
        );
        return { visited, truncated: true };
      }
    } while (cursor !== '0');
    return { visited, truncated: false };
  }

  /** Count keys matching a pattern without materialising them all in memory. */
  async countMatching(
    pattern: string,
  ): Promise<{ count: number; truncated: boolean }> {
    const { visited, truncated } = await this.scan(pattern, async () => {});
    return { count: visited, truncated };
  }

  /**
   * Delete every key matching `pattern`. Returns how many were removed.
   * SCAN+UNLINK in batches — safe to run against a live production keyspace.
   *
   * `opts.keep` spares individual keys mid-walk. It exists so the orphan sweep
   * can say "delete every generation of this namespace EXCEPT the live one" —
   * a thing Redis glob patterns cannot express on their own.
   */
  async delMatching(
    pattern: string,
    opts?: { keep?: (key: string) => boolean },
  ): Promise<{ deleted: number; truncated: boolean }> {
    if (!this.up || !this.redis) return { deleted: 0, truncated: false };
    let deleted = 0;
    let buffer: string[] = [];

    const flushBuffer = async (): Promise<void> => {
      if (buffer.length === 0 || !this.redis) return;
      const batch = buffer;
      buffer = [];
      try {
        const pipeline = this.redis.pipeline();
        for (let i = 0; i < batch.length; i += CacheService.UNLINK_BATCH) {
          pipeline.unlink(...batch.slice(i, i + CacheService.UNLINK_BATCH));
        }
        const res = await pipeline.exec();
        for (const [, n] of res ?? []) deleted += Number(n ?? 0);
      } catch {
        /* best-effort; TTL is the safety net */
      }
    };

    const { truncated } = await this.scan(pattern, async (keys) => {
      buffer.push(...(opts?.keep ? keys.filter((k) => !opts.keep!(k)) : keys));
      if (buffer.length >= CacheService.UNLINK_BATCH) await flushBuffer();
    });
    await flushBuffer();
    return { deleted, truncated };
  }

  /** Which of these keys currently exist, with their remaining TTL (seconds). */
  async inspect(
    keys: string[],
  ): Promise<Array<{ key: string; exists: boolean; ttl: number }>> {
    if (!this.up || !this.redis || keys.length === 0) return [];
    try {
      const pipeline = this.redis.pipeline();
      for (const k of keys) pipeline.ttl(k);
      const res = await pipeline.exec();
      return keys.map((key, i) => {
        const ttl = Number(res?.[i]?.[1] ?? -2);
        // -2 = no such key, -1 = key exists with no expiry.
        return { key, exists: ttl !== -2, ttl };
      });
    } catch {
      return [];
    }
  }

  /** Keyspace/memory summary for the admin dashboard. Never throws. */
  async stats(): Promise<{
    up: boolean;
    totalKeys: number;
    usedMemory: string;
  } | null> {
    if (!this.up || !this.redis)
      return { up: false, totalKeys: 0, usedMemory: '—' };
    try {
      const [dbsize, info] = await Promise.all([
        this.redis.dbsize(),
        this.redis.info('memory'),
      ]);
      const human = /used_memory_human:(\S+)/.exec(info)?.[1] ?? '—';
      return { up: true, totalKeys: dbsize, usedMemory: human };
    } catch {
      return { up: false, totalKeys: 0, usedMemory: '—' };
    }
  }

  /**
   * Apply a batch of hash increments in ONE pipeline, then refresh the key's
   * TTL. Used by the log stat counters, which aggregate in memory and fold
   * their deltas in periodically rather than issuing a round-trip per request
   * (see logging/log-stats.ts for that reasoning).
   *
   * Best-effort like every other write here: Redis being away must degrade the
   * stat cards, never the requests being counted.
   */
  async hincrBatch(
    key: string,
    deltas: ReadonlyMap<string, number>,
    ttlSec: number,
  ): Promise<void> {
    if (!this.up || !this.redis || deltas.size === 0) return;
    try {
      const pipeline = this.redis.pipeline();
      for (const [field, by] of deltas) pipeline.hincrby(key, field, by);
      if (ttlSec > 0) pipeline.expire(key, ttlSec);
      await pipeline.exec();
    } catch {
      /* best-effort */
    }
  }

  /**
   * Fixed-window counter: INCR the key, set its TTL on the FIRST hit, return
   * the new count.
   *
   * The primitive behind every rate limit. `INCR` + a conditional `EXPIRE` in
   * ONE pipeline and not a read-then-write, for the reason that governs every
   * counter in this codebase: two requests landing in the same millisecond must
   * produce 2, and a GET followed by a SET produces 1 — which is precisely the
   * moment a limiter is supposed to be working.
   *
   * ▲ DEGRADES TO THIS PROCESS when Redis is away. It used to return 0 (fail
   *   fully open), which meant a Redis outage — or an attacker who can cause
   *   one — switched off every limiter on the open internet at once. Now the
   *   count is kept in a bounded in-process map: per instance rather than
   *   fleet-wide, so the effective limit is N× looser across N replicas, but
   *   never unlimited. Customers still order (nothing here throws); a flood
   *   still hits a ceiling. Anything where an N× looser limit is unacceptable
   *   (authentication, money) must still not be built on this alone.
   */
  async incrWindow(key: string, ttlSec: number): Promise<number> {
    if (!this.up || !this.redis) return this.localIncr(key, ttlSec);
    try {
      const res = await this.redis
        .pipeline()
        .incr(key)
        // NX: only when the key has no TTL yet, so a burst does not keep
        // pushing the window's end forward and turn a 1-minute limit into a
        // rolling one that never resets.
        .expire(key, ttlSec, 'NX')
        .exec();
      const n = res?.[0]?.[1];
      return typeof n === 'number' ? n : this.localIncr(key, ttlSec);
    } catch {
      return this.localIncr(key, ttlSec);
    }
  }

  /**
   * The Redis-down fallback for `incrWindow`. Bounded: past LOCAL_MAX keys the
   * expired ones are swept, and if it is still full the map is cleared — a
   * random-key flood must cost bounded memory, never an OOM.
   */
  private static readonly LOCAL_MAX = 50_000;
  private readonly localCounters = new Map<
    string,
    { n: number; exp: number }
  >();
  private localIncr(key: string, ttlSec: number): number {
    const now = Date.now();
    const hit = this.localCounters.get(key);
    if (hit && hit.exp > now) return ++hit.n;
    if (this.localCounters.size >= CacheService.LOCAL_MAX) {
      for (const [k, v] of this.localCounters)
        if (v.exp <= now) this.localCounters.delete(k);
      if (this.localCounters.size >= CacheService.LOCAL_MAX)
        this.localCounters.clear();
    }
    this.localCounters.set(key, { n: 1, exp: now + ttlSec * 1000 });
    return 1;
  }

  /** Read a whole hash. Returns null when Redis is unavailable (≠ "empty"). */
  async hgetall(key: string): Promise<Record<string, string> | null> {
    if (!this.up || !this.redis) return null;
    try {
      return await this.redis.hgetall(key);
    } catch {
      return null;
    }
  }

  /** Current namespace version (memoized in-process for 5s). */
  async version(ns: string): Promise<number> {
    const memo = this.verMemo.get(ns);
    if (memo && Date.now() - memo.at < CacheService.VER_MEMO_MS) return memo.v;
    let v = 0;
    if (this.up && this.redis) {
      try {
        v = Number((await this.redis.get(`ver:${ns}`)) ?? 0);
      } catch {
        /* keep 0 */
      }
    }
    this.verMemo.set(ns, { v, at: Date.now() });
    return v;
  }
}
