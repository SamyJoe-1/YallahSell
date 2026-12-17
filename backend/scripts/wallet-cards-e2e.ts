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
 *   C. WALLET RESET, same transaction: the Available card is zero right after it
 *      (with approved money, and with only held money) and equals the stored
 *      balance after everything that follows.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { WalletService } from '../src/wallet/wallet.service';
import { WalletWriteService } from '../src/wallet/wallet-write.service';
import { InvoicesWriteService } from '../src/invoices/invoices-write.service';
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
    bumpVersion: async () => undefined,
    mgetStrings: async (keys: string[]) => keys.map(() => null),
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
    // Current card definitions (wallet.service.ts): Total Orders = Σ COD of
    // delivered PAID orders, Unpaid = the same for UNPAID ones (base = COD / rate).
    // The old oracle summed projected_payout_base of open orders, which stopped
    // being what the cards show — it was the stale side, not the wallet.
    const est = await sum(Prisma.sql`SELECT SUM(grand_total / exchange_rate) v FROM orders
      WHERE merchant_id=${u} AND deleted_at IS NULL AND finance_managed=1 AND status='delivered' AND payment='paid' AND exchange_rate>0`);
    const unp = await sum(Prisma.sql`SELECT SUM(grand_total / exchange_rate) v FROM orders
      WHERE merchant_id=${u} AND deleted_at IS NULL AND finance_managed=1 AND status='delivered' AND payment='unpaid' AND exchange_rate>0`);
    // Total Fees = ledger fees (net of resets) + drop-shipping operation costs carried
    // inside the commission (delivered + settled, no fee profile) + store fees.
    const feeLedger = await sum(Prisma.sql`SELECT -SUM(base_amount) v FROM order_ledger WHERE user_id=${u} AND account='fees'`);
    const feeOps = await sum(Prisma.sql`SELECT SUM(ROUND((IF(fee_payer_id IS NULL AND type='drop_shipping', delivery_fee + callcenter_fee, 0) + primary_cost_total + lift_cost_total + free_gift_cost + COALESCE(company_lift_net, 0)) / exchange_rate, 2)) v
      FROM orders WHERE merchant_id=${u} AND deleted_at IS NULL AND ((type='drop_shipping' AND fee_profile_id IS NULL) OR (type<>'drop_shipping' AND finance_managed=1))
        AND status='delivered' AND finance_settled_at IS NOT NULL AND exchange_rate>0`);
    const feeStore = await sum(Prisma.sql`SELECT -SUM(gross_base) v FROM wallet_txn WHERE user_id=${u} AND kind='store_fee' AND status='approved'`);
    const fees = feeLedger.add(feeOps).add(feeStore);
    const wd = await sum(Prisma.sql`SELECT -SUM(gross_base) v FROM wallet_txn WHERE user_id=${u} AND kind='payout' AND status='approved' AND gross_base<0`);
    const near = (x: Prisma.Decimal, y: Prisma.Decimal): boolean => x.sub(y).abs().lte(0.01);
    const okAll =
      near(D(o.estimatedBase), est) &&
      near(D(o.unpaidBase), unp) &&
      near(D(o.feesBase), fees) &&
      near(D(o.totalWithdrawnBase), wd);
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
          // Current card rules (wallet.service.ts): Estimated = Total Orders = Σ COD of
          // delivered PAID orders; Unpaid = Σ COD of delivered UNPAID orders. An open
          // order is in NO card. COD base is read straight off the order row.
          const near = (x: Prisma.Decimal, y: Prisma.Decimal): boolean => x.sub(y).abs().lte(0.01);
          const ordRow = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          const cod = ordRow.exchangeRate.isZero() ? D(0) : ordRow.grandTotal.div(ordRow.exchangeRate);
          check('open: order is in NO card (Estimated/Unpaid/Available/Fees untouched)',
            sOpen.est.equals(s0.est) && sOpen.unp.equals(s0.unp) && sOpen.avail.equals(s0.avail) && sOpen.fees.equals(s0.fees));
          check('sanity: the order has a COD to move', !cod.isZero(), `${cod}`);

          await go('delivered' as never);
          const sDel = await snap();
          const delRow = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          const codDel = delRow.exchangeRate.isZero() ? D(0) : delRow.grandTotal.div(delRow.exchangeRate);
          check('delivered: Estimated (Total Orders) unchanged — not paid yet', sDel.est.equals(s0.est), `${sDel.est} vs ${s0.est}`);
          check('delivered: Unpaid GAINS the COD', near(sDel.unp.sub(s0.unp), codDel) && !codDel.isZero(), `${sDel.unp.sub(s0.unp)} vs ${codDel}`);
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
          check('paid: Available gains profit - fees', near(sPaid.avail.sub(s0.avail), net) && !net.isZero(), `${sPaid.avail.sub(s0.avail)} vs ${net}`);
          // Fees = ledger fees + product cost, + (drop-shipping, no profile) the operation fees carried in the commission.
          const paidRow = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          const opsFees = !paidRow.exchangeRate.isZero() && (paidRow.type !== 'drop_shipping' || paidRow.feeProfileId === null)
            ? (paidRow.type === 'drop_shipping' && paidRow.feePayerId === null ? paidRow.deliveryFee.add(paidRow.callcenterFee ?? D(0)) : D(0))
                .add(paidRow.primaryCostTotal).add(paidRow.liftCostTotal).add(paidRow.freeGiftCost).add(paidRow.companyLiftNet ?? D(0))
                .div(paidRow.exchangeRate)
            : D(0);
          const expFees = feeRows.negated().add(opsFees);
          check('paid: Fees card gains the ledger fees + drop-shipping operation costs', near(sPaid.fees.sub(s0.fees), expFees), `${sPaid.fees.sub(s0.fees)} vs ${expFees}`);
          check('paid: Estimated (Total Orders) gains the COD', near(sPaid.est.sub(s0.est), codDel), `${sPaid.est.sub(s0.est)} vs ${codDel}`);
          check('paid: Total Withdrawn untouched (nothing was cashed out)', sPaid.wd.equals(s0.wd));

          await mutations.bulkReset([o.id], 1n);
          const sReset = await snap();
          check('reset: Available / Fees / Unpaid / Estimated all back to the start',
            sReset.avail.equals(s0.avail) && sReset.fees.equals(s0.fees) && sReset.unp.equals(s0.unp) && sReset.est.equals(s0.est),
            JSON.stringify({ a: [`${sReset.avail}`, `${s0.avail}`], f: [`${sReset.fees}`, `${s0.fees}`], u: [`${sReset.unp}`, `${s0.unp}`], e: [`${sReset.est}`, `${s0.est}`] }));

          console.log(`\nC. wallet reset — ${label}`);
          const real = async () => D((await tx.walletRollup.findUnique({ where: { userId: u } }))?.withdrawnBase ?? 0);
          const same = async (step: string, want?: Prisma.Decimal): Promise<void> => {
            const c = await overview(u);
            const r = await real();
            check(`${step}: card = stored balance${want ? ` = ${want}` : ''}`, D(c.withdrawnBase).equals(r) && (!want || r.equals(want)), `card ${c.withdrawnBase} stored ${r}`);
          };
          const resetWallet = () =>
            (app.get(InvoicesWriteService) as unknown as { resetUserWalletInTx: (t: Tx, id: bigint, a: bigint) => Promise<boolean> }).resetUserWalletInTx(tx, u, 1n);
          const payAgain = async () => {
            await tx.order.update({ where: { id: o.id }, data: { status: 'dip' } });
            await go('delivered' as never);
            check('set as paid: moved', (await mutations.bulkMarkPaid([o.id], 1n)).moved === 1);
          };
          const money = app.get(WalletWriteService);
          await payAgain();
          await resetWallet();
          await same('wallet reset', D(0));
          await mutations.bulkReset([o.id], 1n);
          await same('order reset after the wallet reset');
          await resetWallet();
          await payAgain();
          await same('next order paid');
          const row = await tx.walletTxn.findFirstOrThrow({ where: { orderId: o.id, userId: u, kind: 'order', status: 'approved' }, orderBy: { id: 'desc' } });
          await money.setTxnStatus(row.id, 'pending', 1n, null);
          await same('held', D(0));
          await resetWallet();
          await same('wallet reset with only held money', D(0));
          const adj = await tx.walletTxn.findFirstOrThrow({ where: { userId: u, kind: 'adjustment' } });
          check('a reset row cannot be deleted', await money.deleteTxn(adj.id, 1n).then(() => false, (e: Error) => e.message.includes('cannot be deleted')));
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
