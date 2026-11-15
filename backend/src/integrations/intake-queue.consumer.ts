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
import { GoogleSheetPollerService } from './google-sheet-poller.service';
import { AutoDispatchService } from './auto-dispatch.service';

/** One sheet-row outcome to stamp back, accumulated across a drain batch. */
interface SheetStamp {
  rows: number[];
  ref: string | null;
  outcome: 'success' | 'failed' | 'retrying';
  log?: string;
  /** Platform order created from these rows — written as `ID: <id>` on success. */
  orderId?: string;
}

@Injectable()
export class IntakeQueueConsumer implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(IntakeQueueConsumer.name);
  private static readonly TICK_MS = 60_000;
  /** A generous ceiling per tick — thousands/day is a few per minute. */
  private static readonly BATCH = 100;

  /** Done orders wait this long (from the FIRST one) before one bulk sheet write. */
  private static readonly DONE_WINDOW_MS = 60_000;
  private static readonly DONE_MAX_ATTEMPTS = 3;

  private timer?: NodeJS.Timeout;
  private draining = false;
  // Done (order created, immutable) sheet rows awaiting their `ID: <id>` write.
  // Event-driven: the first done opens a window, nothing runs while it is empty.
  private doneBuf = new Map<number, SheetStamp[]>();
  private doneTimer?: NodeJS.Timeout;
  private doneAttempts = 0;

  constructor(
    private readonly queue: IntakeQueueService,
    private readonly ingest: OrderIngestService,
    private readonly sheetPoller: GoogleSheetPollerService,
    private readonly autoDispatch: AutoDispatchService,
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
    if (this.doneTimer) clearTimeout(this.doneTimer);
    void this.flushDone();
  }

  /** Fire-and-forget nudge from the webhook door. */
  kick(): void {
    void this.drain('kick');
  }

  private async drain(reason: string): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    // Google Sheet outcomes are batched per sheet-row and flushed once at the
    // end — one `values.batchUpdate` for a whole drain instead of one per job.
    const stamps = new Map<number, SheetStamp[]>();
    // Orders this drain created from a Google Sheet — the auto-dispatch input.
    const sheetOrders: bigint[] = [];
    try {
      let total = 0;
      // Keep pulling while a full batch comes back — a burst clears in one
      // wake-up instead of one-batch-per-minute.
      for (;;) {
        const jobs = await this.queue.claimDue(IntakeQueueConsumer.BATCH);
        if (jobs.length === 0) break;
        for (const job of jobs) await this.process(job, stamps, sheetOrders);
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

    for (const [sheetRowId, entries] of stamps) {
      await this.sheetPoller
        .stampOutcome(sheetRowId, entries)
        .catch((e: unknown) =>
          IntakeQueueConsumer.logger.error(
            `sheet stamp flush failed for gsheet ${sheetRowId}: ${
              e instanceof Error ? e.message : String(e)
            }`,
          ),
        );
    }

    // After the stamps, and not awaited: a 100-order QS push must not hold the
    // drain guard. Never throws (it logs its own failures).
    if (sheetOrders.length > 0) void this.autoDispatch.run(sheetOrders);
  }

  private async process(
    job: ClaimedJob,
    stamps: Map<number, SheetStamp[]>,
    sheetOrders: bigint[],
  ): Promise<void> {
    const isSheet = job.source === 'google_sheet';
    try {
      // A sheet retry re-reads the SAME ROW from the live sheet — never the
      // payload stored on the first attempt — so a merchant's fix is seen.
      if (isSheet && (job.attempts > 0 || job.lastError)) {
        const fresh = await this.sheetPoller.refreshPayload(job.headersJson);
        if (!fresh.ok) {
          if (fresh.terminal) throw new IntakeTerminal(fresh.reason);
          throw new Error(fresh.reason);
        }
        if (fresh.body !== job.rawPayload) {
          await this.queue.updatePayload(job.id, fresh.body);
          job.rawPayload = fresh.body;
        }
      }
      const { orderId } = await this.ingest.run(job);
      if (isSheet && orderId) sheetOrders.push(BigInt(orderId));
      // `run()` flipped the job to `done` inside its own transaction.
      // Done = order exists for good. Its sheet write is decoupled: it joins
      // the 60s bulk window and can fail without touching the order.
      this.collectStamp(job, this.doneBuf, 'success', undefined, orderId);
      this.armDoneFlush(IntakeQueueConsumer.DONE_WINDOW_MS);
    } catch (e) {
      // A sheet row can always be fixed by its owner, so a "terminal" order
      // validation error still gets the full retry ladder; only a vanished row
      // (thrown as terminal by the refresh above) parks immediately.
      const terminal =
        e instanceof IntakeTerminal &&
        (!isSheet || e.message.endsWith('is empty now.') || e.message === 'Sheet row is unknown.');
      const msg = e instanceof Error ? e.message : String(e);
      const r = await this.queue.markFailed(job, { terminal, error: msg });
      if (r.dead) {
        this.collectStamp(job, stamps, 'failed', msg);
      } else {
        this.collectStamp(
          job,
          stamps,
          'retrying',
          `Attempt ${r.attempts}/${r.maxAttempts} failed, retrying in 1h: ${msg}`,
        );
      }
    }
  }

  private armDoneFlush(ms: number): void {
    if (this.doneTimer || this.doneBuf.size === 0) return;
    this.doneTimer = setTimeout(() => void this.flushDone(), ms);
    this.doneTimer.unref();
  }

  /** One bulk write per sheet for everything that finished in the window. */
  private async flushDone(): Promise<void> {
    this.doneTimer = undefined;
    const batch = this.doneBuf;
    if (batch.size === 0) return;
    this.doneBuf = new Map();
    let anyFailed = false;
    for (const [sheetRowId, entries] of batch) {
      const ok = await this.sheetPoller
        .stampOutcome(sheetRowId, entries)
        .catch((e: unknown) => {
          IntakeQueueConsumer.logger.error(
            `done-stamp flush failed for gsheet ${sheetRowId}: ${
              e instanceof Error ? e.message : String(e)
            }`,
          );
          return false;
        });
      if (ok) continue;
      anyFailed = true;
      // Put the unwritten rows back ahead of anything that arrived meanwhile.
      this.doneBuf.set(sheetRowId, [
        ...entries,
        ...(this.doneBuf.get(sheetRowId) ?? []),
      ]);
    }
    if (!anyFailed) {
      this.doneAttempts = 0;
      this.armDoneFlush(IntakeQueueConsumer.DONE_WINDOW_MS);
      return;
    }
    this.doneAttempts++;
    if (this.doneAttempts >= IntakeQueueConsumer.DONE_MAX_ATTEMPTS) {
      IntakeQueueConsumer.logger.error(
        `giving up writing order IDs to sheet after ${this.doneAttempts} attempts (orders are unaffected)`,
      );
      this.doneAttempts = 0;
      this.doneBuf = new Map();
      return;
    }
    this.armDoneFlush(IntakeQueueConsumer.DONE_WINDOW_MS * this.doneAttempts);
  }

  /** Parse the `x-gsheet-*` headers a sheet poll attached and queue a stamp. */
  private collectStamp(
    job: ClaimedJob,
    stamps: Map<number, SheetStamp[]>,
    outcome: 'success' | 'failed' | 'retrying',
    log?: string,
    orderId?: string,
  ): void {
    if (job.source !== 'google_sheet') return;
    const h = job.headersJson;
    if (!h || typeof h !== 'object') return;
    const hdr = h as Record<string, unknown>;
    const idRaw = hdr['x-gsheet-sheet-id'];
    const sheetRowId =
      typeof idRaw === 'string' || typeof idRaw === 'number'
        ? Number(idRaw)
        : 0;
    if (!Number.isInteger(sheetRowId) || sheetRowId <= 0) return;
    let rows: number[] = [];
    const rowsRaw = hdr['x-gsheet-rows'];
    if (typeof rowsRaw === 'string') {
      try {
        const parsed = JSON.parse(rowsRaw) as unknown;
        if (Array.isArray(parsed)) {
          rows = parsed
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n > 0);
        }
      } catch {
        /* fall through to the single-row header */
      }
    }
    if (rows.length === 0) {
      const oneRaw = hdr['x-gsheet-row'];
      const one =
        typeof oneRaw === 'string' || typeof oneRaw === 'number'
          ? Number(oneRaw)
          : 0;
      if (Number.isInteger(one) && one > 0) rows = [one];
    }
    if (rows.length === 0) return;
    const list = stamps.get(sheetRowId) ?? [];
    list.push({ rows, ref: null, outcome, log, orderId });
    stamps.set(sheetRowId, list);
  }
}
