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

  /** Write-through: update the cached value (used right after a DB write). */
  async set(key: string, value: unknown, ttlSec: number): Promise<void> {
    if (!this.up || !this.redis) return;
    try {
      await this.redis.set(key, JSON.stringify(value), 'EX', ttlSec);
    } catch {
      /* best-effort */
    }
  }

  /** Invalidate specific keys (after the DB write commits). */
  async del(...keys: string[]): Promise<void> {
    if (!this.up || !this.redis || keys.length === 0) return;
    try {
      await this.redis.del(...keys);
    } catch {
      /* best-effort; TTL is the safety net */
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
    } catch {
      /* best-effort */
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
