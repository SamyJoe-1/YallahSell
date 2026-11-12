/* eslint-disable no-console */
/**
 * Re-sync the three money cards above the Orders queue (Total Revenue / Total
 * Earnings / Total Returns) for ONE merchant.
 *
 * The cards do not read `orders` — they read a pre-summed rollup table
 * (order_money_daily / order_money_snap, migration 074) that is updated by the
 * order write paths. Anything that edited orders around those paths (scripts,
 * manual SQL, a restore) leaves the cards on the old numbers. This re-syncs
 * every order of the merchant through the SAME locking sync the write paths
 * use (idempotent — only the difference is applied), then busts the card +
 * list caches.
 *
 *   docker compose exec backend npm run orders:resync-cards -- --merchant 132
 *
 * It also prints what the Revenue card must show (Σ grand_total of the
 * merchant's orders that are not cancelled / duplicated / returned) so the
 * page can be checked against the database.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { OrderMoneyRollupService } from '../orders/order-money-rollup.service';
import {
  ORDER_LIST_NS,
  ORDER_COUNTS_NS,
  ORDER_MONEY_NS,
  REPORTS_CACHE_NS,
} from '../orders/orders.cache';

async function main(): Promise<void> {
  const i = process.argv.indexOf('--merchant');
  const arg = i >= 0 ? process.argv[i + 1] : undefined;
  if (!arg || !/^\d+$/.test(arg)) throw new Error('--merchant <id> required');
  const merchantId = BigInt(arg);

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const db = app.get(CatalogPrismaService);
    const rollup = app.get(OrderMoneyRollupService);
    const cache = app.get(CacheService);

    const orders = await db.order.findMany({
      where: { merchantId },
      select: { id: true, status: true, grandTotal: true },
      orderBy: { id: 'asc' },
    });
    const ids = orders.map((o) => o.id);
    const changed = await rollup.syncMany(ids);
    console.log(`merchant #${merchantId}: ${ids.length} order(s) scanned, ${changed} card contribution(s) corrected`);

    const counted = orders.filter((o) => !['cancelled', 'duplicated', 'returned'].includes(o.status));
    const revenue = counted.reduce((s, o) => s + Number(o.grandTotal), 0);
    console.log(
      `Total Revenue should read ${revenue.toFixed(2)} over ${counted.length} order(s) ` +
        `(with no filter applied; the page's filters narrow it).`,
    );

    for (const ns of [ORDER_MONEY_NS, ORDER_LIST_NS, ORDER_COUNTS_NS, REPORTS_CACHE_NS]) {
      await cache.bumpVersion(ns);
    }
    console.log('Done. Refresh the Orders page.');
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
