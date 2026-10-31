import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { CONFIG, type AppConfig } from '../config';

/** Atomic fixed-window counter: INCR, and set the TTL on the first hit only. */
const INCR_LUA = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return n`;

export class RedisUnavailableError extends Error {}

/**
 * Thin ioredis wrapper. UNLIKE the backend's cache layer this FAILS CLOSED:
 * every method throws `RedisUnavailableError` when Redis is away, and the guard
 * turns that into a 503. A limiter that quietly allows everything during an
 * outage is precisely the moment an attacker wants — here, no counters means no
 * requests.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly log = new Logger(RedisService.name);
  private readonly redis: Redis;

  constructor(@Inject(CONFIG) cfg: AppConfig) {
    this.redis = new Redis(cfg.redisUrl, {
      enableOfflineQueue: false,
      connectTimeout: 2_000,
      commandTimeout: 1_000,
      maxRetriesPerRequest: 0,
      retryStrategy: (n) => Math.min(10_000, 500 * 2 ** n),
    });
    let logged = false;
    this.redis.on('error', (e) => {
      if (!logged) this.log.error(`Redis unavailable: ${e.message}`);
      logged = true;
    });
    this.redis.on('ready', () => {
      logged = false;
      this.log.log('Redis connected');
    });
  }

  private async run<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch {
      throw new RedisUnavailableError();
    }
  }

  incr(key: string, ttlSec: number): Promise<number> {
    return this.run(async () => Number(await this.redis.eval(INCR_LUA, 1, key, String(ttlSec))));
  }

  get(key: string): Promise<string | null> {
    return this.run(() => this.redis.get(key));
  }

  set(key: string, value: string, ttlSec: number): Promise<void> {
    return this.run(async () => {
      await this.redis.set(key, value, 'EX', ttlSec);
    });
  }

  async ping(): Promise<boolean> {
    try {
      return (await this.redis.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }
}
