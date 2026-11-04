import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { StoreBillingService } from './store-billing.service';

/**
 * Hourly store-fee run. A plain interval (same call as WalletPurgeService —
 * no scheduler dependency, §2.4). Safe with several instances: the queue rows
 * and subscription rows are locked FOR UPDATE and re-checked inside the tx.
 */
@Injectable()
export class StoreBillingJob implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(StoreBillingJob.name);
  private timer?: NodeJS.Timeout;
  private first?: NodeJS.Timeout;

  constructor(private readonly billing: StoreBillingService) {}

  onModuleInit(): void {
    this.first = setTimeout(() => void this.tick(), 2 * 60_000);
    this.timer = setInterval(() => void this.tick(), 3_600_000);
    this.first.unref();
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.first) clearTimeout(this.first);
  }

  async tick(): Promise<void> {
    try {
      const r = await this.billing.runHourly();
      if (r.merchants || r.renewed) this.log.log(`store fees: ${JSON.stringify(r)}`);
    } catch (e) {
      this.log.error(`store fee run failed: ${(e as Error).message}`);
    }
  }
}
