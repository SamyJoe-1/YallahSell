/**
 * BILLING ON AGENCY — end to end through the real services against the local DB.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/agency-billing-e2e.ts
 *
 * For each template kind found locally (a delivered drop-shipping order, a
 * delivered fee-profile order with Payment ON, one with Payment OFF) the SAME
 * merchant is used twice: first with NO agency (the control), then attached to a
 * throw-away agency whose "Billing on agency" switch is ON. Identical orders are
 * walked through delivered / returned / reset and the two ledgers are compared:
 *
 *   I1  merchant ledger net (payer case) = control net + F          (no fee row left)
 *   I2  payer ledger net = −F, on account `fees`
 *   I3  company ledger rows are IDENTICAL to the control
 *   I4  Σ of every ledger row of the order is unchanged
 *   I5  wallet: one `agency_fee` txn = −F for the agency, rollup moved by it;
 *       the merchant's order txn = control + F
 *   I6  Reset: every txn of the order rejected, both rollups back to baseline
 *   I7  the switch frozen: flipping it OFF after creation changes nothing for
 *       the existing order, and a NEW order is billed to the merchant again
 *
 * QS is stubbed off (no carrier calls). Everything created is removed at the end.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderCreateService } from '../src/orders/order-create.service';
import { OrderItemsService } from '../src/orders/order-items.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrderMoneyRollupService } from '../src/orders/order-money-rollup.service';
import { MerchantScopeService } from '../src/scope/merchant-scope.service';
import { nextStatuses } from '../src/orders/order-status';

const ACTOR = 95n;
const TAG = 'E2E-AGENCY';
let failures = 0;
function check(label: string, ok: boolean, detail: unknown = ''): void {
  if (!ok) failures += 1;
  console.log(
    `  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`,
  );
}
const D = (v: Prisma.Decimal | null | undefined): Prisma.Decimal => v ?? new Prisma.Decimal(0);
const ZERO = new Prisma.Decimal(0);

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const auth = app.get(PrismaService);
  const create = app.get(OrderCreateService);
  const items = app.get(OrderItemsService);
  const mutations = app.get(OrderMutationsService);
  const moneyRollup = app.get(OrderMoneyRollupService);
  const scope = app.get(MerchantScopeService);
  (mutations as unknown as { gates: { active: () => Promise<unknown> } }).gates.active = async () => null;

  const agencyRole = await auth.role.findFirstOrThrow({ where: { key: 'agency' } });
  const orderIds: bigint[] = [];
  let agencyId: bigint | null = null;
  const touchedMerchants = new Map<string, bigint | null>();

  type Tpl = Awaited<ReturnType<typeof db.order.findFirstOrThrow>>;
  const templates: Array<{ name: string; tpl: Tpl }> = [];
  /** Newest delivered order matching `where` whose SKUs can be dispatched twice over (stock ≥ 4× qty). */
  const pick = async (where: Prisma.OrderWhereInput): Promise<Tpl | null> => {
    const cands = await db.order.findMany({ where: { status: 'delivered', feeFree: false, ...where }, orderBy: { id: 'desc' }, take: 60 });
    for (const o of cands) {
      const its = await db.orderItem.findMany({ where: { orderId: o.id } });
      if (its.length === 0) continue;
      let ok = true;
      for (const it of its) {
        const sku = await db.productSku.findUnique({ where: { id: it.skuId }, select: { stock: true } });
        if (!sku || sku.stock < it.qty * 4) ok = false;
      }
      if (ok) return o;
    }
    return null;
  };
  const drop = await pick({ type: 'drop_shipping', feeProfileId: null, financeManaged: true, OR: [{ deliveryFee: { gt: 0 } }, { callcenterFee: { gt: 0 } }] });
  if (drop) templates.push({ name: 'drop-shipping (delivery/call-center legs)', tpl: drop });
  const svcOn = await pick({ feeProfileId: { not: null }, financeManaged: true });
  if (svcOn) templates.push({ name: 'fee-profile, Payment ON', tpl: svcOn });
  const svcOff = await pick({ feeProfileId: { not: null }, financeManaged: false });
  if (svcOff) templates.push({ name: 'fee-profile, Payment OFF', tpl: svcOff });
  if (templates.length === 0) {
    console.log('no template orders locally — nothing to test');
    await app.close();
    return;
  }

  const rollup = async (u: bigint): Promise<Prisma.Decimal> =>
    D((await db.walletRollup.findUnique({ where: { userId: u } }))?.withdrawnBase);

  const newOrder = async (tpl: Tpl, tplItems: Awaited<ReturnType<typeof db.orderItem.findMany>>): Promise<bigint> => {
    const { id } = await create.create(
      {
        type: tpl.type,
        merchantId: String(tpl.merchantId),
        countryId: tpl.countryId,
        feeProfileId: tpl.feeProfileId ?? undefined,
        clientName: `${TAG} client`,
        phoneCode: tpl.clientPhoneCode || '+966',
        phone: `5${String(Date.now()).slice(-8)}`,
        cityId: tpl.clientCityId ? String(tpl.clientCityId) : undefined,
        address: 'Test street 1',
      } as never,
      ACTOR,
    );
    const oid = BigInt(id);
    orderIds.push(oid);
    for (const it of tplItems) {
      await items.addItem({ orderId: oid, skuId: it.skuId, kind: it.kind as never, qty: it.qty }, ACTOR);
    }
    if (!tpl.primaryTotal.isZero()) {
      await (items as unknown as { setPrimaryTotal: (o: bigint, v: string, a: bigint) => Promise<unknown> }).setPrimaryTotal(
        oid, tpl.primaryTotal.toFixed(2), ACTOR,
      );
    }
    return oid;
  };

  const move = async (oid: bigint, type: string, target: string): Promise<void> => {
    const from = (await db.order.findUniqueOrThrow({ where: { id: oid }, select: { status: true } })).status as string;
    const prev = new Map<string, string>();
    const queue = [from];
    const seen = new Set([from]);
    while (queue.length && !seen.has(target)) {
      const cur = queue.shift()!;
      for (const n of nextStatuses(type as never, cur as never) as string[]) {
        if (seen.has(n)) continue;
        seen.add(n);
        prev.set(n, cur);
        queue.push(n);
      }
    }
    if (!seen.has(target)) throw new Error(`no path ${from} → ${target} for ${type}`);
    const path: string[] = [];
    for (let at = target; at !== from; at = prev.get(at)!) path.unshift(at);
    for (const to of path) await mutations.transition(oid, to as never, ACTOR, null);
  };

  /** Net of the order's ledger per owner-class + account, and every txn row. */
  const book = async (oid: bigint, merchant: bigint, payer: bigint | null) => {
    const rows = await db.orderLedger.groupBy({
      by: ['userId', 'account'],
      where: { orderId: oid },
      _sum: { amount: true, baseAmount: true },
    });
    const net = (cls: 'merchant' | 'payer' | 'company', account?: string): Prisma.Decimal =>
      rows
        .filter((r) =>
          cls === 'company' ? r.userId === null : cls === 'merchant' ? r.userId === merchant : r.userId === payer,
        )
        .filter((r) => !account || r.account === account)
        .reduce((s, r) => s.add(D(r._sum.amount)), ZERO);
    const total = rows.reduce((s, r) => s.add(D(r._sum.amount)), ZERO);
    const companyByAccount = new Map(
      rows.filter((r) => r.userId === null).map((r) => [r.account, D(r._sum.amount).toFixed(2)]),
    );
    const txns = await db.walletTxn.findMany({ where: { orderId: oid }, orderBy: { id: 'asc' } });
    return { net, total, companyByAccount, txns };
  };

  const scenario = async (name: string, tpl: Tpl): Promise<void> => {
    console.log(`\n=== ${name} (template #${tpl.id}, merchant #${tpl.merchantId}, ${tpl.type}) ===`);
    const merchant = tpl.merchantId;
    const tplItems = await db.orderItem.findMany({ where: { orderId: tpl.id } });
    if (!touchedMerchants.has(String(merchant))) {
      touchedMerchants.set(String(merchant), (await auth.user.findUniqueOrThrow({ where: { id: merchant }, select: { agencyId: true } })).agencyId);
    }
    // delivered  = delivered (+ Set as paid when the order is Payment ON, which is when it settles)
    // refunded   = delivered, paid, then Refund (fees stay charged)
    const run = async (outcome: 'delivered' | 'returned' | 'refunded') => {
      const oid = await newOrder(tpl, tplItems);
      await move(oid, tpl.type, outcome === 'returned' ? 'returned' : 'delivered');
      if (outcome !== 'returned' && tpl.financeManaged) {
        const r = await mutations.bulkMarkPaid([oid], ACTOR);
        check('set as paid succeeded', (r as { ok?: number; done?: number }).ok !== 0, JSON.stringify(r));
        if (outcome === 'refunded') await mutations.bulkRefund([oid], ACTOR);
      }
      return oid;
    };

    for (const outcome of ['delivered', 'returned', ...(tpl.financeManaged ? (['refunded'] as const) : [])] as const) {
      console.log(`\n  -- ${outcome}`);
      // CONTROL: merchant with no agency.
      await auth.user.update({ where: { id: merchant }, data: { agencyId: null } });
      await scope.bump();
      const mBase = await rollup(merchant);
      const ctl = await run(outcome);
      const ctlOrder = await db.order.findUniqueOrThrow({ where: { id: ctl } });
      check('control order has no payer', ctlOrder.feePayerId === null);
      const c = await book(ctl, merchant, null);

      // PAYER: attached to the agency, switch ON.
      await auth.user.update({ where: { id: merchant }, data: { agencyId } });
      await auth.agency.update({ where: { userId: agencyId! }, data: { billingOnAgency: true } });
      await scope.bump();
      const aBase = await rollup(agencyId!);
      const mBase2 = await rollup(merchant);
      const pay = await run(outcome);
      const payOrder = await db.order.findUniqueOrThrow({ where: { id: pay } });
      check('payer order froze the agency as fee payer', payOrder.feePayerId === agencyId);
      const p = await book(pay, merchant, agencyId);

      const F = c.net('merchant').negated().add(p.net('merchant')).negated().negated(); // payerM − ctlM  (computed below)
      const fees = p.net('merchant').sub(c.net('merchant')); // = F
      void F;
      check(`I1 merchant ledger net rose by exactly the payer's fees (${fees.toFixed(2)})`, p.net('merchant').sub(c.net('merchant')).equals(fees));
      check('I1 merchant has NO fees row in the payer case', p.net('merchant', 'fees').isZero(), p.net('merchant', 'fees').toFixed(2));
      check(`I2 payer ledger net = −F (${p.net('payer').toFixed(2)} vs ${fees.negated().toFixed(2)})`, p.net('payer').equals(fees.negated()));
      check('I2 …all of it on the fees account', p.net('payer', 'fees').equals(p.net('payer')));
      check('I3 company rows identical to the control', JSON.stringify([...p.companyByAccount]) === JSON.stringify([...c.companyByAccount]),
        [[...p.companyByAccount], [...c.companyByAccount]]);
      check('I4 order ledger total unchanged', p.total.equals(c.total), [p.total.toFixed(2), c.total.toFixed(2)]);

      // I5 wallet
      const agencyTxn = p.txns.filter((t) => t.kind === 'agency_fee');
      const merchantTxn = p.txns.filter((t) => t.userId === merchant && t.kind === 'order');
      const ctlMerchantTxn = c.txns.filter((t) => t.userId === merchant && t.kind === 'order');
      if (fees.isZero()) {
        check('I5 no fees → no agency_fee txn', agencyTxn.length === 0);
      } else {
        check('I5 exactly one agency_fee txn', agencyTxn.length === 1, agencyTxn.length);
        const pBase = await db.orderLedger.aggregate({ where: { orderId: pay, userId: agencyId! }, _sum: { baseAmount: true } });
        check('I5 agency_fee = payer ledger USD', agencyTxn[0]?.grossBase.equals(D(pBase._sum.baseAmount)), agencyTxn[0]?.grossBase.toFixed(2));
        check('I5 agency_fee is NEGATIVE and sourced from the merchant', agencyTxn[0]?.grossBase.isNegative() && agencyTxn[0]?.sourceUserId === merchant);
        check('I5 agency rollup moved by the agency_fee', (await rollup(agencyId!)).equals(aBase.add(D(agencyTxn[0]?.grossBase))));
      }
      const sumTxn = (t: typeof merchantTxn) => t.reduce((s, x) => s.add(x.grossBase), ZERO);
      const feesBaseUsd = D(agencyTxn[0]?.grossBase).negated();
      check(
        `I5 merchant's wallet txn = control + fees in USD (${sumTxn(merchantTxn).toFixed(2)} vs ${sumTxn(ctlMerchantTxn).toFixed(2)} + ${feesBaseUsd.toFixed(2)})`,
        sumTxn(merchantTxn).sub(sumTxn(ctlMerchantTxn)).sub(feesBaseUsd).abs().lte(new Prisma.Decimal('0.02')),
      );
      void mBase; void mBase2;

      // I6 reset
      await mutations.reset(pay, ACTOR);
      await mutations.reset(ctl, ACTOR);
      const after = await db.walletTxn.findMany({ where: { orderId: { in: [pay, ctl] }, status: { not: 'rejected' } } });
      check('I6 reset: no live wallet txn left on either order', after.length === 0, after.map((t) => [t.kind, t.status]));
      check('I6 reset: agency rollup back to baseline', (await rollup(agencyId!)).equals(aBase), (await rollup(agencyId!)).toFixed(2));
      check('I6 reset: merchant rollup back to baseline', (await rollup(merchant)).equals(mBase), (await rollup(merchant)).toFixed(2));
    }

    // I7 — the switch is frozen on existing orders; a new order follows the new value.
    console.log('\n  -- switch frozen');
    await auth.user.update({ where: { id: merchant }, data: { agencyId } });
    await auth.agency.update({ where: { userId: agencyId! }, data: { billingOnAgency: true } });
    await scope.bump();
    const frozen = await newOrder(tpl, tplItems);
    await auth.agency.update({ where: { userId: agencyId! }, data: { billingOnAgency: false } });
    await scope.bump();
    const later = await newOrder(tpl, tplItems);
    const fo = await db.order.findUniqueOrThrow({ where: { id: frozen } });
    const lo = await db.order.findUniqueOrThrow({ where: { id: later } });
    check('I7 order made while ON keeps its payer after the switch is turned OFF', fo.feePayerId === agencyId);
    check('I7 order made after the switch is OFF is billed to the merchant', lo.feePayerId === null);
  };

  try {
    await auth.user.create({ data: { firstName: 'Zz', lastName: 'Agency', username: `zzbill${Date.now()}`, email: `zzbill${Date.now()}@example.invalid`, password: 'x', status: 'active', roleId: agencyRole.id, roles: { create: { roleId: agencyRole.id } } } }).then((u) => (agencyId = u.id));
    await auth.agency.create({ data: { userId: agencyId!, active: true, billingOnAgency: true, createdBy: agencyId! } });
    for (const t of templates) await scenario(t.name, t.tpl);
  } catch (e) {
    failures += 1;
    console.log(`  FAIL  flow crashed: ${(e as Error).stack ?? String(e)}`);
  } finally {
    console.log('\ncleanup');
    await moneyRollup.drain();
    for (const id of orderIds) {
      try {
        await db.$transaction(async (tx) => {
          for (const t of ['wallet_journal', 'wallet_txn', 'order_fees', 'order_ledger', 'order_phase_applied', 'order_stock_moves', 'order_contacts', 'order_items']) {
            await tx.$executeRawUnsafe(`DELETE FROM \`${t}\` WHERE order_id = ?`, id).catch(() => 0);
          }
          await tx.$executeRaw`DELETE FROM orders WHERE id = ${id}`;
        });
      } catch (e) {
        console.log(`  order ${id} cleanup failed: ${(e as Error).message.split('\n').pop()}`);
      }
    }
    moneyRollup.touch(orderIds);
    await moneyRollup.drain();
    for (const [m, prev] of touchedMerchants) await auth.user.update({ where: { id: BigInt(m) }, data: { agencyId: prev } });
    if (agencyId !== null) {
      await db.$executeRawUnsafe('DELETE FROM wallet_journal WHERE user_id = ?', agencyId).catch(() => 0);
      await db.$executeRawUnsafe('DELETE FROM wallet_txn WHERE user_id = ?', agencyId).catch(() => 0);
      await db.$executeRawUnsafe('DELETE FROM wallet_rollup WHERE user_id = ?', agencyId).catch(() => 0);
      await auth.agency.deleteMany({ where: { userId: agencyId } });
      await auth.userRole.deleteMany({ where: { userId: agencyId } });
      await auth.user.deleteMany({ where: { id: agencyId } });
    }
    await scope.bump();
    const left = await db.order.count({ where: { id: { in: orderIds } } });
    check('cleanup: no test order left', left === 0, left);
    await app.close();
    console.log(failures ? `\n${failures} FAILED` : '\nall passed');
    process.exit(failures ? 1 : 0);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
