/**
 * POS Fees — the two scenarios the main script (pos-fee-e2e.ts) does not walk:
 *
 *   AGENCY PAYS   an order whose fees are billed to an agency (orders.fee_payer_id):
 *                 POS must be the PAYER's charge, never the merchant's. Compared
 *                 at 0% vs 2.5% on the SAME order:
 *                   merchant payout / merchant ledger unchanged,
 *                   payer `fees` ledger and `agency_fee` txn −POS,
 *                   company side +POS, Σ of the order's ledger unchanged,
 *                   order view totalProfit = merchant payout (carries no POS).
 *   CORRECTION    admin "Edit transaction" on a paid order carrying POS:
 *                   unedited draft reproduces the payout exactly,
 *                   editing / removing the POS line moves the payout by exactly
 *                   the delta, the order side (order, ledger, fees) is untouched,
 *                   the corrected detail shows the edited POS line, Reset backs
 *                   everything out.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/pos-fee-agency-correction-e2e.ts
 * Everything runs in ONE transaction that is rolled back.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderApplyService, type ApplyContext } from '../src/orders/order-apply.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrdersService } from '../src/orders/orders.service';
import { OrdersMapper } from '../src/orders/orders.mappers';
import { WalletService } from '../src/wallet/wallet.service';
import { WalletWriteService } from '../src/wallet/wallet-write.service';
import { WalletCorrectionService, type CorrectionInput } from '../src/wallet/wallet-correction.service';
import { CacheService } from '../src/cache/cache.service';
import { orderCacheKey } from '../src/orders/orders.cache';
import { INITIAL_STATUS, type OrderType } from '../src/orders/order-status';

type Tx = Prisma.TransactionClient;
const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);
const ROLLBACK = new Error('rollback (expected)');
const actor = 1n;
const j = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? x.toString() : x));

let failures = 0;
let passes = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) passes += 1;
  else failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` — ${detail}` : ''}`);
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const apply = app.get(OrderApplyService);
  const mutations = app.get(OrderMutationsService);
  const orders = app.get(OrdersService);
  const mapper = app.get(OrdersMapper);
  const wallet = app.get(WalletService);
  const write = app.get(WalletWriteService);
  const corrections = app.get(WalletCorrectionService);
  const cache = app.get(CacheService);
  const admin = { id: actor, canViewAll: true } as never;
  const noAudit = { record: () => undefined, recordCritical: async () => undefined };

  const pick = async (type: OrderType) =>
    db.order.findFirst({
      where: {
        type,
        financeManaged: true,
        deletedAt: null,
        items: { some: { kind: 'primary' } },
        ...(type !== 'drop_shipping' ? { feeProfileId: { not: null } } : {}),
      },
      orderBy: { id: 'desc' },
    });
  const templates = [
    ['drop_shipping', await pick('drop_shipping')],
    ['logistic', await pick('logistic')],
    ['full_operation', await pick('full_operation')],
  ] as const;

  const realTx = db.$transaction.bind(db);
  const patched = [
    'order', 'orderFee', 'orderItem', 'orderLedger', 'orderPhaseApplied', 'orderStockMove',
    'walletTxn', 'walletRollup', 'walletJournal', 'walletInvoicePayment', '$queryRaw', '$executeRaw',
  ] as const;
  const saved = patched.map((k) => [k, Object.getOwnPropertyDescriptor(db, k)] as const);
  const touched: bigint[] = [];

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
        for (const s of [mutations, write, corrections]) (s as unknown as { activity: unknown }).activity = noAudit;

        for (const [label, o] of templates) {
          if (!o) {
            console.log(`\n[${label}] no template order locally — skipped`);
            continue;
          }
          touched.push(o.id);
          const merchant = o.merchantId;
          const start = INITIAL_STATUS[o.type as OrderType];
          let seq = 5000 + Math.floor(Math.random() * 400);
          await tx.orderLedger.deleteMany({ where: { orderId: o.id } });
          await tx.walletTxn.deleteMany({ where: { orderId: o.id } });
          await tx.orderFee.deleteMany({ where: { orderId: o.id } });

          const rowOf = () => tx.order.findUniqueOrThrow({ where: { id: o.id } });
          const ctxOf = async (): Promise<ApplyContext> => ({ ...(await rowOf()) }) as unknown as ApplyContext;
          const restate = (data: Prisma.OrderUncheckedUpdateInput) => tx.order.update({ where: { id: o.id }, data });
          const fresh = async (extra: Prisma.OrderUncheckedUpdateInput = {}): Promise<number> => {
            seq += 1;
            await restate({
              epoch: seq, status: 'dip', payment: 'unpaid', financeManaged: true, feeFree: false,
              finalTotal: null, financeSettledAt: null, feesTotal: null, deliveryFee: D(0), rtoFee: D(0),
              callcenterFee: D(0), marketerPrimaryNet: null, marketerLiftNet: null, companyLiftNet: null,
              feePayerId: null,
              ...(o.type === 'logistic' ? { dispatchStage: null } : {}),
              ...extra,
            });
            await tx.orderPhaseApplied.deleteMany({ where: { orderId: o.id } });
            return seq;
          };
          const payAt = async (pct: string, extra: Prisma.OrderUncheckedUpdateInput = {}): Promise<number> => {
            process.env.POS_FEES_PERCENT = pct;
            const epoch = await fresh(extra);
            await restate({ status: 'delivered', deliveredAt: new Date() });
            await apply.onStatusEntered(tx, await ctxOf(), actor);
            const r = await mutations.bulkMarkPaid([o.id], actor);
            if (r.moved !== 1) throw new Error(`${label}: Set as paid failed ${j(r.outcomes)}`);
            return epoch;
          };
          const resetBack = async (tag: string): Promise<void> => {
            await mutations.bulkReset([o.id], actor);
            const a = await rowOf();
            check(`${tag} reset: back to ${start}`, a.status === start, a.status);
            const net = await tx.orderLedger.aggregate({ where: { orderId: o.id }, _sum: { amount: true } });
            check(`${tag} reset: ledger nets to zero`, (net._sum.amount ?? D(0)).isZero(), `${net._sum.amount}`);
          };
          const net = async (epoch: number, userId: bigint | null, account?: string): Promise<Prisma.Decimal> =>
            (
              await tx.orderLedger.aggregate({
                where: { orderId: o.id, epoch, userId, ...(account ? { account: account as never } : {}) },
                _sum: { amount: true },
              })
            )._sum.amount ?? D(0);

          // ═══ AGENCY PAYS ═══════════════════════════════════════════════════
          console.log(`\n══ ${label} #${o.id} — AGENCY PAYS ══`);
          const payer = (await tx.order.findFirst({
            where: { merchantId: { not: merchant }, deletedAt: null },
            select: { merchantId: true },
          }))?.merchantId;
          if (payer === undefined) {
            console.log('  no second user to act as payer — skipped');
          } else {
            const payerId: bigint = payer;
            const snap = async (pct: string) => {
              const epoch = await payAt(pct, { feePayerId: payer });
              const ord = await rowOf();
              const txn = await tx.walletTxn.findFirstOrThrow({ where: { orderId: o.id, epoch, kind: "order", userId: merchant } });
              const agency = await tx.walletTxn.findMany({ where: { orderId: o.id, epoch, kind: 'agency_fee', userId: payer } });
              const all = await tx.orderLedger.aggregate({ where: { orderId: o.id, epoch }, _sum: { amount: true } });
              const pos = (await tx.orderFee.findMany({ where: { orderId: o.id, epoch, feeKey: 'order.pos' } }))[0]?.amount ?? D(0);
              await cache.del(orderCacheKey(o.id));
              const doc = await orders.detail({ id: actor, canViewAll: true } as never, o.id);
              const view = mapper.toDetail({ ...doc, shipFail: null, can: {} as never, merchantLabel: null } as never) as unknown as {
                money: { totalProfit: string; merchantNet: string };
              };
              await cache.del(orderCacheKey(o.id));
              const s = {
                epoch,
                pos,
                feesTotal: ord.feesTotal ?? D(0),
                merchantPayout: txn.grossSrc ?? D(0),
                merchantFeesRow: await net(epoch, merchant, 'fees'),
                payerFees: await net(epoch, payer, 'fees'),
                company: await net(epoch, null),
                total: all._sum.amount ?? D(0),
                agencyTxn: agency.reduce((a, t) => a.add(t.grossSrc ?? t.grossBase), D(0)),
                agencyCount: agency.length,
                view,
              };
              await resetBack(`[agency ${pct}%]`);
              return s;
            };
            const c0 = await snap('0');
            const c25 = await snap('2.5');
            check('[agency] POS row written at 2.5%, none at 0%', c0.pos.isZero() && c25.pos.gt(0), `${c0.pos} / ${c25.pos}`);
            check('[agency] merchant payout = control − POS (POS comes off HIS COD)', c25.merchantPayout.equals(c0.merchantPayout.sub(c25.pos)), `${c25.merchantPayout} vs ${c0.merchantPayout}-${c25.pos}`);
            check('[agency] merchant fees ledger = −POS only (0 at 0%)', c25.merchantFeesRow.equals(c25.pos.negated()) && c0.merchantFeesRow.isZero(), `${c25.merchantFeesRow} / ${c0.merchantFeesRow}`);
            check('[agency] payer fees ledger UNCHANGED by POS (agency never pays it)', c25.payerFees.equals(c0.payerFees), `${c25.payerFees} vs ${c0.payerFees}`);
            check('[agency] company side = control + POS', c25.company.equals(c0.company.add(c25.pos)), `${c25.company} vs ${c0.company}+${c25.pos}`);
            check('[agency] Σ order ledger identical (money only moves, never minted)', c25.total.equals(c0.total), `${c25.total} vs ${c0.total}`);
            check('[agency] agency_fee wallet txn UNCHANGED by POS', c25.agencyTxn.equals(c0.agencyTxn) && c25.agencyCount === c0.agencyCount, `${c25.agencyTxn} vs ${c0.agencyTxn}`);
            check('[agency] fees_total includes POS (staff see the TRUE fees)', c25.feesTotal.equals(c0.feesTotal.add(c25.pos)), `${c25.feesTotal} vs ${c0.feesTotal}+${c25.pos}`);
            if (o.type === 'drop_shipping') {
              check('[agency] order view totalProfit = merchant payout (POS deducted)', D(c25.view.money.totalProfit).equals(c25.merchantPayout) && D(c0.view.money.totalProfit).equals(c0.merchantPayout), `${c25.view.money.totalProfit} vs ${c25.merchantPayout}`);
            }
          }

          // ═══ WALLET CORRECTION ═════════════════════════════════════════════
          console.log(`\n══ ${label} #${o.id} — WALLET CORRECTION ══`);
          const bal = async (): Promise<Prisma.Decimal> =>
            (await tx.walletRollup.findUnique({ where: { userId: merchant } }))?.withdrawnBase ?? D(0);
          const b0 = await bal();
          const epoch = await payAt('2.5');
          const posRow = (await tx.orderFee.findMany({ where: { orderId: o.id, epoch, feeKey: 'order.pos' } }))[0];
          const payout0 = await tx.walletTxn.findFirstOrThrow({ where: { orderId: o.id, epoch, kind: 'order', userId: merchant, status: { not: 'rejected' } } });
          const orderSide = async (): Promise<string> =>
            j({
              order: await rowOf(),
              ledger: await tx.orderLedger.findMany({ where: { orderId: o.id }, orderBy: { id: 'asc' } }),
              fees: await tx.orderFee.findMany({ where: { orderId: o.id }, orderBy: { id: 'asc' } }),
            });
          const inputFor = async (
            txnId: bigint,
            mut: (d: { fees: { feeKey: string; label: string; amount: string }[] }) => void,
            note?: string,
          ): Promise<CorrectionInput> => {
            const det = await wallet.detail(admin, txnId.toString());
            const d = det.correctionDraft;
            if (!d) throw new Error(`no draft for #${txnId}`);
            const draft = JSON.parse(j(d)) as { fees: { feeKey: string; label: string; amount: string }[] };
            mut(draft);
            return { ...(draft as unknown as CorrectionInput), txnId: txnId.toString(), note };
          };
          check('[correct] the order carries a POS row to edit', !!posRow);
          if (posRow) {
            const pos = posRow.amount;
            const before = await bal();
            const noop = await corrections.preview(await inputFor(payout0.id, () => undefined));
            check('[correct] UNEDITED draft reproduces the payout exactly', noop.deltaSrc === '0.00', `deltaSrc ${noop.deltaSrc}`);
            const draftHasPos = ((await inputFor(payout0.id, () => undefined)) as unknown as { fees: { feeKey: string; amount: string }[] }).fees.some((f) => f.feeKey === 'order.pos' && D(f.amount).equals(pos));
            check('[correct] draft carries the POS line as accrued', draftHasPos);

            // edit POS 2.50 -> 1.00 (admin discount) : payout rises by pos − 1.00
            const NEW = D('1.00');
            const edit = (d: { fees: { feeKey: string; amount: string }[] }) => {
              for (const f of d.fees) if (f.feeKey === 'order.pos') f.amount = NEW.toFixed(2);
            };
            const pv = await corrections.preview(await inputFor(payout0.id, edit));
            check('[correct] preview: payout = old + (POS − 1.00)', D(pv.grossSrc ?? '0').equals((payout0.grossSrc ?? D(0)).add(pos.sub(NEW))), `${pv.grossSrc}`);
            const side0 = await orderSide();
            const made = await corrections.correct(await inputFor(payout0.id, edit, 'POS goodwill'), actor);
            const n1 = await tx.walletTxn.findUniqueOrThrow({ where: { id: made.newTxnId } });
            check('[correct] new txn payout = old + (POS − 1.00)', (n1.grossSrc ?? D(0)).equals((payout0.grossSrc ?? D(0)).add(pos.sub(NEW))), `${n1.grossSrc}`);
            check('[correct] ORDER SIDE UNTOUCHED (POS fee row still the original)', (await orderSide()) === side0);
            const det1 = await wallet.detail(admin, n1.id.toString());
            const l1 = det1.fees.filter((f) => f.feeKey === 'order.pos');
            check('[correct] corrected detail shows POS Fees 1.00', l1.length === 1 && D(l1[0].amount).equals(NEW) && l1[0].label === 'POS Fees', j(l1));
            check('[correct] corrected breakdown payout = new txn', !!det1.breakdown && D(det1.breakdown.payout).equals(n1.grossSrc ?? D(0)), det1.breakdown?.payout);

            // correct again: remove POS entirely (revision 2)
            const drop = (d: { fees: { feeKey: string }[] }) => {
              d.fees.splice(0, d.fees.length, ...d.fees.filter((f) => f.feeKey !== 'order.pos'));
            };
            const made2 = await corrections.correct(await inputFor(n1.id, drop, 'POS waived'), actor);
            const n2 = await tx.walletTxn.findUniqueOrThrow({ where: { id: made2.newTxnId } });
            check('[correct] removing POS: payout = original + full POS', (n2.grossSrc ?? D(0)).equals((payout0.grossSrc ?? D(0)).add(pos)), `${n2.grossSrc}`);
            const det2 = await wallet.detail(admin, n2.id.toString());
            check('[correct] rev 2 detail shows NO POS line', det2.fees.every((f) => f.feeKey !== 'order.pos'));
            check('[correct] balance = before + (new − old) overall', (await bal()).equals(before.sub(payout0.grossBase).add(n2.grossBase)), `${await bal()}`);
            check('[correct] only ONE live order txn', (await tx.walletTxn.count({ where: { orderId: o.id, epoch, kind: 'order', userId: merchant, status: { not: 'rejected' } } })) === 1);
          }
          await resetBack('[correct]');
          check('[correct] reset: balance back to the start EXACTLY', (await bal()).equals(b0), `${await bal()} vs ${b0}`);
        }
        throw ROLLBACK;
      },
      { timeout: 280_000, maxWait: 30_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  } finally {
    (db as unknown as { $transaction: unknown }).$transaction = realTx;
    for (const [k, d] of saved) if (d) Object.defineProperty(db, k, d);
    for (const id of touched) await cache.del(orderCacheKey(id));
    await wallet.invalidateLists();
    delete process.env.POS_FEES_PERCENT;
  }
  console.log(failures === 0 ? `\nALL ${passes} CHECKS PASSED (rolled back)` : `\n${failures} FAILED, ${passes} passed (rolled back)`);
  await app.close();
  process.exit(failures === 0 ? 0 : 1);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
