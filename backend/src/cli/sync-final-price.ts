/* eslint-disable no-console */
/**
 * Fix fee-profile (Payment ON) orders whose FINAL price was typed over the
 * order total, so the door collects one number and the wallet pays on another
 * (e.g. final 149, primary 25 → payout 25).
 *
 * For each order of --merchant (logistic / full_operation, finance_managed,
 * not cancelled/returned, final_total set) where primary + lift ≠ final:
 *   lift_total = final_total − primary_total ; grand_total = final_total
 *   (primary stays; the extra the customer pays is booked as lift)
 *   - delivered      → reverseFinance → drop rejected txn + phase claim →
 *                      settleFinance (same epoch, one transaction, row locked)
 *   - everything else → projection refreshed
 *
 *   npm run orders:sync-final-price:dev -- --merchant 132            # DRY RUN
 *   npm run orders:sync-final-price:dev -- --merchant 132 --apply
 *   docker compose exec backend npm run orders:sync-final-price -- --merchant 132 [--apply]
 *
 * Idempotent: a fixed order no longer matches.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderApplyService, type ApplyContext } from '../orders/order-apply.service';
import { CacheService } from '../cache/cache.service';
import {
  ORDER_LIST_NS,
  ORDER_COUNTS_NS,
  REPORTS_CACHE_NS,
  orderCacheKey,
  orderFinKey,
} from '../orders/orders.cache';
import { OrderMoneyRollupService } from '../orders/order-money-rollup.service';
import { WALLET_LIST_NS } from '../wallet/wallet.cache';
import { INVOICES_LIST_NS } from '../invoices/invoices.cache';

const SELECT = {
  id: true,
  epoch: true,
  type: true,
  status: true,
  merchantId: true,
  countryId: true,
  stockManaged: true,
  financeManaged: true,
  deductCost: true,

  feeFree: true,
  feePayerId: true,
  feeProfileId: true,
  primaryTotal: true,
  grandTotal: true,
  finalTotal: true,
  liftTotal: true,
  deliveryFee: true,
  rtoFee: true,
  callcenterFee: true,
  currencyCode: true,
  exchangeRate: true,
  payment: true,
  marketerPrimaryNet: true,
  marketerLiftNet: true,
  companyLiftNet: true,
  feesTotal: true,
} as const;

async function main(): Promise<void> {
  const i = process.argv.indexOf('--merchant');
  const arg = i >= 0 ? process.argv[i + 1] : undefined;
  if (!arg || !/^\d+$/.test(arg)) throw new Error('--merchant <id> required');
  const merchantId = BigInt(arg);
  const apply = process.argv.includes('--apply');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(CatalogPrismaService);
  const svc = app.get(OrderApplyService);
  const cache = app.get(CacheService);

  try {
    const all = await db.order.findMany({
      where: {
        merchantId,
        deletedAt: null,
        financeManaged: true,
        feeProfileId: { not: null },
        type: { in: ['logistic', 'full_operation'] },
        status: { notIn: ['cancelled', 'returned'] },
        finalTotal: { not: null },
      },
      select: SELECT,
      orderBy: { id: 'asc' },
    });
    const orders = all.filter(
      (o) =>
        o.finalTotal !== null &&
        o.finalTotal.greaterThanOrEqualTo(o.primaryTotal) &&
        !o.primaryTotal.add(o.liftTotal).equals(o.finalTotal),
    );
    const delivered = orders.filter((o) => o.status === 'delivered');
    console.log(
      `${apply ? 'APPLY' : 'DRY RUN'} — merchant #${merchantId}: ${orders.length} order(s) ` +
        `(${delivered.length} delivered → re-settle, ${orders.length - delivered.length} open → projection)`,
    );
    for (const o of orders) {
      console.log(
        `  #${o.id} ${o.status}  primary ${o.primaryTotal} + lift ${o.liftTotal}  → final ${o.finalTotal}`,
      );
    }
    if (!apply) {
      console.log('\nNothing written. Re-run with --apply.');
      return;
    }

    for (const o of orders) {
      const final = o.finalTotal!;
      const newLift = final.sub(o.primaryTotal);
      await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
          const isDelivered = o.status === 'delivered';
          if (isDelivered) {
            await svc.reverseFinance(tx, { ...o } as ApplyContext);
            await tx.walletTxn.deleteMany({
              where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'rejected' },
            });
            await tx.orderPhaseApplied.deleteMany({
              where: { orderId: o.id, epoch: o.epoch, phase: 'finance' },
            });
          }
          await tx.order.update({
            where: { id: o.id },
            data: { liftTotal: newLift, grandTotal: final },
          });
          const fresh = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
          if (isDelivered) {
            await svc.settleFinance(tx, fresh as ApplyContext, null);
          } else {
            await svc.refreshProjection(tx, fresh as ApplyContext);
          }
          console.log(`fixed #${o.id}: lift ${o.liftTotal} → ${newLift}`);
        },
        { timeout: 30_000 },
      );
    }

    for (const o of orders) await cache.del(orderCacheKey(o.id), orderFinKey(o.id));
    for (const ns of [ORDER_LIST_NS, ORDER_COUNTS_NS, WALLET_LIST_NS, INVOICES_LIST_NS, REPORTS_CACHE_NS]) {
      await cache.bumpVersion(ns);
    }
    // The three money cards above the queue read the rollup table, not orders.
    await app.get(OrderMoneyRollupService).syncMany(orders.map((o) => o.id));
    console.log('\nDone. Caches invalidated.');
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
