/* eslint-disable no-console */
/**
 * Re-settle a merchant's ALREADY-SETTLED orders so the per-unit up-sell /
 * cross-sell fee the CURRENT code charges is on their ledger and wallet.
 *
 *   docker compose exec backend npm run orders:resettle-unit-fees:prod -- --user 47            # dry run
 *   docker compose exec backend npm run orders:resettle-unit-fees:prod -- --user 47 --apply    # commit
 *   …  -- --user 47 --order 35611 [--apply]                                                      # one order
 *
 * WHY: the unit fee used to be accrued only on `delivered`. A CALL-CENTER order
 * never reaches delivered (its sale is the confirmation), so it settled at
 * `confirmed` with the up-/cross-sell fee missing and the merchant kept money he
 * owes us. The code now charges at the order's billing point; orders settled
 * BEFORE that fix still carry the old numbers. Not tied to Payment ON/OFF and not
 * tied to order type — any settled order whose fee row is missing is repaired.
 *
 * SCOPE: merchant's orders that are ALREADY settled (Payment ON or OFF: an invoice-style
 * order settles fees only, and its missing unit fee must be charged too)
 * (`finance_settled_at` set), sitting at their billing point (`confirmed` for a
 * call-center machine, `delivered` for everything that ships), with up-/cross-sell
 * lines. Open orders, Payment-ON delivered orders that are not paid yet (nothing
 * settled — they pick the fee up on Set as paid), cancelled/returned and refunded
 * orders are never touched.
 *
 * HOW (per order, ONE transaction, same epoch, stock untouched):
 *   lock row → accrue the missing unit fee (idempotent: uq_fees_event) → nothing
 *   new? leave the order alone → reverseFinance (compensating ledger rows, payout
 *   → rejected) → drop the rejected txn + the 'finance' phase claim → settleFinance.
 * GUARD: the primary net must come out IDENTICAL and total fees may grow by exactly
 * the fee just accrued; anything else rolls THAT order back and reports it.
 *
 * DRY RUN = the very same code, run inside a transaction that is always rolled
 * back, so what it prints is exactly what --apply will do. Every committed order
 * also gets an audit row (`order.resettled`). Idempotent: a repaired order has
 * nothing left to add and is skipped on the next run.
 *
 * NOTE: a held/rejected payout on a re-settled order resets to approved (a fresh
 * settlement), same as orders:recalc-finance. Back the database up before --apply.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Prisma } from '../prisma/catalog/generated';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderApplyService, type ApplyContext } from '../orders/order-apply.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { isBillingPoint, type OrderType } from '../orders/order-status';
import { machineType, phasesOf } from '../orders/drop-phases';
import { ORDER_LIST_NS, ORDER_COUNTS_NS, REPORTS_CACHE_NS, orderCacheKey, orderFinKey } from '../orders/orders.cache';
import { WALLET_LIST_NS } from '../wallet/wallet.cache';
import { INVOICES_LIST_NS } from '../invoices/invoices.cache';

const D = Prisma.Decimal;
const ZERO = new D(0);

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
  callCenterOn: true,
  logisticOn: true,
  financeSettledAt: true,
  marketerPrimaryNet: true,
  marketerLiftNet: true,
  companyLiftNet: true,
  feesTotal: true,
} as const;

/** Control flow only — never an error to report. */
class Leave extends Error {
  constructor(readonly kind: 'unchanged' | 'rolled-back', message: string) {
    super(message);
  }
}
class DryRun extends Error {}

function argOf(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const userArg = argOf('--user');
  if (!userArg || !/^\d+$/.test(userArg)) throw new Error('--user <merchantId> is required');
  const orderArg = argOf('--order');
  if (orderArg !== undefined && !/^\d+$/.test(orderArg)) throw new Error('--order must be a numeric id');
  const userId = BigInt(userArg);
  const apply = process.argv.includes('--apply');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(CatalogPrismaService);
  const svc = app.get(OrderApplyService);
  const cache = app.get(CacheService);
  const activity = app.get(ActivityService);

  try {
    const candidates = await db.order.findMany({
      where: {
        merchantId: userId,
        deletedAt: null,
        financeSettledAt: { not: null },
        status: { in: ['confirmed', 'delivered'] },
        payment: { not: 'refunded' },
        liftTotal: { gt: 0 },
        ...(orderArg ? { id: BigInt(orderArg) } : {}),
      },
      select: SELECT,
      orderBy: { id: 'asc' },
    });
    // Only orders sitting at THEIR billing point (a confirmed full-operation
    // order has not billed yet; a confirmed call-center one has).
    const scope = candidates.filter((o) =>
      isBillingPoint(machineType(o.type as OrderType, phasesOf(o)), o.status),
    );

    console.log(
      `${apply ? 'APPLY' : 'DRY RUN (nothing is written)'} — merchant ${userId}: ` +
        `${scope.length} settled order(s) with up/cross-sell lines to examine ` +
        `(${candidates.length - scope.length} not at their billing point, ignored)`,
    );

    const fixed: bigint[] = [];
    const unchanged: bigint[] = [];
    const failed: Array<[bigint, string]> = [];
    let commissionDelta = ZERO;

    for (const o of scope) {
      try {
        await db.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
            const cur = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
            // Re-check under the lock: a concurrent Reset / Set-as-paid may have moved it.
            if (
              cur.financeSettledAt === null ||
              cur.epoch !== o.epoch ||
              cur.payment === 'refunded' ||
              !isBillingPoint(machineType(cur.type as OrderType, phasesOf(cur)), cur.status)
            ) {
              throw new Leave('unchanged', 'changed while the command was running');
            }

            const liftFeeWhere = {
              orderId: o.id,
              epoch: cur.epoch,
              feeKey: { in: ['order.upsell', 'order.crosssell'] },
            };
            const feeBefore =
              (await tx.orderFee.aggregate({ where: liftFeeWhere, _sum: { amount: true } }))._sum.amount ?? ZERO;
            const items = await tx.orderItem.findMany({ where: { orderId: o.id }, select: { kind: true, qty: true } });
            const qty = (k: string): number => items.filter((i) => i.kind === k).reduce((s, i) => s + i.qty, 0);
            const ctx = { ...cur } as unknown as ApplyContext;
            await svc.accrueUnitFee(tx, ctx, 'order.upsell', qty('up_sell'));
            await svc.accrueUnitFee(tx, ctx, 'order.crosssell', qty('cross_sell'));
            const feeAfter =
              (await tx.orderFee.aggregate({ where: liftFeeWhere, _sum: { amount: true } }))._sum.amount ?? ZERO;
            const feeAdded = feeAfter.sub(feeBefore);
            if (feeAdded.isZero()) throw new Leave('unchanged', 'unit fee already correct');

            const payoutBefore = await tx.walletTxn.findFirst({
              where: { orderId: o.id, epoch: cur.epoch, kind: 'order', status: 'approved' },
              select: { grossSrc: true },
            });

            await svc.reverseFinance(tx, ctx);
            await tx.walletTxn.deleteMany({
              where: { orderId: o.id, epoch: cur.epoch, kind: 'order', status: 'rejected' },
            });
            await tx.orderPhaseApplied.deleteMany({
              where: { orderId: o.id, epoch: cur.epoch, phase: 'finance' },
            });
            const fresh = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
            await svc.settleFinance(tx, fresh as unknown as ApplyContext, null);
            const after = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
            const payoutAfter = await tx.walletTxn.findFirst({
              where: { orderId: o.id, epoch: cur.epoch, kind: 'order', status: 'approved' },
              select: { grossSrc: true },
            });

            // Only the new fee may move. Anything else means a rate or a rule drifted
            // since the order settled — refuse rather than quietly restate the order.
            const primaryOk = (after.marketerPrimaryNet ?? ZERO).equals(cur.marketerPrimaryNet ?? ZERO);
            const feesOk = (after.feesTotal ?? ZERO).equals((cur.feesTotal ?? ZERO).add(feeAdded));
            if (!primaryOk || !feesOk) {
              throw new Leave(
                'rolled-back',
                `primary net ${cur.marketerPrimaryNet} → ${after.marketerPrimaryNet}, fees ${cur.feesTotal} + ${feeAdded} → ${after.feesTotal} ` +
                  `(more than the new unit fee moved)`,
              );
            }

            const before = payoutBefore?.grossSrc ?? ZERO;
            const now = payoutAfter?.grossSrc ?? ZERO;
            commissionDelta = commissionDelta.add(now.sub(before));
            console.log(
              `  #${o.id} ${cur.type}/${cur.status} ${cur.currencyCode}: ` +
                `${qty('up_sell')} up + ${qty('cross_sell')} cross → unit fee +${feeAdded.toFixed(2)}; ` +
                `payout ${before.toFixed(2)} → ${now.toFixed(2)} (${now.sub(before).toFixed(2)}); total fees ${cur.feesTotal ?? 0} → ${after.feesTotal}`,
            );

            if (!apply) throw new DryRun();
            fixed.push(o.id);
          },
          { timeout: 30_000 },
        );
        if (apply) {
          // Money moved: audit row written direct and awaited, after the commit.
          await activity.recordCritical({
            action: 'order.resettled',
            entityType: 'order',
            entityId: o.id,
            entityLabel: String(o.id),
            summary: `Order ${o.id} re-settled by CLI — missing up-sell/cross-sell unit fee charged`,
            actorId: null,
            actorLabel: 'CLI orders:resettle-unit-fees',
          });
        }
      } catch (e) {
        if (e instanceof DryRun) {
          fixed.push(o.id);
        } else if (e instanceof Leave && e.kind === 'unchanged') {
          unchanged.push(o.id);
        } else {
          failed.push([o.id, (e as Error).message]);
          console.error(`  SKIPPED #${o.id} (rolled back): ${(e as Error).message}`);
        }
      }
    }

    console.log(
      `\n${apply ? 'Re-settled' : 'WOULD re-settle'}: ${fixed.length} order(s). ` +
        `Already correct: ${unchanged.length}. Refused/failed (untouched): ${failed.length}.` +
        `\nPayout change on the re-settled orders (mixed currencies summed raw): ${commissionDelta.toFixed(2)}`,
    );
    if (failed.length) console.log(`Untouched: ${failed.map(([id]) => id).join(', ')}`);

    if (apply && fixed.length) {
      for (const id of fixed) await cache.del(orderCacheKey(id), orderFinKey(id));
      for (const ns of [ORDER_LIST_NS, ORDER_COUNTS_NS, WALLET_LIST_NS, INVOICES_LIST_NS, REPORTS_CACHE_NS]) {
        await cache.bumpVersion(ns);
      }
      console.log('Caches invalidated. Run `npm run wallet:recalc -- --user ' + userId + '` to audit the wallet.');
    } else if (!apply) {
      console.log('\nNothing written. Re-run with --apply to commit.');
    }
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
