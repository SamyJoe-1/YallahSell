/* eslint-disable no-console */
/**
 * Repair orders whose stored up-sell disagrees with their FINAL price (e.g.
 * primary 219 + lift 39.01 but final 219 → dashboard and wallet overstate).
 * Every order type, every status.
 *
 * For each order with final_total set where grand_total ≠ final or
 * lift_total ≠ final − primary:
 *   lift_total = final_total − primary_total ; grand_total = final_total
 *   - delivered + settled → reverseFinance → drop rejected txn + phase claim →
 *                           settleFinance (same epoch, one transaction, row
 *                           locked). Primary net and fees MUST come out
 *                           unchanged, otherwise that order is rolled back and
 *                           reported. An accountant's hold/reject resets to
 *                           approved (fresh settlement).
 *   - everything else     → columns + projection
 *
 *   npm run orders:sync-final-price:dev                             # DRY RUN, all merchants
 *   npm run orders:sync-final-price:dev -- --merchant 132 --apply
 *   docker compose exec backend npm run orders:sync-final-price -- [--merchant <id>] [--apply]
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
  financeSettledAt: true,
} as const;

async function main(): Promise<void> {
  const i = process.argv.indexOf('--merchant');
  const arg = i >= 0 ? process.argv[i + 1] : undefined;
  if (i >= 0 && (!arg || !/^\d+$/.test(arg))) throw new Error('--merchant needs a numeric id');
  const merchantId = arg ? BigInt(arg) : undefined;
  const apply = process.argv.includes('--apply');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(CatalogPrismaService);
  const svc = app.get(OrderApplyService);
  const cache = app.get(CacheService);

  try {
    const all = await db.order.findMany({
      where: { merchantId, deletedAt: null, finalTotal: { not: null } },
      select: SELECT,
      orderBy: { id: 'asc' },
    });
    const orders = all.filter((o) => {
      const final = o.finalTotal!;
      if (final.lessThan(o.primaryTotal)) return false;
      return !o.grandTotal.equals(final) || !o.liftTotal.equals(final.sub(o.primaryTotal));
    });
    const resettles = (o: (typeof orders)[number]): boolean =>
      o.status === 'delivered' && o.financeManaged && o.financeSettledAt !== null;
    console.log(
      `${apply ? 'APPLY' : 'DRY RUN'} — ${merchantId ? `merchant #${merchantId}` : 'all merchants'}: ` +
        `${orders.length} order(s), ${orders.filter(resettles).length} delivered to re-settle`,
    );
    for (const o of orders) {
      console.log(
        `  #${o.id} merchant #${o.merchantId} ${o.type} ${o.status} ${o.currencyCode}  ` +
          `primary ${o.primaryTotal} + lift ${o.liftTotal} = ${o.grandTotal}  → final ${o.finalTotal}`,
      );
    }
    if (!apply) {
      console.log('\nNothing written. Re-run with --apply.');
      return;
    }

    const failed: string[] = [];
    for (const o of orders) {
      const final = o.finalTotal!;
      const newLift = final.sub(o.primaryTotal);
      try {
        await db.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
            const resettle = resettles(o);
            if (resettle) {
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
            if (!resettle) {
              await svc.refreshProjection(tx, fresh as ApplyContext);
              return;
            }
            await svc.settleFinance(tx, fresh as ApplyContext, null);
            const after = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
            // Only the lift may move; anything else means a rate changed since delivery.
            if (
              String(after.marketerPrimaryNet) !== String(o.marketerPrimaryNet) ||
              String(after.feesTotal) !== String(o.feesTotal)
            ) {
              throw new Error(
                `primary net ${o.marketerPrimaryNet} → ${after.marketerPrimaryNet}, fees ${o.feesTotal} → ${after.feesTotal}`,
              );
            }
            console.log(`  wallet #${o.id}: lift profit ${o.marketerLiftNet} → ${after.marketerLiftNet}`);
          },
          { timeout: 30_000 },
        );
        console.log(`fixed #${o.id}: lift ${o.liftTotal} → ${newLift}`);
      } catch (e) {
        failed.push(`#${o.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (failed.length) console.error(`\nNOT changed (rolled back):\n${failed.join('\n')}`);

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
