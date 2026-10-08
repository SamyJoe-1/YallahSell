import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsSettingsService } from './qs-settings.service';
import { QsShipmentService } from './qs-shipment.service';
import { QsAttemptService } from './qs-attempt.service';
import { QsTrackingService } from './qs-tracking.service';

export interface CronReport {
  ran: boolean;
  summary: string;
}

/**
 * The every-6-hours sweep.
 *
 * An interval, not `@nestjs/schedule` (not a dependency; doctrine §2.4) — same
 * shape as IntakePurgeService. The tick is short (5 min) and asks "is a run
 * DUE?" against `qs_settings.last_cron_at` + `cron_interval_min`, so changing
 * the cadence in settings takes effect without a restart.
 *
 * MULTI-INSTANCE SAFE: a Redis `SET NX` lock means that with N API replicas
 * exactly one runs a given cycle. The lock TTL exceeds a worst-case cycle, and
 * a crash simply lets it expire.
 *
 * A cycle does four things, in this order, because each feeds the next:
 *   1. reconcile — finish half-done work (stale `pushing`, un-moved orders,
 *      delivered/returned parcels whose order did not follow);
 *   2. catch-up  — push every WFD order nobody pushed (incl. out-of-stock ones,
 *      retried in case QS was restocked);
 *   3. sync      — poll open parcels, move delivered/returned orders;
 *   4. purge     — drop call-log rows older than 14 days.
 *
 * Every step is a no-op while `enabled = 0`, so this class is inert until the
 * owner arms the module.
 */
@Injectable()
export class QsCronService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QsCronService.name);
  private static readonly TICK_MS = 5 * 60_000;
  private static readonly LOCK_KEY = 'qs:cron:lock';
  private static readonly LOCK_TTL_S = 20 * 60;
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly settings: QsSettingsService,
    private readonly shipments: QsShipmentService,
    private readonly cache: CacheService,
    private readonly db: CatalogPrismaService,
    private readonly attempts: QsAttemptService,
    private readonly tracking: QsTrackingService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), QsCronService.TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    try {
      const cfg = await this.settings.get();
      if (!cfg.enabled || !cfg.cronEnabled) return;
      const due =
        !cfg.lastCronAt ||
        Date.now() - cfg.lastCronAt.getTime() >= cfg.cronIntervalMin * 60_000;
      if (due) await this.runCycle('interval');
    } catch (e) {
      this.logger.error(`QS cron tick failed: ${(e as Error).message}`);
    }
  }

  /** Also the body of the "Run cycle now" button. */
  async runCycle(reason: string): Promise<CronReport> {
    if (this.running)
      return { ran: false, summary: 'A cycle is already running here.' };
    const cfg = await this.settings.get();
    if (!cfg.enabled)
      return { ran: false, summary: 'QS Integration is disabled.' };
    const got = await this.cache.setNx(
      QsCronService.LOCK_KEY,
      reason,
      QsCronService.LOCK_TTL_S,
    );
    if (!got)
      return { ran: false, summary: 'Another instance holds the cycle lock.' };

    this.running = true;
    try {
      const rec = await this.shipments.reconcile();
      const caught = await this.shipments.catchUpWfd();
      const sync = await this.shipments.syncOpen();
      const hist = await this.tracking.syncOpen();
      const rec2 = await this.shipments.reconcile();
      await this.db.$executeRaw`
        DELETE FROM qs_call_log WHERE created_at < NOW() - INTERVAL 14 DAY LIMIT 5000`;
      await this.attempts.prune();
      const c = (o: string): number =>
        caught.filter((x) => x.outcome === o).length;
      const summary =
        `catch-up: ${c('pushed')} pushed, ${c('already')} already, ` +
        `${c('out_of_stock')} out-of-stock, ${c('failed') + c('invalid')} failed/invalid · ` +
        `sync: ${sync.checked} checked, ${sync.delivered} delivered, ` +
        `${sync.returned} returned, ${sync.cancelled} cancelled` +
        ` · history: ${hist.checked} checked, ${hist.added} new events` +
        (sync.error ? `, ERROR ${sync.error}` : '') +
        ` · repaired: ${rec.repushed + rec.moved + rec.finalised + rec2.moved + rec2.finalised}`;
      await this.settings.recordCron(`[${reason}] ${summary}`);
      this.logger.log(`QS cycle (${reason}): ${summary}`);
      return { ran: true, summary };
    } catch (e) {
      const msg = `cycle failed: ${(e as Error).message}`;
      this.logger.error(`QS ${msg}`);
      await this.settings
        .recordCron(`[${reason}] ${msg}`)
        .catch(() => undefined);
      return { ran: true, summary: msg };
    } finally {
      this.running = false;
      await this.cache.del(QsCronService.LOCK_KEY).catch(() => undefined);
    }
  }
}
