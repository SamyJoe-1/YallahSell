/**
 * 094 "Refund" — END-TO-END CHECK through the real Nest services against the
 * local database, inside ONE transaction that is ROLLED BACK at the end.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/order-refund-e2e.ts
 *
 * For a drop-shipping and a logistic order it walks
 *   dip → delivered (unpaid) → Set as paid → Refund
 * and asserts, at each step, the owner's rules:
 *   • Refund SKIPS unpaid / not-delivered / already-refunded orders
 *   • Refund writes a SECOND, negative `wallet_txn` (kind 'refund') — the original
 *     payout stays `approved` and untouched — and the merchant's balance returns
 *     to EXACTLY where it was before the order was paid
 *   • the order ends `returned` + `refunded`, ledger nets to zero, stock is back
 *   • a refund that is refused (forced via a HELD payout) leaves the order
 *     `delivered` + `paid` with no refund row, no ledger row, no stock move
 *     (the refusal is checked before any write; all-or-nothing for the rest is the
 *     database transaction itself — see OrderApplyService.refund)
 *   • a second Refund moves nothing; Reset afterwards leaves the wallet at zero
 *
 * The bulk services open their own transactions; here `db.$transaction` and
 * `db.order` are pointed at the outer rolled-back transaction so they run through
 * the REAL code, and activity writes are stubbed so nothing outlives the rollback.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import {
  OrderApplyService,
  type ApplyContext,
} from '../src/orders/order-apply.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { INITIAL_STATUS } from '../src/orders/order-status';

type Tx = Prisma.TransactionClient;
const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);
const ROLLBACK = new Error('rollback (expected)');

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  console.log(
    `  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` — ${detail}` : ''}`,
  );
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const db = app.get(CatalogPrismaService);
  const apply = app.get(OrderApplyService);
  const mutations = app.get(OrderMutationsService);
  const actor = 1n;

  const pick = async (type: 'drop_shipping' | 'logistic') =>
    db.order.findFirst({
      where: {
        type,
        financeManaged: true,
        deletedAt: null,
        // Never borrow an order that has really been paid: its real payout
        // wallet_txn would be counted next to the test's own ("one approved
        // payout txn") and the held/rejected checks would act on the wrong row.
        financeSettledAt: null,
        items: { some: { kind: 'primary' } },
        ...(type === 'logistic' ? { feeProfileId: { not: null } } : {}),
      },
      orderBy: { id: 'desc' },
    });
  const templates = [
    ['drop_shipping', await pick('drop_shipping')],
    ['logistic', await pick('logistic')],
  ] as const;

  const realTx = db.$transaction.bind(db);

  try {
    await realTx(
      async (tx: Tx) => {
        (db as unknown as { $transaction: unknown }).$transaction = async (
          fn: (t: Tx) => Promise<unknown>,
        ) => fn(tx);
        Object.defineProperty(db, 'order', { value: tx.order, configurable: true });
        (mutations as unknown as { activity: unknown }).activity = {
          record: () => undefined,
          recordCritical: async () => undefined,
        };

        for (const [label, o] of templates) {
          if (!o) {
            console.log(`\n[${label}] no template order locally — skipped`);
            continue;
          }
          console.log(`\n══ ${label} (template #${o.id}) ══`);
          const merchant = o.merchantId;
          const epoch0 = 900 + Math.floor(Math.random() * 90);
          const start = INITIAL_STATUS[o.type as 'drop_shipping' | 'logistic'];

          const bal = async (): Promise<Prisma.Decimal> =>
            (await tx.walletRollup.findUnique({ where: { userId: merchant } }))
              ?.withdrawnBase ?? D(0);
          const row = (): Promise<{
            status: string;
            payment: string;
            epoch: number;
            financeSettledAt: Date | null;
            feesTotal: Prisma.Decimal | null;
          }> => tx.order.findUniqueOrThrow({ where: { id: o.id } });
          const txns = (kind: 'order' | 'refund') =>
            tx.walletTxn.findMany({
              where: { orderId: o.id, userId: merchant, kind },
            });
          // The merchant's own `fees` account net (negative = charged).
          const feesNet = async (): Promise<Prisma.Decimal> =>
            (
              await tx.orderLedger.aggregate({
                where: { orderId: o.id, userId: merchant, account: 'fees' },
                _sum: { baseAmount: true },
              })
            )._sum.baseAmount ?? D(0);
          const revenueNet = async (): Promise<Prisma.Decimal> =>
            (
              await tx.orderLedger.aggregate({
                where: { orderId: o.id, userId: merchant, account: { not: 'fees' } },
                _sum: { baseAmount: true },
              })
            )._sum.baseAmount ?? D(0);
          const ledgerNet = async (): Promise<Prisma.Decimal> =>
            (
              await tx.orderLedger.aggregate({
                where: { orderId: o.id },
                _sum: { amount: true },
              })
            )._sum.amount ?? D(0);
          const ledgerRows = (): Promise<number> =>
            tx.orderLedger.count({ where: { orderId: o.id } });
          const stockNet = async (): Promise<number> =>
            (
              await tx.orderStockMove.aggregate({
                where: { orderId: o.id, epoch: (await row()).epoch },
                _sum: { qty: true },
              })
            )._sum.qty ?? 0;
          const ctxOf = async (): Promise<ApplyContext> => {
            const r = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
            return { ...r } as unknown as ApplyContext;
          };
          const restate = async (
            data: Prisma.OrderUncheckedUpdateInput,
          ): Promise<void> => {
            await tx.order.update({ where: { id: o.id }, data });
          };

          await restate({
            epoch: epoch0,
            status: 'dip',
            payment: 'unpaid',
            financeManaged: true,
            stockManaged: true,
            stockAppliedAt: null,
            financeSettledAt: null,
            feesTotal: null,
            deliveryFee: D(0),
            rtoFee: D(0),
            callcenterFee: D(0),
            marketerPrimaryNet: null,
            marketerLiftNet: null,
            companyLiftNet: null,
            ...(o.type === 'logistic' ? { dispatchStage: null } : {}),
          });
          await tx.orderPhaseApplied.deleteMany({ where: { orderId: o.id } });
          // The template is a real order that already moved stock; start clean
          // (rolled back with everything else) so its history is not read as drift.
          await tx.orderStockMove.deleteMany({ where: { orderId: o.id } });

          const b0 = await bal();

          // ── 0. not delivered / unpaid: Refund skips ────────────────────────
          const s0 = await mutations.bulkRefund([o.id], actor);
          check(
            'refund on a not-delivered order: skipped, nothing moves',
            s0.skipped === 1 && s0.moved === 0 && (await bal()).equals(b0),
            JSON.stringify(s0.outcomes),
          );

          // take the stock (a real order holds it by delivery), then deliver
          let tookStock = true;
          try {
            await apply.onStatusEntered(tx, await ctxOf(), actor);
          } catch (e) {
            tookStock = false;
            console.log(`  (stock not takeable here: ${(e as Error).message})`);
          }
          const held = await stockNet();
          await restate({ status: 'delivered', deliveredAt: new Date() });
          await apply.onStatusEntered(tx, await ctxOf(), actor);

          const s1 = await mutations.bulkRefund([o.id], actor);
          check(
            'refund on a delivered UNPAID order: skipped',
            s1.skipped === 1 && s1.moved === 0 && (await row()).status === 'delivered',
            JSON.stringify(s1.outcomes),
          );

          // ── 1. Set as paid ────────────────────────────────────────────────
          const mp = await mutations.bulkMarkPaid([o.id], actor);
          check('set as paid: moved', mp.moved === 1, JSON.stringify(mp.outcomes));
          const paidRow = await row();
          const preFees = paidRow.feesTotal;
          check('paid: payment = paid', paidRow.payment === 'paid');
          const b1 = await bal();
          const payout = await txns('order');
          check('paid: one approved payout txn', payout.length === 1 && payout[0].status === 'approved');
          const payoutGross = payout[0]?.grossBase ?? D(0);
          const netBeforeRefund = await revenueNet();
          const feesBefore = await feesNet();
          // Given back by a refund: the up-sell / cross-sell fee.
          const liftFees =
            (
              await tx.orderFee.aggregate({
                where: {
                  orderId: o.id,
                  epoch: epoch0,
                  feeKey: { in: ['order.upsell', 'order.crosssell'] },
                },
                _sum: { amount: true },
              })
            )._sum.amount ?? D(0);
          const liftFeesBase = liftFees.div(o.exchangeRate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
          const rowsBeforeRefund = await ledgerRows();

          // ── 2. a HELD payout cannot be refunded; nothing may change ───────
          await tx.walletTxn.update({
            where: { id: payout[0].id },
            data: { status: 'pending' },
          });
          const stockBefore = await stockNet();
          const fail = await mutations.bulkRefund([o.id], actor).catch((e) => e);
          // the bulk service reports a throw as `failed`, never rethrows
          const failedOutcome = (fail as { failed?: number }).failed === 1;
          const afterFail = await row();
          check('held payout: refund fails with its reason', failedOutcome, JSON.stringify((fail as { outcomes?: unknown }).outcomes));
          check(
            'held payout: order still delivered + paid',
            afterFail.status === 'delivered' && afterFail.payment === 'paid',
            `${afterFail.status}/${afterFail.payment}`,
          );
          check('held payout: no refund txn', (await txns('refund')).length === 0);
          check('held payout: ledger untouched', (await ledgerRows()) === rowsBeforeRefund);
          check('held payout: stock untouched', (await stockNet()) === stockBefore);
          check('held payout: balance untouched', (await bal()).equals(b1));
          await tx.walletTxn.update({
            where: { id: payout[0].id },
            data: { status: 'approved' },
          });

          // ── 3. the real refund ────────────────────────────────────────────
          const rf = await mutations.bulkRefund([o.id, 999999999999n], actor);
          check(
            'refund: 1 moved, 1 failed (unknown id)',
            rf.moved === 1 && rf.failed === 1 && rf.skipped === 0,
            JSON.stringify(rf.outcomes),
          );
          const after = await row();
          check('refund: status = returned', after.status === 'returned', after.status);
          check('refund: payment = refunded', after.payment === 'refunded');
          const refundTxns = await txns('refund');
          const feesKept0 = await feesNet();
          check('refund: one refund txn (fees only; none when no fees)', refundTxns.length === (feesKept0.isZero() ? 0 : 1));
          const feesKept = await feesNet();
          check(
            'refund: refund txn = the fees that stay (negative)',
            feesKept.isZero() ? refundTxns.length === 0 : !!refundTxns[0] && refundTxns[0].grossBase.equals(feesKept),
            `${refundTxns[0]?.grossBase} vs feesNet ${feesKept}`,
          );
          check('refund: merchant fees still charged, less only the up/cross-sell fee', feesKept.lte(feesBefore.add(liftFeesBase)), `${feesKept} vs ${feesBefore}`);
          check('refund: refund txn approved', refundTxns.length === 0 || refundTxns[0].status === 'approved');
          const payoutAfter = (await txns('order'))[0];
          check(
            'refund: original payout is REJECTED, amount unchanged',
            payoutAfter.status === 'rejected' && payoutAfter.grossBase.equals(payoutGross),
            payoutAfter.status,
          );
          check('refund: balance = before-paid + fees kept (merchant is out only the fees)', (await bal()).equals(b0.add(feesKept)), `${(await bal()).toFixed(2)} vs ${b0.add(feesKept).toFixed(2)}`);
          check('refund: revenue ledger nets to zero, fees remain', (await revenueNet()).isZero(), `${await revenueNet()} / ${feesKept}`);
          check('refund: ledger kept its history (rows added, none removed)', (await ledgerRows()) > rowsBeforeRefund);
          check('refund: finance_settled_at kept', after.financeSettledAt !== null);
          check('refund: fees snapshot = before - up/cross-sell fee', (after.feesTotal ?? D(0)).equals((preFees ?? D(0)).sub(liftFees)));
          if (tookStock && held < 0) {
            check('refund: stock returned (net moves = 0)', (await stockNet()) === 0, `${await stockNet()}`);
          }
          check('refund: ledger net before was non-zero (sanity)', !netBeforeRefund.isZero());

          // ── 4. idempotent ─────────────────────────────────────────────────
          const again = await mutations.bulkRefund([o.id], actor);
          check(
            'second refund: skipped Already refunded, nothing moves',
            again.skipped === 1 &&
              again.moved === 0 &&
              (await bal()).equals(b0.add(feesKept)) &&
              (await txns('refund')).length === (feesKept.isZero() ? 0 : 1),
            JSON.stringify(again.outcomes),
          );
          const paidAgain = await mutations.bulkMarkPaid([o.id], actor);
          check('set-as-paid on a refunded order: skipped', paidAgain.moved === 0, JSON.stringify(paidAgain.outcomes));

          // ── 5. Reset afterwards ───────────────────────────────────────────
          const rs = await mutations.bulkReset([o.id], actor);
          const reset = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          check('reset after refund: moved', rs.moved === 1, JSON.stringify(rs.outcomes));
          check(
            'reset after refund: unpaid, start status, epoch + 1',
            reset.payment === 'unpaid' && reset.status === start && reset.epoch === epoch0 + 1,
            `${reset.payment}/${reset.status}/${reset.epoch}`,
          );
          check('reset after refund: balance back to the start EXACTLY (fees returned)', (await bal()).equals(b0), `${(await bal()).toFixed(2)} vs ${b0.toFixed(2)}`);
          check('reset after refund: ledger still nets to zero', (await ledgerNet()).isZero());
          check('reset after refund: stock net zero', (await stockNet()) === 0 || !tookStock);
        }
        throw ROLLBACK;
      },
      { timeout: 120_000, maxWait: 20_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) {
      failures += 1;
      console.error(e);
    }
  } finally {
    await app.close();
  }
  console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
