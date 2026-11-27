/**
 * 117 — "Deduct product cost", end to end, inside ONE rolled-back transaction.
 *   npx ts-node -r tsconfig-paths/register scripts/deduct-cost-e2e.ts
 * For a Payment-ON logistic order and BOTH switch values it drives
 *   open → delivered → Set as paid → Refund → Reset   and   open → returned → Reset
 * and checks the ledger / columns after every step. Database is left unchanged.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { rollUp, type LineInput } from '../src/orders/order-money';
import { nextStatuses, type OrderStatus, type OrderType } from '../src/orders/order-status';
import { machineType, phasesOf } from '../src/orders/drop-phases';

type Tx = Prisma.TransactionClient;
const D = (v: string | number | Prisma.Decimal): Prisma.Decimal => new Prisma.Decimal(v);
const ROLLBACK = new Error('rollback (expected)');
let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` — ${detail}` : ''}`);
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const mutations = app.get(OrderMutationsService);
  const tpl = await db.order.findFirst({
    where: {
      type: { in: ['logistic', 'full_operation'] },
      financeManaged: true,
      deletedAt: null,
      feeProfileId: { not: null },
      items: { some: { kind: 'primary' } },
    },
    orderBy: { id: 'desc' },
  });
  if (!tpl) throw new Error('no Payment-ON logistic/full-operation order to use as template');
  const reason = await db.reason.findFirst({ select: { id: true } });
  const realTx = db.$transaction.bind(db);
  const patched = ['order', 'walletTxn', 'walletRollup', 'orderLedger', '$queryRaw', '$executeRaw'] as const;
  const saved = patched.map((k) => [k, Object.getOwnPropertyDescriptor(db, k)] as const);

  try {
    await realTx(
      async (tx: Tx) => {
        (db as unknown as { $transaction: unknown }).$transaction = async (fn: (t: Tx) => Promise<unknown>) => fn(tx);
        for (const k of patched) {
          const v = (tx as never)[k];
          Object.defineProperty(db, k, {
            value: typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(tx) : v,
            configurable: true,
          });
        }
        (mutations as unknown as { activity: unknown }).activity = { record: () => undefined, recordCritical: async () => undefined };
        (mutations as unknown as { invalidate: unknown }).invalidate = async () => undefined;

        // Make sure there IS a product cost to (not) deduct; rolled back anyway.
        await tx.orderItem.updateMany({
          where: { orderId: tpl.id, kind: 'primary', unitCost: { lte: 0 } },
          data: { unitCost: D(40) },
        });
        if (tpl.primaryTotal.lte(0)) {
          await tx.order.update({ where: { id: tpl.id }, data: { primaryTotal: D(1000), grandTotal: D(1000), finalTotal: D(1000) } });
          (tpl as { primaryTotal: Prisma.Decimal }).primaryTotal = D(1000);
        }
        const lines = await tx.orderItem.findMany({
          where: { orderId: tpl.id },
          select: { kind: true, qty: true, unitCost: true, unitPrice: true },
        });
        const fullCost = rollUp(lines as LineInput[], tpl.primaryTotal, true);
        console.log(`template #${tpl.id}: primaryTotal ${tpl.primaryTotal}, full primary cost ${fullCost.primaryCostTotal}`);

        for (const deduct of [true, false]) {
          console.log(`\n=== deduct_cost = ${deduct ? 'ON' : 'OFF'} ===`);
          for (const outcome of ['paid-refund', 'returned'] as const) {
            console.log(` -- path: ${outcome}`);
            const epoch = 900 + Math.floor(Math.random() * 90000);
            await tx.orderPhaseApplied.deleteMany({ where: { orderId: tpl.id } });
            await tx.orderStockMove.deleteMany({ where: { orderId: tpl.id } });
            const t = rollUp(lines as LineInput[], tpl.primaryTotal, deduct);
            await tx.order.update({
              where: { id: tpl.id },
              data: {
                epoch, status: 'pending', payment: 'unpaid', financeManaged: true, stockManaged: false,
                deductCost: deduct, primaryCostTotal: t.primaryCostTotal, liftCostTotal: t.liftCostTotal,
                freeGiftCost: t.freeGiftCost, finalTotal: tpl.primaryTotal,
                financeSettledAt: null, feesTotal: null, deliveryFee: D(0), rtoFee: D(0), callcenterFee: D(0),
                marketerPrimaryNet: null, marketerLiftNet: null, companyLiftNet: null, projectedPayoutBase: null,
                dispatchStage: null, stockAppliedAt: null, confirmedAt: null, deliveredAt: null,
                cancelledAt: null, returnedAt: null, closedAt: null, cancelReasonId: null, delayedTo: null,
              },
            });
            check(
              'stored cost columns follow the switch',
              deduct ? t.primaryCostTotal.equals(fullCost.primaryCostTotal) && !t.primaryCostTotal.isZero() : t.primaryCostTotal.isZero(),
            );
            const tomorrow = new Date(Date.now() + 86_400_000);
            const go = (to: string) => mutations.transition(tpl.id, to as never, 1n, reason?.id ?? null, tomorrow);
            const ledger = async (account: string) =>
              D(
                (
                  await tx.orderLedger.aggregate({
                    where: { orderId: tpl.id, epoch, userId: tpl.merchantId, account: account as never },
                    _sum: { amount: true },
                  })
                )._sum.amount ?? 0,
              );

            // Shortest LEGAL path pending → dip for THIS order's machine (a
            // full-operation order must be confirmed by the call centre first;
            // a logistic one goes straight to wfd). Hard-coding the path broke
            // the moment the status machine gained that step.
            const machine = machineType(tpl.type as OrderType, phasesOf(tpl));
            const prev = new Map<string, string>([['pending', '']]);
            for (const q = ['pending']; q.length; ) {
              const cur = q.shift()!;
              for (const nx of nextStatuses(machine, cur as OrderStatus)) {
                if (!prev.has(nx)) { prev.set(nx, cur); q.push(nx); }
              }
            }
            const path: string[] = [];
            for (let s = 'dip'; s && s !== 'pending'; s = prev.get(s) ?? '') path.unshift(s);
            if (path[0] === undefined || !prev.has('dip')) throw new Error(`no legal path pending → dip for ${machine}`);
            for (const st of path) await go(st);
            const open = await tx.order.findUniqueOrThrow({ where: { id: tpl.id } });
            console.log(`      open projectedPayoutBase=${open.projectedPayoutBase} (rate ${open.exchangeRate})`);

            if (outcome === 'returned') {
              await go('returned');
              const prim = await ledger('marketer_primary');
              check('returned: no profit row, whatever the switch', prim.isZero(), `${prim}`);
              await mutations.bulkReset([tpl.id], 1n);
              const r = await tx.order.findUniqueOrThrow({ where: { id: tpl.id } });
              check('reset after return: pending, switch kept', r.status === 'pending' && r.deductCost === deduct);
              continue;
            }
            await go('delivered');
            await mutations.bulkMarkPaid([tpl.id], 1n);
            const settled = await tx.order.findUniqueOrThrow({ where: { id: tpl.id } });
            const prim = await ledger('marketer_primary');
            const fees = (await ledger('fees')).negated();
            const cost = deduct ? fullCost.primaryCostTotal : D(0);
            const expected = tpl.primaryTotal.sub(cost).sub(settled.deliveryFee).sub(settled.callcenterFee ?? D(0)).sub(settled.rtoFee);
            console.log(`      paid: primary ${prim}  fees(profile) ${fees}  legs ${settled.deliveryFee}+${settled.callcenterFee}`);
            check(`paid: marketer_primary = COD − ${deduct ? 'product cost' : '0 (not deducted)'} − legs`, prim.equals(expected), `got ${prim}, want ${expected}`);
            check('paid: stored primary_cost_total on the order matches', settled.primaryCostTotal.equals(deduct ? fullCost.primaryCostTotal : D(0)));
            const refund = await mutations.bulkRefund([tpl.id], 1n).catch((e: Error) => ({ err: e.message }));
            console.log('      refund →', JSON.stringify(refund).slice(0, 200));
            await mutations.bulkReset([tpl.id], 1n);
            const after = await tx.order.findUniqueOrThrow({ where: { id: tpl.id } });
            check(
              'reset: pending / unpaid, switch and cost columns unchanged',
              after.status === 'pending' && after.payment === 'unpaid' && after.deductCost === deduct &&
                (deduct ? !after.primaryCostTotal.isZero() : after.primaryCostTotal.isZero()),
            );
          }
        }
        throw ROLLBACK;
      },
      { timeout: 300_000, maxWait: 30_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  } finally {
    (db as unknown as { $transaction: unknown }).$transaction = realTx;
    for (const [k, d] of saved) if (d) Object.defineProperty(db, k, d);
  }

  console.log(failures === 0 ? '\nALL CHECKS PASSED (rolled back — database unchanged)' : `\n${failures} CHECK(S) FAILED`);
  await app.close();
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
