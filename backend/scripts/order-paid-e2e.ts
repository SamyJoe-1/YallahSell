/**
 * 080 COD "Set as paid" — END-TO-END CHECK through the real Nest services against
 * the real local database, inside ONE transaction that is ROLLED BACK at the
 * end: no merchant's money moves, nothing is left behind.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/order-paid-e2e.ts
 *
 * For a drop-shipping order and a logistic (fee-profile) order it walks:
 *
 *   deliver (Payment ON)  → NOTHING moves: no ledger, no wallet txn, no rollup
 *                           change, no journal row, finance_settled_at NULL
 *   bulkMarkPaid          → settles: ledger rows, ONE wallet txn, rollup + journal
 *                           move by exactly the order's net, paid = 1
 *   bulkMarkPaid again    → skipped "Already paid", NOTHING moves (idempotent)
 *   bulkReset             → wallet back to the starting balance EXACTLY, ledger
 *                           nets to zero, paid = 0, epoch + 1, status = start
 *   re-deliver            → unpaid again, nothing moves
 *   Reset while UNPAID    → nothing to reverse, still resets cleanly, paid = 0
 *   Payment OFF delivered → settles on delivery exactly as before (fees)
 *   RETURNED (Payment ON) → settles on return exactly as before (RTO fee)
 *   bulk selection mix    → not delivered / Payment off / unknown id are reported
 *                           skipped / failed, never settled
 *
 * The bulk services open their own transactions; here `db.$transaction` and
 * `db.order` are pointed at the outer rolled-back transaction so they run
 * through the REAL code, and activity writes are stubbed so nothing outlives
 * the rollback.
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
import { CacheService } from '../src/cache/cache.service';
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
  const cacheSvc = app.get(CacheService);
  // The cache signals a settle must fire. They live in Redis, which a rolled-back
  // DB transaction does not undo, so they can be asserted for real.
  const SIGNALS = ['wallet-list', 'inv', 'ordcounts', 'ordlist', 'reports'] as const;
  const signals = async (): Promise<number[]> =>
    (await cacheSvc.mgetStrings(SIGNALS.map((n) => `ver:${n}`))).map((v) => Number(v ?? 0));
  const actor = 1n;

  // Templates: a real order of each shape, borrowed and re-stated inside the tx.
  const pick = async (type: 'drop_shipping' | 'logistic') =>
    db.order.findFirst({
      where: {
        type,
        financeManaged: true,
        deletedAt: null,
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
  const realOrder = Object.getOwnPropertyDescriptor(db, 'order');

  try {
    await realTx(
      async (tx: Tx) => {
        // Route the bulk services' own transactions + reads into this one.
        (db as unknown as { $transaction: unknown }).$transaction = async (
          fn: (t: Tx) => Promise<unknown>,
        ) => fn(tx);
        Object.defineProperty(db, 'order', {
          value: tx.order,
          configurable: true,
        });
        (mutations as unknown as { activity: unknown }).activity = {
          record: () => undefined,
          // Set as paid writes its audit row DIRECT after the commit; stubbed so
          // nothing escapes the rolled-back transaction.
          recordCritical: async () => undefined,
        };
        // NOT stubbed any more: the real invalidate runs, so the cache signals are real.
        // (The rollup `touch` it also calls is fire-and-forget and tolerates the open tx.)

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
          const journalCount = (): Promise<number> =>
            tx.walletJournal.count({ where: { userId: merchant } });
          const ledgerCount = (epoch: number): Promise<number> =>
            tx.orderLedger.count({ where: { orderId: o.id, epoch } });
          const txnCount = (): Promise<number> =>
            tx.walletTxn.count({ where: { orderId: o.id, userId: merchant } });
          const ctxOf = async (): Promise<ApplyContext> => {
            const r = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
            return { ...r } as unknown as ApplyContext;
          };
          const restate = async (
            data: Prisma.OrderUncheckedUpdateInput,
          ): Promise<void> => {
            await tx.order.update({ where: { id: o.id }, data });
          };

          // Fresh, unused epoch; no earlier phase claims, ledger or txn rows.
          await restate({
            epoch: epoch0,
            status: 'dip',
            payment: 'unpaid',
            financeManaged: true,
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

          // ── 1. deliver with Payment ON: nothing moves ─────────────────────
          const b0 = await bal();
          const j0 = await journalCount();
          const t0 = await txnCount();
          await restate({ status: 'delivered', deliveredAt: new Date() });
          await apply.onStatusEntered(tx, await ctxOf(), actor);
          check('delivered/unpaid: no ledger rows', (await ledgerCount(epoch0)) === 0);
          check('delivered/unpaid: no wallet txn', (await txnCount()) === t0);
          check('delivered/unpaid: balance untouched', (await bal()).equals(b0));
          check('delivered/unpaid: no journal row', (await journalCount()) === j0);
          const afterDeliver = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          check(
            'delivered/unpaid: not settled, paid = false',
            afterDeliver.financeSettledAt === null && afterDeliver.payment === 'unpaid',
          );

          // ── 2. bulk mix: only the real candidate settles ──────────────────
          const sigBefore = await signals();
          const res = await mutations.bulkMarkPaid([o.id, 999999999999n], actor);
          const sigAfter = await signals();
          SIGNALS.forEach((n, i) =>
            check(`set as paid fires the "${n}" cache signal`, sigAfter[i] > sigBefore[i], `${sigBefore[i]} -> ${sigAfter[i]}`),
          );
          check(
            'bulkMarkPaid: 1 moved, 1 failed (unknown id)',
            res.moved === 1 && res.failed === 1 && res.skipped === 0,
            JSON.stringify(res.outcomes),
          );
          const after = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          check('paid: flag set', after.payment === 'paid');
          check('paid: finance_settled_at stamped', after.financeSettledAt !== null);
          check('paid: ledger rows written', (await ledgerCount(epoch0)) > 0);
          check('paid: exactly one wallet txn', (await txnCount()) === t0 + 1, `${await txnCount()} vs ${t0}`);
          const b1 = await bal();
          const netRows = await tx.orderLedger.aggregate({
            where: { orderId: o.id, epoch: epoch0, userId: merchant },
            _sum: { baseAmount: true },
          });
          check(
            `paid: balance moved by the merchant's ledger net (${netRows._sum.baseAmount?.toFixed(2)})`,
            b1.sub(b0).equals(netRows._sum.baseAmount ?? D(0)),
            `${b1.sub(b0).toFixed(2)}`,
          );
          check('paid: one journal row', (await journalCount()) === j0 + 1);

          // ── 3. idempotent ────────────────────────────────────────────────
          const again = await mutations.bulkMarkPaid([o.id], actor);
          check(
            'second bulkMarkPaid: skipped Already paid, nothing moves',
            again.skipped === 1 &&
              again.moved === 0 &&
              (await bal()).equals(b1) &&
              (await txnCount()) === t0 + 1,
            JSON.stringify(again.outcomes),
          );

          // ── 4. bulk reset: wallet back EXACTLY ───────────────────────────
          const rs = await mutations.bulkReset([o.id], actor);
          check('bulkReset: moved', rs.moved === 1, JSON.stringify(rs.outcomes));
          const reset = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          check('reset: paid = false', reset.payment === 'unpaid');
          check('reset: epoch + 1', reset.epoch === epoch0 + 1);
          check('reset: back to the starting status', reset.status === start, reset.status);
          check('reset: not settled', reset.financeSettledAt === null);
          check('reset: balance back to the start EXACTLY', (await bal()).equals(b0), `${(await bal()).toFixed(2)} vs ${b0.toFixed(2)}`);
          const net = await tx.orderLedger.aggregate({
            where: { orderId: o.id },
            _sum: { amount: true },
          });
          check('reset: ledger nets to zero', (net._sum.amount ?? D(0)).isZero());

          // ── 5. re-deliver (new epoch): unpaid again, nothing moves ───────
          const b2 = await bal();
          await restate({ status: 'delivered', deliveredAt: new Date() });
          await apply.onStatusEntered(tx, await ctxOf(), actor);
          check(
            're-deliver: nothing moves, unpaid',
            (await bal()).equals(b2) &&
              (await ledgerCount(epoch0 + 1)) === 0 &&
              (await tx.order.findUniqueOrThrow({ where: { id: o.id } })).payment === 'unpaid',
          );

          // ── 6. reset while UNPAID: clean, nothing to reverse ─────────────
          const j3 = await journalCount();
          const rs2 = await mutations.bulkReset([o.id], actor);
          const reset2 = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          check(
            'reset while unpaid: ok, wallet untouched, paid = false',
            rs2.moved === 1 &&
              (await bal()).equals(b2) &&
              (await journalCount()) === j3 &&
              reset2.payment === 'unpaid' &&
              reset2.status === start,
            JSON.stringify(rs2.outcomes),
          );

          // ── 7. Payment OFF: settles on delivery exactly as before ────────
          const ep3 = reset2.epoch;
          await restate({ status: 'delivered', financeManaged: false, deliveredAt: new Date() });
          await apply.onStatusEntered(tx, await ctxOf(), actor);
          const off = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          check(
            'Payment OFF: settled immediately on delivery (not gated)',
            off.financeSettledAt !== null,
          );
          const skipOff = await mutations.bulkMarkPaid([o.id], actor);
          check(
            'Payment OFF: bulkMarkPaid skips it',
            skipOff.skipped === 1 && skipOff.moved === 0,
            JSON.stringify(skipOff.outcomes),
          );
          await mutations.bulkReset([o.id], actor);

          // ── 8. RETURNED with Payment ON: unchanged ───────────────────────
          const r3 = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          await restate({
            status: 'returned',
            financeManaged: true,
            payment: 'unpaid',
            returnedAt: new Date(),
          });
          const retCtx = await ctxOf();
          await apply.onStatusEntered(tx, retCtx, actor);
          const ret = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          check(
            'returned (Payment ON): settles as before — NOT gated',
            ret.financeSettledAt !== null && ret.epoch === r3.epoch,
          );
          const skipRet = await mutations.bulkMarkPaid([o.id], actor);
          check(
            'returned: bulkMarkPaid skips it (only delivered qualifies)',
            skipRet.skipped === 1 && skipRet.moved === 0,
            JSON.stringify(skipRet.outcomes),
          );
          void ep3;
        }

        throw ROLLBACK;
      },
      { timeout: 120_000, maxWait: 30_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  } finally {
    (db as unknown as { $transaction: unknown }).$transaction = realTx;
    if (realOrder) Object.defineProperty(db, 'order', realOrder);
  }

  console.log(
    failures === 0
      ? '\nALL CHECKS PASSED (rolled back — database unchanged)'
      : `\n${failures} CHECK(S) FAILED (rolled back)`,
  );
  await app.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
