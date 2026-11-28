/* eslint-disable no-console */
/**
 * Re-price the ALREADY-ACCRUED fees of a merchant's open orders to the CURRENT
 * rates of each order's fee profile.
 *
 *   docker compose exec backend npm run orders:reprice-fees:prod -- --user 47            # dry run, writes nothing
 *   docker compose exec backend npm run orders:reprice-fees:prod -- --user 47 --apply    # commit
 *   …  -- --user 47 --order 35611 [--apply]                                               # one order
 *
 * WHY: `order_fees` rows are written when the event happens (call, WhatsApp,
 * confirmed …) at the rate in force THEN. Editing the profile afterwards never
 * reached them, so existing orders kept the old amounts.
 *
 * SCOPE: orders of --user on a fee profile, not fee-free, in an OPEN status
 * (pending, processing, no_answer, delayed, confirmed, wfd, dip). delivered /
 * returned / cancelled / duplicated are NEVER touched. Drop-shipping orders
 * (no fee profile on the order) are not in scope.
 *
 * HOW (per order, ONE transaction, row lock, same epoch, stock untouched):
 *   the order's current-epoch fee rows are DELETED and RE-INSERTED from the
 *   CURRENT profile, for the events the order has really reached only:
 *   contact.call/whatsapp/email × contacts of that channel this epoch;
 *   order.confirmed once at confirmed/wfd/dip; up-/cross-sell × units, only
 *   at a call-center order's billing point (confirmed). A fee the profile no
 *   longer prices simply is not re-inserted. Delivered/fulfilled/etc. are
 *   never inserted — those events have not happened on an open order.
 *   Order already finance-settled (a call-center order at `confirmed`) →
 *   reverseFinance → drop the rejected txn + 'finance' claim → settleFinance
 *   (GUARD: the primary net must come out identical; only fees may move).
 *   Not settled yet → only the stored payout projection is refreshed.
 *
 * DRY RUN = the very same code inside a transaction that is always rolled back.
 * Idempotent: a repriced order matches the profile and is skipped next run.
 * NOTE: a held/rejected payout on a re-settled order resets to approved, same
 * as the other re-settle commands. Back the database up before --apply.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Prisma } from '../prisma/catalog/generated';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderApplyService, type ApplyContext } from '../orders/order-apply.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { findFeeOption } from '../finance/fee-options';
import { machineType, phasesOf } from '../orders/drop-phases';
import type { OrderType } from '../orders/order-status';
import { ORDER_LIST_NS, ORDER_COUNTS_NS, REPORTS_CACHE_NS, orderCacheKey, orderFinKey } from '../orders/orders.cache';
import { WALLET_LIST_NS } from '../wallet/wallet.cache';
import { INVOICES_LIST_NS } from '../invoices/invoices.cache';

const D = Prisma.Decimal;
const ZERO = new D(0);
const OPEN = ['pending', 'processing', 'no_answer', 'delayed', 'confirmed', 'wfd', 'dip'] as const;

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

const CONTACT_CHANNEL: Record<string, string> = {
  'contact.call': 'phone',
  'contact.whatsapp': 'whatsapp',
  'contact.email': 'email',
};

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
    const scope = await db.order.findMany({
      where: {
        merchantId: userId,
        deletedAt: null,
        feeFree: false,
        feeProfileId: { not: null },
        status: { in: [...OPEN] },
        ...(orderArg ? { id: BigInt(orderArg) } : {}),
      },
      select: SELECT,
      orderBy: { id: 'asc' },
    });

    console.log(
      `${apply ? 'APPLY' : 'DRY RUN (nothing is written)'} — merchant ${userId}: ` +
        `${scope.length} open order(s) on a fee profile to examine`,
    );

    const fixed: bigint[] = [];
    const unchanged: bigint[] = [];
    const failed: Array<[bigint, string]> = [];

    for (const o of scope) {
      try {
        await db.$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
            const cur = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
            // Re-check under the lock: a concurrent status move / Reset / profile change.
            if (
              cur.epoch !== o.epoch ||
              cur.feeProfileId !== o.feeProfileId ||
              cur.feeFree ||
              !(OPEN as readonly string[]).includes(cur.status)
            ) {
              throw new Leave('unchanged', 'changed while the command was running');
            }

            const profile = await tx.profileFee.findUnique({
              where: { id: cur.feeProfileId as number },
              select: { details: true },
            });
            const details = (profile?.details ?? null) as Record<string, Record<string, string>> | null;

            const fees = await tx.orderFee.findMany({ where: { orderId: o.id, epoch: cur.epoch } });
            const items = await tx.orderItem.findMany({ where: { orderId: o.id }, select: { kind: true, qty: true } });
            const qty = (k: string): number => items.filter((i) => i.kind === k).reduce((s, i) => s + i.qty, 0);

            // The fee set this order SHOULD carry now: only events it has really
            // reached, priced at the profile's CURRENT rates.
            const reachedConfirmed = ['confirmed', 'wfd', 'dip'].includes(cur.status);
            const atBillingPoint =
              cur.status === 'confirmed' && machineType(cur.type as OrderType, phasesOf(cur)) === 'call_center';
            const want = new Map<string, Prisma.Decimal>();
            const rateOf = (key: string): Prisma.Decimal | null => {
              const opt = findFeeOption(key);
              const raw = opt ? details?.[opt.group]?.[key] : undefined;
              return raw === undefined ? null : new D(raw);
            };
            const put = (key: string, mult: number): void => {
              const r = rateOf(key);
              if (r && mult > 0) want.set(key, r.mul(mult));
            };
            if (reachedConfirmed) put('order.confirmed', 1);
            if (atBillingPoint) {
              put('order.upsell', qty('up_sell'));
              put('order.crosssell', qty('cross_sell'));
            }
            for (const [key, channel] of Object.entries(CONTACT_CHANNEL)) {
              const n = await tx.orderContact.count({
                where: { orderId: o.id, epoch: cur.epoch, channel: channel as never },
              });
              put(key, n);
              // Safety: the profile prices this fee and a row exists, but no contact
              // log backs it (n = 0). We cannot prove the charge was wrong, so the
              // old row is kept as-is instead of being wiped to 0.
              const old = fees.find((f) => f.feeKey === key);
              if (old && n === 0 && rateOf(key) !== null) {
                want.set(key, old.amount);
                console.log(`  #${o.id} NOTE ${key}: profile rate ${rateOf(key)} but 0 contacts logged — row kept at ${old.amount}`);
              } else if (old && rateOf(key) === null) {
                console.log(`  #${o.id} NOTE ${key}: profile no longer prices it — row removed`);
              }
            }

            const have = new Map(fees.map((f) => [f.feeKey, f.amount]));
            const keys = [...new Set([...have.keys(), ...want.keys()])];
            const changes: Array<{ key: string; label: string; from: Prisma.Decimal; to: Prisma.Decimal }> = [];
            for (const key of keys) {
              const from = have.get(key) ?? ZERO;
              const to = want.get(key) ?? ZERO;
              if (!from.equals(to) || have.has(key) !== want.has(key)) {
                changes.push({ key, label: findFeeOption(key)?.label ?? key, from, to });
              }
            }
            if (changes.length === 0) throw new Leave('unchanged', 'fees already match the profile');

            // DELETE the current-epoch rows and re-INSERT them from the profile.
            await tx.orderFee.deleteMany({ where: { orderId: o.id, epoch: cur.epoch } });
            if (want.size > 0) {
              await tx.orderFee.createMany({
                data: [...want].map(([key, amount]) => ({
                  orderId: o.id,
                  epoch: cur.epoch,
                  feeKey: key,
                  amount,
                  label: findFeeOption(key)?.label ?? key,
                })),
              });
            }
            const delta = changes.reduce((s, c) => s.add(c.to.sub(c.from)), ZERO);

            if (cur.financeSettledAt !== null) {
              const ctx = { ...cur } as unknown as ApplyContext;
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
              if (!(after.marketerPrimaryNet ?? ZERO).equals(cur.marketerPrimaryNet ?? ZERO)) {
                throw new Leave(
                  'rolled-back',
                  `primary net ${cur.marketerPrimaryNet} → ${after.marketerPrimaryNet} (more than the fees moved)`,
                );
              }
            } else if (cur.financeManaged) {
              await svc.refreshProjection(tx, { ...cur } as unknown as ApplyContext);
            }

            console.log(
              `  #${o.id} ${cur.type}/${cur.status} ${cur.currencyCode}: ` +
                changes.map((c) => `${c.label} ${c.from.toFixed(2)} → ${c.to.toFixed(2)}`).join(', ') +
                `  (net ${delta.toFixed(2)})${cur.financeSettledAt !== null ? '  [re-settled]' : ''}`,
            );

            if (!apply) throw new DryRun();
            fixed.push(o.id);
          },
          { timeout: 30_000 },
        );
        if (apply) {
          await activity.recordCritical({
            action: 'order.resettled',
            entityType: 'order',
            entityId: o.id,
            entityLabel: String(o.id),
            summary: `Order ${o.id} fees re-priced to the current fee-profile rates by CLI`,
            actorId: null,
            actorLabel: 'CLI orders:reprice-fees',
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
      `\n${apply ? 'Re-priced' : 'WOULD re-price'}: ${fixed.length} order(s). ` +
        `Already correct: ${unchanged.length}. Refused/failed (untouched): ${failed.length}.`,
    );
    if (failed.length) console.log(`Untouched: ${failed.map(([id]) => id).join(', ')}`);
    if (!apply) console.log('Nothing written. Re-run with --apply.');

    if (apply && fixed.length) {
      for (const id of fixed) await cache.del(orderCacheKey(id), orderFinKey(id));
      for (const ns of [ORDER_LIST_NS, ORDER_COUNTS_NS, WALLET_LIST_NS, INVOICES_LIST_NS, REPORTS_CACHE_NS]) {
        await cache.bumpVersion(ns);
      }
      console.log('Caches invalidated. Run `npm run wallet:recalc -- --user ' + userId + '` to audit the wallet.');
    }
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
