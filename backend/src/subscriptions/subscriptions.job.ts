import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { SubscriptionsService } from './subscriptions.service';

/**
 * Daily subscription run (131): opens the next `due` charge inside the 7-day
 * window and announces the 7d / 3d / today / expired stages. A plain interval
 * with a Redis `setNx` slot so several instances run it once a day - the same
 * pattern as the exchange-rate sync (no scheduler dependency, CLAUDE.md 2.4).
 * Both steps are idempotent on their own (uq_asc_open, conditional
 * `notified_stage` UPDATE), so the slot is an optimisation, not the guard.
 */
@Injectable()
export class SubscriptionsJob implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(SubscriptionsJob.name);
  private timer?: NodeJS.Timeout;
  private first?: NodeJS.Timeout;
  private static readonly SLOT = 'asub:daily:slot';
  private static readonly SLOT_TTL_S = 20 * 3600;
  private static readonly TICK_MS = 3_600_000;

  constructor(
    private readonly subs: SubscriptionsService,
    private readonly cache: CacheService,
  ) {}

  onModuleInit(): void {
    this.first = setTimeout(() => void this.tick(), 90_000);
    this.timer = setInterval(() => void this.tick(), SubscriptionsJob.TICK_MS);
    this.first.unref();
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.first) clearTimeout(this.first);
  }

  async tick(): Promise<void> {
    try {
      // Redis down: setNx throws, the tick is skipped and the next hour retries.
      const got = await this.cache.setNx(SubscriptionsJob.SLOT, new Date().toISOString(), SubscriptionsJob.SLOT_TTL_S);
      if (!got) return;
      const r = await this.subs.runDaily();
      if (r.charges || r.notified) this.log.log(`subscriptions: ${JSON.stringify(r)}`);
    } catch (e) {
      this.log.error(`subscription run failed: ${(e as Error).message}`);
    }
  }
}
