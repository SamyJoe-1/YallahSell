/**
 * The intake queue's worker (047).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * AN INTERVAL, NOT A CRON — the same call `WalletPurgeService` and
 * `CatalogCountsService` make. `@nestjs/schedule` is not a dependency of this
 * project and this is not the feature that adds one (doctrine §2.4). The tick
 * is frequent (a fresh order must not wait), and retries space themselves out
 * through each job's `nextAttemptAt`, not through the tick.
 * ─────────────────────────────────────────────────────────────────────────────
 * Two ways in:
 *   • the interval — sweeps every due job, including hourly retries;
 *   • `kick()` — the webhook calls it fire-and-forget right after enqueue, so
 *     the happy path becomes an order in a second, not on the next tick.
 * Both funnel through `drain()`, which is guarded against overlap: a slow batch
 * never stacks a second worker on top of itself.
 */

import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  OrderIngestService,
  IntakeTerminal,
} from '../orders/order-ingest.service';
import { IntakeQueueService, type ClaimedJob } from './intake-queue.service';

@Injectable()
export class IntakeQueueConsumer implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(IntakeQueueConsumer.name);
  private static readonly TICK_MS = 60_000;
  /** A generous ceiling per tick — thousands/day is a few per minute. */
  private static readonly BATCH = 100;

  private timer?: NodeJS.Timeout;
  private draining = false;

  constructor(
    private readonly queue: IntakeQueueService,
    private readonly ingest: OrderIngestService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(
      () => void this.drain('interval'),
      IntakeQueueConsumer.TICK_MS,
    );
    this.timer.unref();
    void this.drain('startup');
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Fire-and-forget nudge from the webhook door. */
  kick(): void {
    void this.drain('kick');
  }

  private async drain(reason: string): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      let total = 0;
      // Keep pulling while a full batch comes back — a burst clears in one
      // wake-up instead of one-batch-per-minute.
      for (;;) {
        const jobs = await this.queue.claimDue(IntakeQueueConsumer.BATCH);
        if (jobs.length === 0) break;
        for (const job of jobs) await this.process(job);
        total += jobs.length;
        if (jobs.length < IntakeQueueConsumer.BATCH) break;
      }
      if (total > 0) {
        IntakeQueueConsumer.logger.log(
          `drained ${total} intake job(s) (${reason})`,
        );
      }
    } catch (e) {
      IntakeQueueConsumer.logger.error(
        `drain failed (${reason}): ${e instanceof Error ? e.message : String(e)}`,
      );
    } finally {
      this.draining = false;
    }
  }

  private async process(job: ClaimedJob): Promise<void> {
    try {
      await this.ingest.run(job);
      // `run()` flipped the job to `done` inside its own transaction.
    } catch (e) {
      const terminal = e instanceof IntakeTerminal;
      await this.queue.markFailed(job, {
        terminal,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
}
