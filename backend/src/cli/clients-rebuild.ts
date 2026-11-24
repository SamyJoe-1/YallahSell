/* eslint-disable no-console */
/**
 * Rebuild the per-client order rollup (migration 123) from `orders`.
 *
 *   npm run clients:rebuild            full: every client (the first-boot backfill, on demand)
 *   npm run clients:rebuild -- --days 7   only clients touched by an order updated in the last 7 days
 *
 * Idempotent and safe against live traffic — the same locking `sync` the
 * write path uses. The app also does this by itself: a full backfill on first
 * boot after the migration and a 2-day reconcile every 24h.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { ClientStatsService } from '../clients/client-stats.service';

async function main(): Promise<void> {
  const i = process.argv.indexOf('--days');
  const days = i > -1 ? Number(process.argv[i + 1]) : null;
  if (days !== null && (!Number.isFinite(days) || days < 1)) {
    throw new Error('--days must be a positive number');
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const stats = app.get(ClientStatsService, { strict: false });
    const t = Date.now();
    const r = await stats.reconcile(days);
    console.log(`scanned ${r.scanned} client(s), corrected ${r.fixed} in ${((Date.now() - t) / 1000).toFixed(1)}s`);
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
