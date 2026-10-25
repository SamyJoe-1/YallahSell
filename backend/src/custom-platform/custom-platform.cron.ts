import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CustomPlatformService } from './custom-platform.service';

/** 06:00 Africa/Cairo — the owner's push time. Cairo observes DST, so this is
 * 03:00 UTC in summer and 04:00 UTC in winter; computing it in the zone keeps
 * it at 6 AM local all year with no manual change. */
const ZONE = 'Africa/Cairo';
const PUSH_HOUR = 6;

/** Cairo calendar day + hour for an instant. */
export function cairoNow(d = new Date()): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string): string => parts.find((p) => p.type === t)?.value ?? '';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

/**
 * Daily push. An interval, not `@nestjs/schedule` (not a dependency; §2.4) —
 * same shape as QsCronService. Every 5 min it asks "is it ≥ 06:00 Cairo and has
 * this feed not run today?". The claim is ONE conditional UPDATE on
 * `last_cron_day`, so with N replicas exactly one wins per feed per day, and a
 * server that was down at 06:00 catches up when it comes back the same day.
 */
@Injectable()
export class CustomPlatformCron implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CustomPlatformCron.name);
  private static readonly TICK_MS = 5 * 60_000;
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly platforms: CustomPlatformService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), CustomPlatformCron.TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    const { day, hour } = cairoNow();
    if (hour < PUSH_HOUR) return;
    this.running = true;
    try {
      const due = await this.db.$queryRaw<{ id: number }[]>`
        SELECT f.id FROM custom_platform_feeds f
          JOIN custom_platforms p ON p.id = f.platform_id AND p.deleted_at IS NULL
         WHERE f.enabled = 1 AND f.kind = 'products'
           AND (f.last_cron_day IS NULL OR f.last_cron_day < ${day})`;
      for (const { id } of due) {
        const claimed = await this.db.$executeRaw`
          UPDATE custom_platform_feeds SET last_cron_day = ${day}
           WHERE id = ${id} AND enabled = 1 AND (last_cron_day IS NULL OR last_cron_day < ${day})`;
        if (claimed === 0) continue; // another replica took it
        try {
          await this.platforms.pushAll(Number(id));
        } catch (e) {
          this.logger.error(`custom platform feed ${id} push crashed: ${(e as Error).message}`);
        }
      }
      await this.db.$executeRaw`
        DELETE pl FROM custom_platform_run_payloads pl
          JOIN custom_platform_runs r ON r.id = pl.run_id
         WHERE r.created_at < NOW() - INTERVAL 90 DAY`;
      await this.db.$executeRaw`
        DELETE FROM custom_platform_runs WHERE created_at < NOW() - INTERVAL 90 DAY LIMIT 5000`;
    } catch (e) {
      this.logger.error(`custom platform cron tick failed: ${(e as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
