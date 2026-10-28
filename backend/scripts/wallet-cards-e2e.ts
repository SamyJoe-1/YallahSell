/**
 * 080 wallet cards — the six overview figures, checked two ways.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/wallet-cards-e2e.ts [merchantId]
 *
 *   A. REAL DATA: every card equals an independent SQL calculation, for the
 *      merchant and for every merchant that has finance orders (read-only).
 *   B. FLOW, inside one ROLLED-BACK transaction: a drop-shipping and a logistic
 *      order go  open → delivered (Unpaid) → Set as paid → Reset, and after EVERY
 *      step the cards must move exactly as designed:
 *        open      Estimated has it                     Unpaid / Available don't
 *        delivered Estimated LOSES it, Unpaid GAINS it  Available + Fees untouched
 *        paid      Unpaid LOSES it, Available GAINS profit - fees, Fees GAIN the fees
 *        reset     Available / Fees / Unpaid back to the start
 *      and Estimated and Unpaid never both hold the same order.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { WalletService } from '../src/wallet/wallet.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { INITIAL_STATUS } from '../src/orders/order-status';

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
  const wallet = app.get(WalletService);
  const mutations = app.get(OrderMutationsService);
  // Never let an uncommitted number reach Redis.
  (wallet as unknown as { cache: unknown }).cache = {
    version: async () => 0,
    getOrLoad: async (_k: string, _t: number, load: () => Promise<unknown>) => load(),
  };
  const viewer = { id: 1n, canViewAll: true };
  const overview = (u: bigint) => wallet.overview(viewer as never, u.toString());
  const sum = async (sql: Prisma.Sql): Promise<Prisma.Decimal> =>
    D((await db.$queryRaw<Array<{ v: string | null }>>(sql))[0]?.v ?? 0);

  // ── A. real data vs independent SQL ──────────────────────────────────────
  console.log('\nA. every card vs independent SQL (real data, read-only)');
  const merchants = await db.$queryRaw<Array<{ id: bigint }>>`
    SELECT DISTINCT merchant_id AS id FROM orders WHERE finance_managed = 1 AND deleted_at IS NULL`;
  const first = BigInt(process.argv[2] ?? merchants[0]?.id ?? 0);
  const targets = [...new Set([first, ...merchants.map((m) => m.id)])];
  for (const u of targets) {
    const o = await overview(u);
    const est = await sum(Prisma.sql`SELECT SUM(projected_payout_base) v FROM orders
      WHERE merchant_id=${u} AND deleted_at IS NULL AND finance_managed=1 AND status IN ('confirmed','wfd','dip')`);
    const unp = await sum(Prisma.sql`SELECT SUM(projected_payout_base) v FROM orders
      WHERE merchant_id=${u} AND deleted_at IS NULL AND finance_managed=1 AND status='delivered' AND payment='unpaid'`);
    const fees = await sum(Prisma.sql`SELECT -SUM(base_amount) v FROM order_ledger WHERE user_id=${u} AND account='fees'`);
    const wd = await sum(Prisma.sql`SELECT -SUM(gross_base) v FROM wallet_txn WHERE user_id=${u} AND kind='payout' AND gross_base<0`);
    const okAll =
      D(o.estimatedBase).equals(est) &&
      D(o.unpaidBase).equals(unp) &&
      D(o.feesBase).equals(fees) &&
      D(o.totalWithdrawnBase).equals(wd);
    check(
      `merchant ${u}: est ${o.estimatedBase} unpaid ${o.unpaidBase} fees ${o.feesBase} withdrawn ${o.totalWithdrawnBase}`,
      okAll,
      `sql est=${est} unpaid=${unp} fees=${fees} wd=${wd}`,
    );
  }

  // ── B. flow in a rolled-back transaction ─────────────────────────────────
  const pick = (type: 'drop_shipping' | 'logistic') =>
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
  const reason = await db.reason.findFirst({ select: { id: true } });
  const realTx = db.$transaction.bind(db);
  const patched = ['order', 'walletTxn', 'walletRollup', 'orderLedger', '$queryRaw'] as const;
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
        (mutations as unknown as { activity: unknown }).activity = { record: () => undefined };
        (mutations as unknown as { invalidate: unknown }).invalidate = async () => undefined;

        for (const [label, o] of templates) {
          if (!o) continue;
          console.log(`\nB. flow — ${label} (template #${o.id})`);
          const u = o.merchantId;
          const epoch = 900 + Math.floor(Math.random() * 90000);
          await tx.orderPhaseApplied.deleteMany({ where: { orderId: o.id } });
          await tx.orderStockMove.deleteMany({ where: { orderId: o.id } });
          await tx.order.update({
            where: { id: o.id },
            data: {
              epoch, status: 'pending', payment: 'unpaid', financeManaged: true, stockManaged: false,
              financeSettledAt: null, feesTotal: null, deliveryFee: D(0), rtoFee: D(0), callcenterFee: D(0),
              marketerPrimaryNet: null, marketerLiftNet: null, companyLiftNet: null, projectedPayoutBase: null,
              dispatchStage: null, stockAppliedAt: null, confirmedAt: null, deliveredAt: null,
              cancelledAt: null, returnedAt: null, closedAt: null, cancelReasonId: null, delayedTo: null,
            },
          });
          const tomorrow = new Date(Date.now() + 86_400_000);
          const go = (to: never) => mutations.transition(o.id, to, 1n, reason?.id ?? null, tomorrow);
          const snap = async () => {
            const c = await overview(u);
            return {
              est: D(c.estimatedBase), unp: D(c.unpaidBase), avail: D(c.withdrawnBase),
              fees: D(c.feesBase), wd: D(c.totalWithdrawnBase),
            };
          };

          const s0 = await snap();
          for (const st of INITIAL_STATUS[o.type as 'drop_shipping'] === 'pending'
            ? (['processing', 'confirmed', 'wfd', 'dip'] as const).filter((x) => label !== 'logistic' || x === 'wfd' || x === 'dip')
            : []) {
            await go(st as never);
          }
          const sOpen = await snap();
          const proj = (await tx.order.findUniqueOrThrow({ where: { id: o.id } })).projectedPayoutBase ?? D(0);
          check('open: Estimated holds the order', sOpen.est.sub(s0.est).equals(proj) && !proj.isZero(), `${sOpen.est.sub(s0.est)} vs ${proj}`);
          check('open: Unpaid/Available/Fees untouched', sOpen.unp.equals(s0.unp) && sOpen.avail.equals(s0.avail) && sOpen.fees.equals(s0.fees));

          await go('delivered' as never);
          const sDel = await snap();
          const projDel = (await tx.order.findUniqueOrThrow({ where: { id: o.id } })).projectedPayoutBase ?? D(0);
          check('delivered: Estimated LOSES it', sDel.est.equals(s0.est), `${sDel.est} vs ${s0.est}`);
          check('delivered: Unpaid GAINS it', sDel.unp.sub(s0.unp).equals(projDel) && !projDel.isZero(), `${sDel.unp.sub(s0.unp)} vs ${projDel}`);
          check('delivered: Available + Fees + Withdrawn untouched', sDel.avail.equals(s0.avail) && sDel.fees.equals(s0.fees) && sDel.wd.equals(s0.wd));

          const mp = await mutations.bulkMarkPaid([o.id], 1n);
          check('set as paid: moved', mp.moved === 1, JSON.stringify(mp.outcomes));
          const sPaid = await snap();
          const net = D(
            (await tx.orderLedger.aggregate({ where: { orderId: o.id, epoch, userId: u }, _sum: { baseAmount: true } }))._sum.baseAmount ?? 0,
          );
          const feeRows = D(
            (await tx.orderLedger.aggregate({ where: { orderId: o.id, epoch, userId: u, account: 'fees' }, _sum: { baseAmount: true } }))._sum.baseAmount ?? 0,
          );
          check('paid: Unpaid back to the start', sPaid.unp.equals(s0.unp), `${sPaid.unp} vs ${s0.unp}`);
          check('paid: Available gains profit - fees', sPaid.avail.sub(s0.avail).equals(net) && !net.isZero(), `${sPaid.avail.sub(s0.avail)} vs ${net}`);
          check('paid: Fees card gains exactly the fees charged', sPaid.fees.sub(s0.fees).equals(feeRows.negated()), `${sPaid.fees.sub(s0.fees)} vs ${feeRows.negated()}`);
          check('paid: Estimated unchanged', sPaid.est.equals(s0.est));
          check('paid: Total Withdrawn untouched (nothing was cashed out)', sPaid.wd.equals(s0.wd));

          await mutations.bulkReset([o.id], 1n);
          const sReset = await snap();
          check('reset: Available / Fees / Unpaid / Estimated all back to the start',
            sReset.avail.equals(s0.avail) && sReset.fees.equals(s0.fees) && sReset.unp.equals(s0.unp) && sReset.est.equals(s0.est),
            JSON.stringify({ a: [`${sReset.avail}`, `${s0.avail}`], f: [`${sReset.fees}`, `${s0.fees}`], u: [`${sReset.unp}`, `${s0.unp}`], e: [`${sReset.est}`, `${s0.est}`] }));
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
main().catch((e) => { console.error(e); process.exit(1); });
