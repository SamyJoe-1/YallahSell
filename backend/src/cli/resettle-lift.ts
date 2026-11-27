/* eslint-disable no-console */
/**
 * One-off: re-settle a merchant's orders after the 50/50 lift split was removed
 * (the merchant now keeps ALL of the up-sell / cross-sell profit; our cut is the
 * fee profile's per-unit fee, charged as a normal fee).
 *
 *   npm run orders:resettle-lift -- --user 47          # dry run, writes nothing
 *   npm run orders:resettle-lift -- --user 47 --apply  # do it
 *
 * Scope: orders of --user that carry lift lines.
 *   - delivered + already settled → per order, ONE transaction, SAME epoch,
 *                    stock untouched. First the per-unit up-sell / cross-sell
 *                    fee is accrued from the fee profile if it is missing (a
 *                    drop-shipping order reads the `dropshipping` profile), then:
 *                    reverseFinance (compensating ledger rows, wallet_txn →
 *                    rejected, rollup backed out + journalled) → drop the
 *                    rejected txn + the 'finance' phase claim → settleFinance.
 *                    An order with nothing to change (no company share, no missing
 *                    fee) is left completely alone — no churn rows.
 *                    GUARD: primary net must come out IDENTICAL, and fees may
 *                    only grow by the up/cross-sell rows just accrued; anything
 *                    else (e.g. a country rate changed since delivery) rolls the
 *                    order's transaction back and reports it.
 *   - open (finance-managed, not yet settled) → projection refreshed only.
 *
 * Note: an accountant's hold/reject on a re-settled order resets to approved
 * (a fresh settlement), same as recalc-finance.
 * Idempotent: a re-settled order has nothing left to change and is skipped.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Prisma } from '../prisma/catalog/generated';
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
  currencyCode: true,
  exchangeRate: true,
  payment: true,
  marketerPrimaryNet: true,
  marketerLiftNet: true,
  companyLiftNet: true,
  feesTotal: true,
} as const;

class NoChange extends Error {}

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
    const base = {
      merchantId: userId,
      deletedAt: null,
      financeManaged: true,
      liftTotal: { gt: 0 },
    } as const;
    const settled = await db.order.findMany({
      where: {
        ...base,
        status: 'delivered',
        financeSettledAt: { not: null },
      },
      select: SELECT,
      orderBy: { id: 'asc' },
    });
    const open = await db.order.findMany({
      where: { ...base, status: { in: ['confirmed', 'wfd', 'dip'] } },
      select: SELECT,
      orderBy: { id: 'asc' },
    });

    console.log(
      `${apply ? 'APPLY' : 'DRY RUN'} — user ${userId}: ${settled.length} settled order(s) to re-settle, ` +
        `${open.length} open order(s) to refresh`,
    );
    let oldSum = 0;
    let deltaSum = 0;
    for (const o of settled) {
      const c = Number(o.companyLiftNet ?? 0);
      oldSum += c;
      // What the re-settlement WILL produce, computed from the order's own lines and
      // its profile, so a dry run can be checked by hand before --apply.
      const items = await db.orderItem.findMany({
        where: { orderId: o.id },
        select: { kind: true, qty: true, unitCost: true, unitPrice: true },
      });
      const qty = (k: string): number => items.filter((i) => i.kind === k).reduce((n, i) => n + i.qty, 0);
      const lineSum = (k: string, f: (i: (typeof items)[number]) => Prisma.Decimal): Prisma.Decimal =>
        items.filter((i) => i.kind === k).reduce((n, i) => n.add(f(i)), new Prisma.Decimal(0));
      const liftTotal = lineSum('up_sell', (i) => (i.unitPrice ?? new Prisma.Decimal(0)).mul(i.qty)).add(
        lineSum('cross_sell', (i) => (i.unitPrice ?? new Prisma.Decimal(0)).mul(i.qty)),
      );
      const liftCost = lineSum('up_sell', (i) => i.unitCost.mul(i.qty)).add(lineSum('cross_sell', (i) => i.unitCost.mul(i.qty)));
      const giftCost = lineSum('free_gift', (i) => i.unitCost.mul(i.qty));
      const liftRaw = liftTotal.sub(liftCost).sub(giftCost);
      const liftNetAfter = liftRaw.isNegative() ? new Prisma.Decimal(0) : liftRaw;

      // Rate per unit from the profile that prices this order (integration pin, else country).
      const profileId = await (
        svc as unknown as { unitFeeProfileId: (t: unknown, x: unknown) => Promise<number | null> }
      ).unitFeeProfileId(db, { ...o });
      const prof = profileId === null ? null : await db.profileFee.findUnique({ where: { id: profileId }, select: { details: true } });
      const cc = ((prof?.details ?? {}) as Record<string, Record<string, string>>).call_center ?? {};
      const rateUp = cc['order.upsell'];
      const rateCross = cc['order.crosssell'];
      const feeShould = new Prisma.Decimal(rateUp ?? 0).mul(qty('up_sell')).add(new Prisma.Decimal(rateCross ?? 0).mul(qty('cross_sell')));
      const feePresent =
        (await db.orderFee.aggregate({
          where: { orderId: o.id, epoch: o.epoch, feeKey: { in: ['order.upsell', 'order.crosssell'] } },
          _sum: { amount: true },
        }))._sum.amount ?? new Prisma.Decimal(0);
      const feeAdd = feeShould.sub(feePresent);
      const txn = await db.walletTxn.findFirst({
        where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'approved' },
        select: { grossSrc: true },
      });
      const now = txn?.grossSrc ?? new Prisma.Decimal(0);
      const after = (o.marketerPrimaryNet ?? new Prisma.Decimal(0))
        .add(liftNetAfter)
        .sub((o.feesTotal ?? new Prisma.Decimal(0)).add(feeAdd));
      deltaSum += Number(after.sub(now));
      console.log(
        `  #${o.id}  ${o.currencyCode}  commission now ${now.toFixed(2)} → after ${after.toFixed(2)} (${after.sub(now).isNegative() ? '' : '+'}${after.sub(now).toFixed(2)})` +
          `  | lift to merchant ${Number(o.marketerLiftNet ?? 0).toFixed(2)} → ${liftNetAfter.toFixed(2)}, company share ${c.toFixed(2)} → 0.00` +
          `  | up/cross-sell fee: ${qty('up_sell')} up + ${qty('cross_sell')} cross, rate ${rateUp ?? 'NONE'}/${rateCross ?? 'NONE'}, ` +
          `charged ${feePresent.toFixed(2)}, should be ${feeShould.toFixed(2)} → add ${feeAdd.toFixed(2)}`,
      );
    }
    console.log(`  company lift share to hand back (mixed currencies summed raw): ${oldSum.toFixed(2)}`);
    console.log(`  total commission change for this user (mixed currencies summed raw): ${deltaSum.toFixed(2)}`);
    if (!apply) {
      console.log('\nNothing written. Re-run with --apply.');
      return;
    }

    for (const o of open) {
      await db.$transaction(async (tx) => {
        await svc.refreshProjection(tx, { ...o } as ApplyContext);
      });
      console.log(`refreshed projection #${o.id} (${o.status})`);
    }

    const skipped: bigint[] = [];
    const unchanged: bigint[] = [];
    for (const o of settled) {
      try {
        await db.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;

            // Accrue the per-unit up/cross-sell fee if it is missing (idempotent:
            // uq_fees_event swallows a repeat).
            const liftFeeWhere = {
              orderId: o.id,
              epoch: o.epoch,
              feeKey: { in: ['order.upsell', 'order.crosssell'] },
            };
            const feeBefore =
              (await tx.orderFee.aggregate({ where: liftFeeWhere, _sum: { amount: true } }))._sum.amount ?? new Prisma.Decimal(0);
            const items = await tx.orderItem.findMany({
              where: { orderId: o.id },
              select: { kind: true, qty: true },
            });
            const qty = (k: string): number =>
              items.filter((i) => i.kind === k).reduce((s, i) => s + i.qty, 0);
            const ctx = { ...o } as ApplyContext;
            await svc.accrueUnitFee(tx, ctx, 'order.upsell', qty('up_sell'));
            await svc.accrueUnitFee(tx, ctx, 'order.crosssell', qty('cross_sell'));
            const feeAfter =
              (await tx.orderFee.aggregate({ where: liftFeeWhere, _sum: { amount: true } }))._sum.amount ?? new Prisma.Decimal(0);
            const feeAdded = feeAfter.sub(feeBefore);
            if (feeAdded.isZero() && (o.companyLiftNet ?? new Prisma.Decimal(0)).isZero()) {
              unchanged.push(o.id);
              throw new NoChange();
            }

            await svc.reverseFinance(tx, { ...o } as ApplyContext);
            await tx.walletTxn.deleteMany({
              where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'rejected' },
            });
            await tx.orderPhaseApplied.deleteMany({
              where: { orderId: o.id, epoch: o.epoch, phase: 'finance' },
            });

            const fresh = await tx.order.findFirstOrThrow({
              where: { id: o.id },
              select: SELECT,
            });
            await svc.settleFinance(tx, fresh as ApplyContext, null);

            const after = await tx.order.findFirstOrThrow({
              where: { id: o.id },
              select: SELECT,
            });
            // Only the lift may move. Anything else means a rate drifted since
            // delivery — refuse rather than quietly restate the primary payout.
            if (
              !after.marketerPrimaryNet?.equals(o.marketerPrimaryNet ?? 0) ||
              !after.feesTotal?.equals((o.feesTotal ?? new Prisma.Decimal(0)).add(feeAdded))
            ) {
              throw new Error(
                `primary net / fees changed beyond the new up/cross-sell fee (${o.marketerPrimaryNet} → ${after.marketerPrimaryNet}, ` +
                  `fees ${o.feesTotal} + ${feeAdded} → ${after.feesTotal})`,
              );
            }
            console.log(
              `re-settled #${o.id}: lift ${o.marketerLiftNet} → ${after.marketerLiftNet}, company ${after.companyLiftNet}, ` +
                `up/cross-sell fee +${feeAdded}, total fees ${after.feesTotal}`,
            );
          },
          { timeout: 30_000 },
        );
      } catch (e) {
        if (e instanceof NoChange) continue;
        skipped.push(o.id);
        console.error(`SKIPPED #${o.id} (rolled back): ${(e as Error).message}`);
      }
    }

    for (const o of [...settled, ...open]) await cache.del(orderCacheKey(o.id), orderFinKey(o.id));
    for (const ns of [ORDER_LIST_NS, ORDER_COUNTS_NS, WALLET_LIST_NS, INVOICES_LIST_NS, REPORTS_CACHE_NS]) {
      await cache.bumpVersion(ns);
    }
    console.log(
      `\nDone. Caches invalidated. Left alone (nothing to change): ${unchanged.length}.${skipped.length ? ` Skipped (rolled back): ${skipped.join(', ')}` : ''}`,
    );
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
