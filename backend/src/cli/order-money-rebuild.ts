/**
 * Backfill / repair the /orders money rollup (migration 074).
 *
 *   npm run order-money:rebuild              # every order — the first-time backfill
 *   npm run order-money:rebuild -- --days 7  # only orders created in the last 7 days
 *
 * Idempotent and safe against live traffic: each page goes through the same
 * locking `sync` the write paths use, so it only ever applies the DIFFERENCE
 * between an order's real state and its stored snapshot. Re-running on a
 * correct table changes nothing. Run it once after applying 074, and again
 * after changing the server's timezone (the day boundary moves).
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { OrderMoneyRollupService } from '../orders/order-money-rollup.service';

async function main(): Promise<void> {
  const i = process.argv.indexOf('--days');
  const days = i >= 0 ? Number(process.argv[i + 1]) : null;
  if (days !== null && (!Number.isInteger(days) || days < 1)) {
    throw new Error('--days must be a positive integer');
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const svc = app.get(OrderMoneyRollupService, { strict: false });
    const t = Date.now();
    const r = await svc.reconcile(days);
    console.log(
      `order-money: scanned ${r.scanned} order(s), corrected ${r.fixed}, in ${((Date.now() - t) / 1000).toFixed(1)}s`,
    );
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
