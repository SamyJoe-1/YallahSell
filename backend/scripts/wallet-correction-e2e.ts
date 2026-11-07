/**
 * 109 "Edit transaction" (wallet-only correction) - END-TO-END through the real
 * Nest services against the local database, inside ONE transaction that is
 * ROLLED BACK at the end (nothing outlives the run).
 *
 *   npx ts-node -r tsconfig-paths/register scripts/wallet-correction-e2e.ts
 *
 * For a drop-shipping and a logistic order it walks, with real order flows:
 *
 *   PAID       dip -> delivered -> Set as paid  => payout txn
 *              . an UNEDITED draft reproduces the payout exactly
 *              . add a forgotten fee -> preview, then confirm
 *              . old txn rejected w/ note, new txn rev 1 approved, balance moved by
 *                exactly (new - old), journal has the two txn_corrected lines
 *              . the ORDER IS UNTOUCHED: orders row, order_ledger, order_fees
 *              . corrected numbers are what the detail returns (rev 1 and rev 2)
 *              . double-correct / rejected row / missing note are refused
 *   HELD       hold the corrected txn -> correct it -> stays in the PENDING card
 *   WITHDRAWN  a withdrawal after payout; correcting the payout moves the
 *              balance by the delta only; the withdrawal row itself is refused
 *   REFUNDED   Refund the corrected order -> balance = before-paid + fees kept
 *              (the corrected row is the one rejected); then correct the refund row
 *   RESET      Reset -> every live row of the order is backed out, balance =
 *              start - withdrawal
 *   RETURNED   dip -> returned; correct its settlement when one exists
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
import { WalletService } from '../src/wallet/wallet.service';
import { WalletWriteService } from '../src/wallet/wallet-write.service';
import {
  WalletCorrectionService,
  type CorrectionInput,
} from '../src/wallet/wallet-correction.service';

type Tx = Prisma.TransactionClient;
const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);
const ROLLBACK = new Error('rollback (expected)');

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  console.log(
    `  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` - ${detail}` : ''}`,
  );
}
const j = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) =>
    typeof x === 'bigint' ? x.toString() : x,
  );

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const db = app.get(CatalogPrismaService);
  const apply = app.get(OrderApplyService);
  const mutations = app.get(OrderMutationsService);
  const wallet = app.get(WalletService);
  const write = app.get(WalletWriteService);
  const corrections = app.get(WalletCorrectionService);
  const actor = 1n;
  const admin = { id: actor, canViewAll: true };
  const noAudit = { record: () => undefined, recordCritical: async () => undefined };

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

  try {
    await realTx(
      async (tx: Tx) => {
        // Point every read/write of the services at the outer, rolled-back tx.
        (db as unknown as { $transaction: unknown }).$transaction = async (
          fn: (t: Tx) => Promise<unknown>,
        ) => fn(tx);
        for (const m of [
          'order', 'orderItem', 'orderFee', 'orderLedger', 'walletTxn',
          'walletRollup', 'walletJournal', 'walletInvoicePayment',
        ] as const) {
          Object.defineProperty(db, m, { value: tx[m], configurable: true });
        }
        Object.defineProperty(db, '$queryRaw', {
          value: tx.$queryRaw.bind(tx),
          configurable: true,
        });
        for (const s of [mutations, write, corrections]) {
          (s as unknown as { activity: unknown }).activity = noAudit;
        }

        for (const [label, o] of templates) {
          if (!o) {
            console.log(`\n[${label}] no template order locally - skipped`);
            continue;
          }
          console.log(`\n== ${label} (template #${o.id}) ==`);
          const merchant = o.merchantId;
          const epoch0 = 900 + Math.floor(Math.random() * 90);
          const start = INITIAL_STATUS[o.type as 'drop_shipping' | 'logistic'];

          const roll = async (): Promise<{ w: Prisma.Decimal; p: Prisma.Decimal }> => {
            const r = await tx.walletRollup.findUnique({ where: { userId: merchant } });
            return { w: r?.withdrawnBase ?? D(0), p: r?.pendingBase ?? D(0) };
          };
          const bal = async (): Promise<Prisma.Decimal> => (await roll()).w;
          const rowOf = () => tx.order.findUniqueOrThrow({ where: { id: o.id } });
          const txns = (kind: 'order' | 'refund') =>
            tx.walletTxn.findMany({
              where: { orderId: o.id, userId: merchant, kind },
              orderBy: { id: 'asc' },
            });
          const live = async (kind: 'order' | 'refund') =>
            (await txns(kind)).filter((t) => t.status !== 'rejected');
          const ctxOf = async (): Promise<ApplyContext> =>
            ({ ...(await rowOf()) }) as unknown as ApplyContext;
          const restate = async (data: Prisma.OrderUncheckedUpdateInput): Promise<void> => {
            await tx.order.update({ where: { id: o.id }, data });
          };
          /** Everything the correction must NOT touch, as one comparable string. */
          const orderSide = async (): Promise<string> =>
            j({
              order: await rowOf(),
              ledger: await tx.orderLedger.findMany({ where: { orderId: o.id }, orderBy: { id: 'asc' } }),
              fees: await tx.orderFee.findMany({ where: { orderId: o.id }, orderBy: { id: 'asc' } }),
              items: await tx.orderItem.findMany({ where: { orderId: o.id }, orderBy: { id: 'asc' } }),
            });
          const journalSince = (since: bigint) =>
            tx.walletJournal.findMany({
              where: { userId: merchant, id: { gt: since } },
              orderBy: { id: 'asc' },
            });
          const lastJournalId = async (): Promise<bigint> =>
            (await tx.walletJournal.findFirst({ where: { userId: merchant }, orderBy: { id: 'desc' } }))?.id ?? 0n;
          const rate = async (): Promise<Prisma.Decimal> => (await rowOf()).exchangeRate;
          const toBase = (src: Prisma.Decimal, r: Prisma.Decimal): Prisma.Decimal =>
            src.div(r).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

          /** Input = the server's own pre-fill + overrides. */
          const inputFor = async (
            txnId: bigint,
            mut: (d: NonNullable<Awaited<ReturnType<typeof wallet.detail>>['correctionDraft']>) => void,
            note?: string,
          ): Promise<CorrectionInput> => {
            const det = await wallet.detail(admin, txnId.toString());
            const d = det.correctionDraft;
            if (!d) throw new Error(`no draft for #${txnId}`);
            const draft = JSON.parse(j(d)) as typeof d;
            mut(draft);
            return { ...(draft as unknown as CorrectionInput), txnId: txnId.toString(), note };
          };

          // ---- set up: delivered, unpaid ---------------------------------------
          await restate({
            epoch: epoch0, status: 'dip', payment: 'unpaid', financeManaged: true,
            stockManaged: true, stockAppliedAt: null, financeSettledAt: null,
            feesTotal: null, deliveryFee: D(0), rtoFee: D(0), callcenterFee: D(0),
            marketerPrimaryNet: null, marketerLiftNet: null, companyLiftNet: null,
            ...(o.type === 'logistic' ? { dispatchStage: null } : {}),
          });
          await tx.orderPhaseApplied.deleteMany({ where: { orderId: o.id } });
          await tx.orderStockMove.deleteMany({ where: { orderId: o.id } });
          const b0 = await bal();
          try {
            await apply.onStatusEntered(tx, await ctxOf(), actor);
          } catch {
            /* stock not takeable here - irrelevant to the wallet */
          }
          await restate({ status: 'delivered', deliveredAt: new Date() });
          await apply.onStatusEntered(tx, await ctxOf(), actor);
          const mp = await mutations.bulkMarkPaid([o.id], actor);
          check('PAID: set as paid moved', mp.moved === 1, j(mp.outcomes));

          const payout0 = (await live('order'))[0];
          if (!payout0) {
            console.log('  (this order settles no wallet row - paid scenarios skipped)');
          } else {
            const r = await rate();
            const bPaid = await bal();
            check('PAID: balance = start + payout', bPaid.equals(b0.add(payout0.grossBase)), `${bPaid} vs ${b0.add(payout0.grossBase)}`);

            // ---- unedited draft == original -----------------------------------
            const noop = await corrections.preview(await inputFor(payout0.id, () => undefined));
            check('PAID: UNEDITED draft reproduces the payout exactly (local)', noop.deltaSrc === '0.00', `deltaSrc ${noop.deltaSrc}`);
            check('PAID: UNEDITED draft base within 1 cent (ledger vs src/rate rounding)', D(noop.deltaBase).abs().lte(D('0.01')), `deltaBase ${noop.deltaBase}`);

            // ---- edit: a forgotten fee ----------------------------------------
            const FEE = D('7.50');
            const addFee = (d: { fees: { feeKey: string; label: string; amount: string }[] }): void => {
              d.fees.push({ feeKey: 'manual', label: 'Forgotten packaging', amount: FEE.toFixed(2) });
            };
            const oldSrc = payout0.grossSrc ?? D(0);
            const wantSrc = oldSrc.sub(FEE);
            const wantBase = toBase(wantSrc, r);
            const pv = await corrections.preview(await inputFor(payout0.id, addFee));
            check('PAID: preview payout = old - fee', D(pv.grossSrc ?? '0').equals(wantSrc), `${pv.grossSrc} vs ${wantSrc}`);
            check('PAID: preview delta (local) = -fee', D(pv.deltaSrc ?? '0').equals(FEE.negated()), `${pv.deltaSrc}`);
            check('PAID: preview says which card + balance after', pv.affects === 'withdrawn' && D(pv.balanceAfterBase).equals(bPaid.add(D(pv.deltaBase))), j(pv));
            check('PAID: preview wrote nothing', (await bal()).equals(bPaid) && (await txns('order')).length === 1);

            // ---- refusals ------------------------------------------------------
            const noNote = await corrections.correct(await inputFor(payout0.id, addFee, '  '), actor).catch((e: Error) => e);
            check('PAID: missing note is refused', noNote instanceof Error && /reason/i.test(noNote.message), String(noNote));
            check('PAID: refused correction moved nothing', (await bal()).equals(bPaid) && (await txns('order')).length === 1);
            const zero = await corrections.correct(
              await inputFor(payout0.id, (d) => { d.fees.push({ feeKey: 'manual', label: 'All', amount: (payout0.grossSrc ?? D(0)).toFixed(2) }); }, 'zero'),
              actor,
            ).catch((e: Error) => e);
            check('PAID: a correction that nets to 0 is refused', zero instanceof Error && /move 0/.test(zero.message), String(zero));

            // ---- confirm -------------------------------------------------------
            const before = await orderSide();
            const jSince = await lastJournalId();
            const made = await corrections.correct(await inputFor(payout0.id, addFee, 'Forgot packaging fee'), actor);
            const old1 = await tx.walletTxn.findUniqueOrThrow({ where: { id: payout0.id } });
            const new1 = await tx.walletTxn.findUniqueOrThrow({ where: { id: made.newTxnId } });
            check('PAID: old txn REJECTED with the admin note', old1.status === 'rejected' && old1.note === 'Forgot packaging fee' && old1.decidedBy === actor, j({ s: old1.status, n: old1.note }));
            check('PAID: old txn amounts untouched', old1.grossBase.equals(payout0.grossBase) && (old1.grossSrc ?? D(0)).equals(oldSrc));
            check('PAID: new txn = revision 1, replaces old, approved, same order/epoch', new1.revision === 1 && new1.replacesTxnId === old1.id && new1.status === 'approved' && new1.orderId === o.id && new1.epoch === old1.epoch && new1.kind === 'order');
            check('PAID: new txn amounts = edited (local + USD)', (new1.grossSrc ?? D(0)).equals(wantSrc) && new1.grossBase.equals(wantBase), `${new1.grossSrc}/${new1.grossBase} vs ${wantSrc}/${wantBase}`);
            check('PAID: balance moved by exactly (new - old)', (await bal()).equals(bPaid.sub(old1.grossBase).add(new1.grossBase)), `${await bal()}`);
            check('PAID: only ONE live order txn', (await live('order')).length === 1 && (await live('order'))[0].id === new1.id);
            const jr = await journalSince(jSince);
            check('PAID: journal = 2 txn_corrected lines (old out, new in)', jr.length === 2 && jr.every((x) => x.event === 'txn_corrected') && jr[0].deltaBase.equals(old1.grossBase.negated()) && jr[1].deltaBase.equals(new1.grossBase), j(jr.map((x) => [x.event, x.deltaBase])));
            check('PAID: journal last balance_after = live balance', jr[jr.length - 1].balanceAfterBase.equals(await bal()));
            check('PAID: ORDER SIDE UNTOUCHED (order, ledger, fees, items)', (await orderSide()) === before);

            const det1 = await wallet.detail(admin, new1.id.toString());
            check('PAID: detail shows the corrected breakdown', det1.breakdown?.payout === wantSrc.toFixed(2) && det1.fees.some((f) => f.label === 'Forgotten packaging'), j(det1.breakdown?.payout));
            check('PAID: detail trail (revision / corrects)', det1.revision === 1 && det1.replacesTxnId === old1.id.toString());
            const detOld = await wallet.detail(admin, old1.id.toString());
            check('PAID: old detail says replaced-by, offers no Edit', detOld.replacedByTxnId === new1.id.toString() && detOld.correctionDraft === null);

            const again = await corrections.correct(await inputFor(new1.id, () => undefined, 'x').then((i) => ({ ...i, txnId: old1.id.toString(), note: 'again' })), actor).catch((e: Error) => e);
            check('PAID: correcting the rejected (old) row is refused', again instanceof Error && /already rejected/.test(again.message), String(again));

            // ---- the corrected row itself can be corrected again (rev 2) -------
            const bBefore2 = await bal();
            const made2 = await corrections.correct(
              await inputFor(new1.id, (d) => { d.fees = d.fees.filter((f) => f.label !== 'Forgotten packaging'); d.fees.push({ feeKey: 'manual', label: 'Packaging (fixed)', amount: '3.00' }); }, 'Packaging was 3 not 7.5'),
              actor,
            );
            const new2 = await tx.walletTxn.findUniqueOrThrow({ where: { id: made2.newTxnId } });
            check('REV2: revision 2 replaces revision 1', new2.revision === 2 && new2.replacesTxnId === new1.id);
            check('REV2: payout = original - 3.00', (new2.grossSrc ?? D(0)).equals(oldSrc.sub(D('3.00'))), `${new2.grossSrc}`);
            check('REV2: balance moved by (rev2 - rev1)', (await bal()).equals(bBefore2.sub(new1.grossBase).add(new2.grossBase)));
            check('REV2: exactly one live txn', (await live('order')).length === 1);
            check('REV2: order side still untouched', (await orderSide()) === before);

            // ---- HELD: correct a pending row stays in the PENDING card --------
            await write.setTxnStatus(new2.id, 'pending', actor, 'hold');
            const rHeld = await roll();
            check('HELD: hold moved the payout to pending', rHeld.p.equals(new2.grossBase) && rHeld.w.equals(bBefore2.sub(new1.grossBase).add(new2.grossBase).sub(new2.grossBase)), j([rHeld.w, rHeld.p]));
            const made3 = await corrections.correct(await inputFor(new2.id, (d) => { d.fees.push({ feeKey: 'manual', label: 'Held-time fee', amount: '1.00' }); }, 'held correction'), actor);
            const new3 = await tx.walletTxn.findUniqueOrThrow({ where: { id: made3.newTxnId } });
            const rHeld2 = await roll();
            check('HELD: correction of a held row is HELD, pending card moved by the delta', new3.status === 'pending' && rHeld2.p.equals(new3.grossBase) && rHeld2.w.equals(rHeld.w), j([new3.status, rHeld2.w, rHeld2.p]));
            await write.setTxnStatus(new3.id, 'approved', actor, 'ok');
            const rBack = await roll();
            check('HELD: approving the corrected row moves it to withdrawn', rBack.p.isZero() && rBack.w.equals(rHeld.w.add(new3.grossBase)), j([rBack.w, rBack.p]));

            // ---- WITHDRAWN -----------------------------------------------------
            const W = D('1.00');
            const wId = await write.applyWithdrawal(tx, { userId: merchant, amountBase: W, amountSrc: W, currencyCode: 'USD', note: 'e2e withdrawal' });
            const bW = await bal();
            check('WITHDRAWN: withdrawal took 1.00', bW.equals(rBack.w.sub(W)));
            const wRefuse = await corrections.correct({ txnId: wId.toString(), note: 'nope', amountSrc: '5.00' }, actor).catch((e: Error) => e);
            check('WITHDRAWN: the withdrawal row cannot be corrected', wRefuse instanceof Error && /Only order, refund and commission/.test(wRefuse.message), String(wRefuse));
            const made4 = await corrections.correct(await inputFor(new3.id, (d) => { d.fees.push({ feeKey: 'manual', label: 'After-withdrawal fee', amount: '2.00' }); }, 'post-withdrawal'), actor);
            const new4 = await tx.walletTxn.findUniqueOrThrow({ where: { id: made4.newTxnId } });
            check('WITHDRAWN: correcting after a withdrawal moves the balance by the delta ONLY', (await bal()).equals(bW.sub(new3.grossBase).add(new4.grossBase)), `${await bal()}`);
            check('WITHDRAWN: the withdrawal row is untouched', (await tx.walletTxn.findUniqueOrThrow({ where: { id: wId } })).status === 'approved');

            // ---- REFUNDED ------------------------------------------------------
            const feeBefore = (await tx.orderLedger.aggregate({ where: { orderId: o.id, userId: merchant, account: 'fees' }, _sum: { baseAmount: true } }))._sum.baseAmount ?? D(0);
            const rf = await mutations.bulkRefund([o.id], actor);
            check('REFUND: refund moved', rf.moved === 1, j(rf.outcomes));
            const feesKept = (await tx.orderLedger.aggregate({ where: { orderId: o.id, userId: merchant, account: 'fees' }, _sum: { baseAmount: true } }))._sum.baseAmount ?? D(0);
            const rejectedLive = await tx.walletTxn.findUniqueOrThrow({ where: { id: new4.id } });
            check('REFUND: the CORRECTED (live) row is the one rejected', rejectedLive.status === 'rejected' && rejectedLive.note === 'refunded', rejectedLive.status);
            check('REFUND: balance = start - withdrawal + fees kept', (await bal()).equals(b0.sub(W).add(feesKept)), `${await bal()} vs ${b0.sub(W).add(feesKept)} (fees ${feeBefore}->${feesKept})`);
            const refundRows = await live('refund');
            if (refundRows.length === 1) {
              const rr = refundRows[0];
              const bR = await bal();
              const det = await wallet.detail(admin, rr.id.toString());
              check('REFUND: refund row offers an amount-only draft', det.correctionDraft?.mode === 'amount', j(det.correctionDraft));
              const newAmt = (rr.grossSrc ?? D(0)).sub(D('2.00'));
              const mr = await corrections.correct({ txnId: rr.id.toString(), note: 'refund fee was 2 lower', amountSrc: newAmt.toFixed(2) }, actor);
              const rr2 = await tx.walletTxn.findUniqueOrThrow({ where: { id: mr.newTxnId } });
              check('REFUND: corrected refund row = new amount, kind refund, rev 1', rr2.kind === 'refund' && rr2.revision === 1 && (rr2.grossSrc ?? D(0)).equals(newAmt), j([rr2.kind, rr2.revision, rr2.grossSrc]));
              check('REFUND: balance moved by (new - old)', (await bal()).equals(bR.sub(rr.grossBase).add(rr2.grossBase)));
            } else {
              console.log('  (refund kept no fees - no refund row to correct)');
            }

            // ---- RESET ---------------------------------------------------------
            const rs = await mutations.bulkReset([o.id], actor);
            check('RESET: moved', rs.moved === 1, j(rs.outcomes));
            check('RESET: no live order/refund txn remains', (await live('order')).length === 0 && (await live('refund')).length === 0);
            check('RESET: balance back to start - withdrawal EXACTLY', (await bal()).equals(b0.sub(W)), `${await bal()} vs ${b0.sub(W)}`);
            check('RESET: pending card is zero', (await roll()).p.isZero());

            // ---- amount-mode (refund/commission) on a seeded refund row --------
            // These templates keep no fees on refund, so a refund row is seeded
            // the way onRefunded writes it, to exercise the amount-only editor.
            const ep = (await rowOf()).epoch;
            const seed = await tx.walletTxn.create({
              data: { userId: merchant, kind: 'refund', orderId: o.id, epoch: ep, grossBase: D('-2.00'), grossSrc: D('-2.00'), currencyCode: 'USD', status: 'approved', note: 'Refunded' },
            });
            await write.applyRollupDelta(tx, merchant, { withdrawn: D('-2.00') }, { event: 'order_refunded', walletTxnId: seed.id, orderId: o.id, epoch: ep, deltaSrc: D('-2.00'), currencyCode: 'USD' });
            const bS = await bal();
            const dS = await wallet.detail(admin, seed.id.toString());
            check('AMOUNT: refund row offers an amount-only draft', dS.correctionDraft?.mode === 'amount' && dS.correctionDraft.amountSrc === '-2.00', j(dS.correctionDraft));
            const before2 = await orderSide();
            const ma = await corrections.correct({ txnId: seed.id.toString(), note: 'fees were 5 not 2', amountSrc: '-5.00' }, actor);
            const na = await tx.walletTxn.findUniqueOrThrow({ where: { id: ma.newTxnId } });
            check('AMOUNT: new refund row = -5.00, rev 1, old rejected', na.kind === 'refund' && na.revision === 1 && na.grossBase.equals(D('-5.00')) && (await tx.walletTxn.findUniqueOrThrow({ where: { id: seed.id } })).status === 'rejected');
            check('AMOUNT: balance moved by -3.00 exactly', (await bal()).equals(bS.sub(D('3.00'))), `${await bal()}`);
            check('AMOUNT: order side untouched', (await orderSide()) === before2);
            const zeroA = await corrections.correct({ txnId: na.id.toString(), note: 'zero', amountSrc: '0.00' }, actor).catch((e: Error) => e);
            check('AMOUNT: a zero amount is refused', zeroA instanceof Error && /move 0/.test(zeroA.message), String(zeroA));
          }

          // ---- RETURNED -----------------------------------------------------------
          console.log(`  -- returned --`);
          const epoch1 = epoch0 + 50;
          await tx.walletTxn.deleteMany({ where: { orderId: o.id, kind: 'refund' } }).catch(() => 0);
          await restate({
            epoch: epoch1, status: 'dip', payment: 'unpaid', financeManaged: true,
            financeSettledAt: null, feesTotal: null, deliveryFee: D(0), rtoFee: D(0),
            callcenterFee: D(0), marketerPrimaryNet: null, marketerLiftNet: null, companyLiftNet: null,
          });
          await tx.orderPhaseApplied.deleteMany({ where: { orderId: o.id, epoch: epoch1 } });
          const bRet0 = await bal();
          await restate({ status: 'returned' });
          try {
            await apply.onStatusEntered(tx, await ctxOf(), actor);
          } catch (e) {
            console.log(`  (return not applicable here: ${(e as Error).message.split('\n')[0]})`);
          }
          const retTxn = (await live('order')).find((t) => t.epoch === epoch1);
          if (!retTxn) {
            console.log('  (a returned order of this type settles nothing for the merchant - skipped)');
          } else {
            const bRet = await bal();
            check('RETURNED: settlement moved the balance', bRet.equals(bRet0.add(retTxn.grossBase)));
            const noopR = await corrections.preview(await inputFor(retTxn.id, () => undefined));
            check('RETURNED: UNEDITED draft reproduces the row exactly', noopR.deltaSrc === '0.00', `deltaSrc ${noopR.deltaSrc}`);
            const before = await orderSide();
            const mr = await corrections.correct(await inputFor(retTxn.id, (d) => { d.fees.push({ feeKey: 'manual', label: 'Extra return fee', amount: '4.00' }); }, 'return fee forgotten'), actor);
            const rt2 = await tx.walletTxn.findUniqueOrThrow({ where: { id: mr.newTxnId } });
            check('RETURNED: correction written, 4.00 lower', (rt2.grossSrc ?? D(0)).equals((retTxn.grossSrc ?? D(0)).sub(D('4.00'))), `${rt2.grossSrc} vs ${retTxn.grossSrc}`);
            check('RETURNED: balance moved by the delta only', (await bal()).equals(bRet.sub(retTxn.grossBase).add(rt2.grossBase)));
            check('RETURNED: order side untouched', (await orderSide()) === before);
            const rs = await mutations.bulkReset([o.id], actor);
            check('RETURNED: reset moved', rs.moved === 1, j(rs.outcomes));
            check('RETURNED: reset backs the CORRECTED row out - balance back to the start', (await bal()).equals(bRet0), `${await bal()} vs ${bRet0}`);
          }
        }
        throw ROLLBACK;
      },
      { timeout: 180_000, maxWait: 20_000 },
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
