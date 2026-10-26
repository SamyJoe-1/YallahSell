/* eslint-disable no-console */
/**
 * Audit ONE user's wallet against his orders, and refresh everything that is cached.
 *
 *   docker compose exec backend npm run wallet:recalc -- --user 47            # audit, writes nothing
 *   docker compose exec backend npm run wallet:recalc -- --user 47 --apply    # + flush wallet caches
 *
 * WHAT IT CHECKS (read-only)
 *   1. Per settled order: the fees the order's snapshot says were charged
 *      (orders.fees_total + delivery_fee + callcenter_fee + rto_fee — drop-shipping
 *      keeps its operation fees in the last three, NOT in fees_total) against the
 *      merchant's `fees` ledger rows. A mismatch is listed — it means the order was
 *      settled with the wrong fees and needs re-settling (orders:recalc-finance /
 *      orders:resettle-lift).
 *   2. The wallet's stored balance row, and what its transactions add up to.
 *
 * WHAT --apply DOES: bumps the wallet / invoices / orders / reports cache
 * namespaces so the Fees column and cards are rebuilt from the database. It moves
 * NO money and rewrites NO order — a wallet balance is only ever changed by a
 * settlement, never by this script.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Prisma } from '../prisma/catalog/generated';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ORDER_LIST_NS, ORDER_COUNTS_NS, REPORTS_CACHE_NS } from '../orders/orders.cache';
import { WALLET_LIST_NS } from '../wallet/wallet.cache';
import { INVOICES_LIST_NS } from '../invoices/invoices.cache';

const D = Prisma.Decimal;

async function main(): Promise<void> {
  const userArg = process.argv[process.argv.indexOf('--user') + 1];
  if (!userArg || !/^\d+$/.test(userArg)) throw new Error('--user <id> required');
  const userId = BigInt(userArg);
  const apply = process.argv.includes('--apply');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(CatalogPrismaService);
  const cache = app.get(CacheService);

  try {
    console.log(`${apply ? 'APPLY' : 'AUDIT'} — wallet of user ${userId}`);

    const orders = await db.order.findMany({
      where: { merchantId: userId, deletedAt: null, financeSettledAt: { not: null } },
      select: {
        id: true,
        type: true,
        status: true,
        epoch: true,
        currencyCode: true,
        feesTotal: true,
        deliveryFee: true,
        callcenterFee: true,
        rtoFee: true,
      },
      orderBy: { id: 'asc' },
    });
    const ledger = await db.orderLedger.groupBy({
      by: ['orderId', 'epoch'],
      where: { userId, account: 'fees', orderId: { in: orders.map((o) => o.id) } },
      _sum: { amount: true },
    });
    const ledgerFees = new Map(ledger.map((l) => [`${l.orderId}:${l.epoch}`, (l._sum.amount ?? new D(0)).negated()]));

    let shown = new D(0);
    const bad: string[] = [];
    for (const o of orders) {
      const snap = (o.feesTotal ?? new D(0)).add(o.deliveryFee).add(o.callcenterFee).add(o.rtoFee);
      shown = shown.add(snap);
      // A delivered drop-shipping order carries delivery + call-centre INSIDE the
      // primary net (no `fees` ledger row); every other fee has a ledger row.
      const inNet = o.type === 'drop_shipping' && o.status === 'delivered' ? o.deliveryFee.add(o.callcenterFee) : new D(0);
      const expectLedger = snap.sub(inNet);
      const got = ledgerFees.get(`${o.id}:${o.epoch}`) ?? new D(0);
      if (!got.equals(expectLedger)) {
        bad.push(`  #${o.id} ${o.type}/${o.status} ${o.currencyCode}: snapshot fees ${expectLedger} vs ledger ${got}`);
      }
    }
    console.log(`  settled orders: ${orders.length}; fees column total (mixed currencies summed raw): ${shown.toFixed(2)}`);
    if (bad.length) {
      console.log(`  ${bad.length} order(s) whose fees snapshot and ledger DISAGREE (re-settle them):`);
      bad.forEach((b) => console.log(b));
    } else {
      console.log('  every settled order: fees snapshot matches the ledger.');
    }

    const roll = await db.$queryRaw<Record<string, unknown>[]>`
      SELECT withdrawn_base, pending_base FROM wallet_rollup WHERE user_id = ${userId}`;
    const txn = await db.$queryRaw<{ status: string; n: bigint; gross: string | null }[]>`
      SELECT status, COUNT(*) n, SUM(gross_base) gross FROM wallet_txn WHERE user_id = ${userId} GROUP BY status`;
    console.log(`  wallet_rollup: ${roll[0] ? JSON.stringify(roll[0]) : 'no row'}`);
    for (const t of txn) console.log(`  wallet_txn ${t.status}: ${String(t.n)} row(s), gross ${t.gross ?? '0'}`);

    if (!apply) {
      console.log('\nNothing written. Re-run with --apply to flush the caches.');
      return;
    }
    for (const ns of [WALLET_LIST_NS, INVOICES_LIST_NS, ORDER_LIST_NS, ORDER_COUNTS_NS, REPORTS_CACHE_NS]) {
      await cache.bumpVersion(ns);
    }
    console.log('\nCaches flushed — reload the wallet page.');
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
