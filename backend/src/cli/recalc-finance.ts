/* eslint-disable no-console */
/**
 * One-off: re-settle a merchant's orders after their fee profile's `payment`
 * flag was switched ON.
 *
 * `orders.finance_managed` is a SNAPSHOT taken at order creation, so flipping
 * the profile never reached orders that already existed — a delivered logistic
 * order then settled fees-only (an "invoice") instead of paying the merchant
 * his profit.
 *
 *   npm run orders:recalc-finance -- --user 47          # dry run, writes nothing
 *   npm run orders:recalc-finance -- --user 47 --apply  # do it
 *
 * Scope: orders of --user whose CURRENT profile has payment=1 but whose
 * snapshot says finance_managed=0, type logistic/full_operation.
 *   - open / returned  → flag flipped (+ card-3 projection refreshed). Returned
 *                        orders only ever settle fees, so nothing else moves.
 *   - delivered        → per order, ONE transaction, SAME epoch, stock untouched:
 *                        reverseFinance (compensating ledger rows, wallet_txn →
 *                        rejected, rollup backed out) → drop the rejected
 *                        wallet_txn + the 'finance' phase claim so the unique
 *                        guards don't swallow the re-settlement → settleFinance.
 *
 * Idempotent: once an order is flagged it no longer matches the scope query.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderApplyService, type ApplyContext } from '../orders/order-apply.service';
import { CacheService } from '../cache/cache.service';
import { ORDER_LIST_NS, ORDER_COUNTS_NS, REPORTS_CACHE_NS, orderCacheKey, orderFinKey } from './../orders/orders.cache';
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
  deliveryFee: true,
  rtoFee: true,
  callcenterFee: true,
  payment: true,
  currencyCode: true,
  exchangeRate: true,
} as const;

async function main(): Promise<void> {
  const userArg = process.argv[process.argv.indexOf('--user') + 1];
  if (!userArg || !/^\d+$/.test(userArg)) throw new Error('--user <id> required');
  const userId = BigInt(userArg);
  const apply = process.argv.includes('--apply');

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const db = app.get(CatalogPrismaService);
  const svc = app.get(OrderApplyService);
  const cache = app.get(CacheService);

  try {
    const profiles = await db.profileFee.findMany({
      where: { payment: true },
      select: { id: true },
    });
    const orders = await db.order.findMany({
      where: {
        merchantId: userId,
        deletedAt: null,
        financeManaged: false,
        type: { in: ['logistic', 'full_operation'] },
        feeProfileId: { in: profiles.map((p) => p.id) },
      },
      select: SELECT,
      orderBy: { id: 'asc' },
    });

    const delivered = orders.filter((o) => o.status === 'delivered');
    const rest = orders.filter((o) => o.status !== 'delivered');
    console.log(
      `${apply ? 'APPLY' : 'DRY RUN'} — user ${userId}: ${orders.length} order(s) in scope ` +
        `(${delivered.length} delivered → re-settle, ${rest.length} other → flag flip)`,
    );
    for (const o of orders) {
      console.log(`  #${o.id}  ${o.type}  ${o.status}  epoch ${o.epoch}  total ${o.primaryTotal}`);
    }
    if (!apply) {
      console.log('\nNothing written. Re-run with --apply.');
      return;
    }

    for (const o of rest) {
      await db.$transaction(async (tx) => {
        await tx.order.update({ where: { id: o.id }, data: { financeManaged: true } });
        const ctx: ApplyContext = { ...o, financeManaged: true } as ApplyContext;
        await svc.refreshProjection(tx, ctx);
      });
      console.log(`flagged #${o.id} (${o.status})`);
    }

    for (const o of delivered) {
      await db.$transaction(
        async (tx) => {
          // Lock the row so a concurrent status move can't interleave.
          await tx.$queryRaw`SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;

          const ctxOld = { ...o } as ApplyContext;
          await svc.reverseFinance(tx, ctxOld);

          // reverseFinance rejected the txn and backed the rollup out. Remove
          // the dead row + the phase claim so settleFinance can run again at
          // this epoch (uq_wtxn_event / order_phase_applied would otherwise
          // make onSettled/claimPhase silently no-op).
          await tx.walletTxn.deleteMany({
            where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'rejected' },
          });
          await tx.orderPhaseApplied.deleteMany({
            where: { orderId: o.id, epoch: o.epoch, phase: 'finance' },
          });

          await tx.order.update({ where: { id: o.id }, data: { financeManaged: true } });
          const fresh = await tx.order.findFirstOrThrow({
            where: { id: o.id },
            select: SELECT,
          });
          await svc.settleFinance(tx, fresh as ApplyContext, null);

          const after = await tx.order.findFirstOrThrow({
            where: { id: o.id },
            select: { marketerPrimaryNet: true, feesTotal: true },
          });
          console.log(
            `re-settled #${o.id}: primaryNet ${after.marketerPrimaryNet} − fees ${after.feesTotal}`,
          );
        },
        { timeout: 30_000 },
      );
    }

    for (const o of orders) await cache.del(orderCacheKey(o.id), orderFinKey(o.id));
    for (const ns of [ORDER_LIST_NS, ORDER_COUNTS_NS, WALLET_LIST_NS, INVOICES_LIST_NS, REPORTS_CACHE_NS]) {
      await cache.bumpVersion(ns);
    }
    console.log('\nDone. Caches invalidated.');
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
