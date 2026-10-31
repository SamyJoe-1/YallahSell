import { Inject, Injectable } from '@nestjs/common';
import { CONFIG, type AppConfig } from '../config';
import { RedisService } from './redis.service';

/**
 * Redis key layout. SHARED with the backend, which reads the counter/flag for
 * the dashboard and deletes them on "Unblock" — keep in step with
 * backend/src/api-access/api-access.service.ts.
 */
export const hourBucket = (now = Date.now()): number => Math.floor(now / 3_600_000);
export const K = {
  rl: (keyId: string, h = hourBucket()) => `apiacc:rl:${keyId}:${h}`,
  over: (keyId: string, h = hourBucket()) => `apiacc:over:${keyId}:${h}`,
  blk: (keyId: string) => `apiacc:blk:${keyId}`,
  ipBan: (ip: string) => `apiacc:ipban:${ip}`,
  ipFail: (ip: string) => `apiacc:ipfail:${ip}`,
  ipFlood: (ip: string, m: number) => `apiacc:ipflood:${ip}:${m}`,
  verify: (hash: string) => `apiacc:v:${hash}`,
};

export type QuotaResult = 'ok' | 'over' | 'blocked';

/**
 * Everything that decides "may this request proceed" before any business code
 * or database is touched. The design goal: an attacker's request must cost us
 * one or two Redis round-trips and nothing else.
 */
@Injectable()
export class AbuseService {
  constructor(
    @Inject(CONFIG) private readonly cfg: AppConfig,
    private readonly redis: RedisService,
  ) {}

  async isBanned(ip: string): Promise<boolean> {
    return (await this.redis.get(K.ipBan(ip))) !== null;
  }

  /** Absolute per-IP request ceiling per minute. Returns true when it just tripped. */
  async flooded(ip: string): Promise<boolean> {
    const n = await this.redis.incr(K.ipFlood(ip, Math.floor(Date.now() / 60_000)), 120);
    if (n > this.cfg.ipFloodPerMin) {
      await this.redis.set(K.ipBan(ip), 'flood', 900);
      return true;
    }
    return false;
  }

  /** A bad key, junk path, bad method… too many from one IP ⇒ banned. */
  async fail(ip: string): Promise<void> {
    const n = await this.redis.incr(K.ipFail(ip), this.cfg.ipFailWindowSec);
    if (n >= this.cfg.ipFailLimit) {
      await this.redis.set(K.ipBan(ip), 'fails', this.cfg.ipBanSec);
    }
  }

  /**
   * Count one AUTHENTICATED call against the key's hourly quota.
   *   blocked — auto-blocked earlier (or still flagged); not counted again
   *   over    — beyond the quota; escalates to `blocked` if it keeps hammering
   *   ok      — within quota
   */
  async countKey(keyId: string, limit: number): Promise<QuotaResult> {
    if ((await this.redis.get(K.blk(keyId))) !== null) return 'blocked';
    const n = await this.redis.incr(K.rl(keyId), 7_200);
    if (n <= limit) return 'ok';
    const over = await this.redis.incr(K.over(keyId), 7_200);
    if (over >= this.cfg.keyOverBlock) await this.redis.set(K.blk(keyId), '1', 3_600);
    return 'over';
  }
}
