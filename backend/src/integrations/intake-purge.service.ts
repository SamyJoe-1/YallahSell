import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';

/**
 * The sweep for `integration_intake_job` (047).
 *
 * Same shape as `WalletPurgeService` / `CatalogCountsService`: an interval, not
 * a cron — `@nestjs/schedule` is not a dependency and this is not the feature
 * that adds one (doctrine §2.4). "Roughly once a week, off the request path" is
 * the whole requirement.
 *
 * WHAT IT DELETES
 *   • `done` jobs older than 7 days — the order exists, `orders.integration_id`
 *     is the durable link, and the raw payload has done its job. Kept a week so
 *     "did this order come through?" is answerable right after it lands.
 *   • `dead` jobs whose LAST attempt was 7+ days ago — the operator has had a
 *     week to inspect, retry, or keep it; after that it is noise. The owner's
 *     ruling: weekly purge of anything dead ≥ 7 days.
 *
 *   • `ignored` orders older than 7 days (155) — nobody ever acts on them.
 *
 * WHAT IT KEEPS
 *   pending / retrying — live work, regardless of age.
 *   dead jobs touched within 7 days — still on someone's desk.
 */
@Injectable()
export class IntakePurgeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(IntakePurgeService.name);

  /** Weekly. */
  private static readonly SWEEP_MS = 7 * 86_400_000;
  private static readonly RETAIN_MS = 7 * 86_400_000;

  private timer?: NodeJS.Timeout;

  constructor(private readonly db: CatalogPrismaService) {}

  onModuleInit(): void {
    void this.sweep('startup');
    this.timer = setInterval(
      () => void this.sweep('interval'),
      IntakePurgeService.SWEEP_MS,
    );
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(reason: string): Promise<void> {
    const cutoff = new Date(Date.now() - IntakePurgeService.RETAIN_MS);
    try {
      const { count } = await this.db.integrationIntakeJob.deleteMany({
        where: {
          status: { in: ['done', 'dead', 'ignored'] },
          updatedAt: { lt: cutoff },
        },
      });
      if (count > 0) {
        this.logger.log(
          `swept ${count} intake job(s) older than 7d (${reason}).`,
        );
      }
    } catch (err) {
      // Harmless rows; the next run retries. Loud so a persistent failure shows.
      this.logger.error(
        `intake_job sweep failed (${reason}): ${(err as Error).message}`,
      );
    }
  }
}
