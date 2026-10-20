import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { WalletWriteService } from './wallet-write.service';

/**
 * The 30-day sweep for `wallet_txn`.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY AN INTERVAL, NOT A CRON
 * ─────────────────────────────────────────────────────────────────────────────
 * Same call as `CatalogCountsService`: this job's only real requirement is
 * "roughly once a day, off the request path". A cron needs a scheduler package
 * and a timezone policy; an interval needs neither and has no clock-change edge
 * cases. `@nestjs/schedule` is not a dependency of this project and this is not
 * the feature that should add one (doctrine §2.4).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT IT DELETES, AND WHAT IT LEAVES
 * ─────────────────────────────────────────────────────────────────────────────
 * Hard-deletes every `kind='order'` `wallet_txn` row whose `created_at` is ≥ 30
 * days old AND whose status is not `pending`. `pending` rows are an accountant's
 * parked decision and are kept until decided. `kind='payout'` rows (046 invoice
 * payments) are KEPT forever — each carries a payment's proof-of-transfer link.
 * Balances (`wallet_rollup`) are NOT touched — the rollup is the durable
 * lifetime ledger, `wallet_txn` is a rolling window. See
 * WalletWriteService.deleteTxn / .purgeExpired for the full reasoning.
 */
@Injectable()
export class WalletPurgeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WalletPurgeService.name);
  /** 24h — see the header on why this is an interval and not a cron. */
  private static readonly SWEEP_MS = 86_400_000;
  /** Rows older than this, and not pending, are swept. */
  private static readonly RETAIN_DAYS = 30;
  private timer?: NodeJS.Timeout;

  constructor(private readonly write: WalletWriteService) {}

  onModuleInit(): void {
    // ▲ DISABLED on the owner's instruction (2026-10-19): wallet_txn order rows
    // are kept for now — merchants must keep seeing their wallet records. The
    // 30-day sweep is commented out, NOT removed. Re-enable ONLY when the owner
    // asks: uncomment the block below.
    //
    // void this.sweep('startup');
    // this.timer = setInterval(
    //   () => void this.sweep('interval'),
    //   WalletPurgeService.SWEEP_MS,
    // );
    // this.timer.unref();
    this.logger.log(
      'wallet_txn 30-day sweep is DISABLED (owner instruction) — rows are kept.',
    );
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async sweep(reason: string): Promise<void> {
    try {
      const removed = await this.write.purgeExpired(
        WalletPurgeService.RETAIN_DAYS,
      );
      if (removed > 0) {
        this.logger.log(
          `Swept ${removed} wallet_txn row(s) older than ${WalletPurgeService.RETAIN_DAYS}d (${reason}).`,
        );
      }
    } catch (err) {
      // A failed sweep is not an incident — the rows are harmless and the next
      // run retries. Log loudly so a persistent failure is visible.
      this.logger.error(
        `wallet_txn sweep failed (${reason}): ${(err as Error).message}`,
      );
    }
  }
}
