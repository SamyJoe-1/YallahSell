/**
 * 122 fee waiver: END-TO-END through the real services on the real DB, inside ONE
 * transaction that is ROLLED BACK (nothing is left behind).
 *
 *   npx ts-node -r tsconfig-paths/register scripts/fee-waiver-e2e.ts
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrderCreateService } from '../src/orders/order-create.service';
import { FeeWaiverService } from '../src/orders/fee-waiver.service';
import { rollUp } from '../src/orders/order-money';

type Tx = Prisma.TransactionClient;
const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);
const ROLLBACK = new Error('rollback (expected)');
let failures = 0;
let checks = 0;
function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  [${detail}]` : ''}`);
  if (!ok) failures += 1;
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const mutations = app.get(OrderMutationsService);
  const creates = app.get(OrderCreateService);
  const waiver = app.get(FeeWaiverService);
  const actor = 1n;

  const tpl = await db.order.findFirst({
    where: { type: 'drop_shipping', financeManaged: true, deletedAt: null, items: { some: { kind: 'primary' } } },
    include: { items: { where: { kind: 'primary' }, take: 1 } },
    orderBy: { id: 'desc' },
  });
  if (!tpl) throw new Error('no drop-shipping template order locally');
  const sku = tpl.items[0];
  const merchant = tpl.merchantId;

  const realTx = db.$transaction.bind(db);
  const realOrder = Object.getOwnPropertyDescriptor(db, 'order');
  try {
    await realTx(
      async (tx: Tx) => {
        (db as unknown as { $transaction: unknown }).$transaction = async (fn: (t: Tx) => Promise<unknown>) => fn(tx);
        Object.defineProperty(db, 'order', { value: tx.order, configurable: true });
        Object.defineProperty(db, 'orderFee', { value: tx.orderFee, configurable: true });
        Object.defineProperty(db, 'userFeeWaiver', { value: tx.userFeeWaiver, configurable: true });
        (mutations as unknown as { activity: unknown }).activity = { record: () => undefined, recordCritical: async () => undefined };
        (mutations as unknown as { invalidate: unknown }).invalidate = async () => undefined;
        (creates as unknown as { activity: unknown }).activity = { record: () => undefined, recordCritical: async () => undefined };
        // Redis flag: forced "on" for the grant tests (the row decides), real otherwise.
        const realCache = (waiver as unknown as { cache: unknown }).cache;
        const setFlag = (on: boolean | null): void => {
          (waiver as unknown as { cache: unknown }).cache =
            on === null ? realCache : { getOrLoad: async () => on, del: async () => undefined };
        };
        const row = async (): Promise<{ enabled: number; free_left: number } | undefined> =>
          (
            await tx.$queryRaw<Array<{ enabled: number; free_left: number }>>`
            SELECT enabled, free_left FROM user_fee_waiver WHERE user_id = ${merchant}`
          )[0];
        const setRow = async (enabled: number, left: number): Promise<void> => {
          await tx.$executeRaw`DELETE FROM user_fee_waiver WHERE user_id = ${merchant}`;
          await tx.$executeRaw`INSERT INTO user_fee_waiver (user_id, enabled, free_left, granted) VALUES (${merchant}, ${enabled}, ${left}, ${left})`;
        };

        console.log('\n[1] grant SQL on the real table');
        await setRow(1, 100);
        setFlag(true);
        const g1 = await waiver.grant(tx, merchant, 300);
        check('bulk +300 with 100 left -> 100 free', g1 === 100, String(g1));
        const r1 = await row();
        check('row now left=0, enabled=0', Number(r1?.free_left) === 0 && Number(r1?.enabled) === 0, String(r1 && `${r1.enabled}/${r1.free_left}`));
        check('already broken limit -> 0', (await waiver.grant(tx, merchant, 5)) === 0);
        await setRow(1, 2);
        check('1 of 2 -> 1', (await waiver.grant(tx, merchant, 1)) === 1);
        const r2 = await row();
        check('row left=1 still enabled', Number(r2?.free_left) === 1 && Number(r2?.enabled) === 1, String(r2 && `${r2.enabled}/${r2.free_left}`));
        await tx.$executeRaw`DELETE FROM user_fee_waiver WHERE user_id = ${merchant}`;
        check('no row at all -> 0', (await waiver.grant(tx, merchant, 5)) === 0);

        console.log('\n[2] real OrderCreateService.create x3 with 2 slots (drop_shipping)');
        await setRow(1, 2);
        setFlag(true);
        const base = {
          type: 'drop_shipping' as const,
          merchantId: merchant,
          countryId: tpl.countryId,
          clientName: 'FeeWaiver E2E',
          phoneCode: '20',
        };
        const ids: bigint[] = [];
        for (let i = 0; i < 3; i++) {
          const { id } = await creates.create({ ...base, phone: `10${String(Date.now()).slice(-7)}${i}` }, actor);
          ids.push(BigInt(id));
        }
        const made = await tx.order.findMany({ where: { id: { in: ids } }, orderBy: { id: 'asc' }, select: { id: true, feeFree: true } });
        const flags = made.map((m) => m.feeFree).join();
        check('orders 1,2 fee_free=1 and 3 fee_free=0', flags === 'true,true,false', flags);
        const r3 = await row();
        check('slots used up -> row left=0 enabled=0', Number(r3?.free_left) === 0 && Number(r3?.enabled) === 0, String(r3 && `${r3.enabled}/${r3.free_left}`));
        await tx.$executeRaw`DELETE FROM user_fee_waiver WHERE user_id = ${merchant}`;
        setFlag(null);
        const off0 = await creates.create({ ...base, phone: `10${String(Date.now()).slice(-7)}9` }, actor);
        const off = await tx.order.findUniqueOrThrow({ where: { id: BigInt(off0.id) } });
        check('account OFF (default) -> fee_free=0', off.feeFree === false);

        console.log('\n[3] drop-shipping settlement: paid vs free (with up-sell lines)');
        const run = async (feeFree: boolean, epoch: number) => {
          await tx.orderItem.deleteMany({ where: { orderId: tpl.id } });
          await tx.orderPhaseApplied.deleteMany({ where: { orderId: tpl.id } });
          const mk = (kind: 'primary' | 'up_sell', qty: number, cost: string, price: string | null) =>
            tx.orderItem.create({
              data: {
                orderId: tpl.id,
                merchantKey: tpl.merchantKey,
                skuId: sku.skuId,
                productId: sku.productId,
                kind,
                qty,
                unitCost: D(cost),
                unitPrice: price === null ? null : D(price),
                lineTotal: price === null ? D(0) : D(price).mul(qty),
              },
            });
          await mk('primary', 1, '20', null);
          await mk('up_sell', 2, '5', '16.50');
          const lines = await tx.orderItem.findMany({
            where: { orderId: tpl.id },
            select: { kind: true, qty: true, unitCost: true, unitPrice: true },
          });
          const primaryTotal = D('100');
          const t = rollUp(lines as never, primaryTotal);
          await tx.order.update({
            where: { id: tpl.id },
            data: {
              epoch,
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
              primaryTotal,
              liftTotal: t.liftTotal,
              grandTotal: primaryTotal.add(t.liftTotal),
              primaryCostTotal: t.primaryCostTotal,
              liftCostTotal: t.liftCostTotal,
              freeGiftCost: t.freeGiftCost,
              liftSplitBp: 0,
              feeFree,
            },
          });
          await mutations.transition(tpl.id, 'delivered', actor);
          await mutations.bulkMarkPaid([tpl.id], actor);
          const o = await tx.order.findUniqueOrThrow({ where: { id: tpl.id } });
          const wt = await tx.walletTxn.findFirst({ where: { orderId: tpl.id, epoch, kind: 'order', status: 'approved' } });
          const fees = await tx.orderFee.findMany({ where: { orderId: tpl.id, epoch } });
          const ledgerFees = await tx.orderLedger.findMany({ where: { orderId: tpl.id, epoch, account: 'fees' } });
          return { o, wt, fees, ledgerFees, t };
        };
        const paid = await run(false, 9001);
        console.log(
          `     paid : deliveryFee=${paid.o.deliveryFee} callcenterFee=${paid.o.callcenterFee} feesTotal=${paid.o.feesTotal} order_fees=${paid.fees.length} commission=${paid.wt?.grossSrc}`,
        );
        const free = await run(true, 9002);
        console.log(
          `     free : deliveryFee=${free.o.deliveryFee} callcenterFee=${free.o.callcenterFee} feesTotal=${free.o.feesTotal} order_fees=${free.fees.length} commission=${free.wt?.grossSrc}`,
        );
        check('free: wallet txn created', !!free.wt);
        check('free: no order_fees rows', free.fees.length === 0, String(free.fees.length));
        check('free: no fees ledger rows', free.ledgerFees.length === 0, String(free.ledgerFees.length));
        check('free: delivery/callcenter legs = 0', free.o.deliveryFee.isZero() && free.o.callcenterFee.isZero());
        check('free: feesTotal = 0/null', (free.o.feesTotal ?? D(0)).isZero());
        const liftNet = free.t.liftTotal.sub(free.t.liftCostTotal);
        const expectFree = D(100).sub(free.t.primaryCostTotal).add(liftNet.isNegative() ? D(0) : liftNet);
        check('free: commission = COD - cost + lift (no fee at all)', (free.wt?.grossSrc ?? D(0)).equals(expectFree), `${free.wt?.grossSrc} vs ${expectFree}`);
        check('free commission >= paid commission', (free.wt?.grossSrc ?? D(0)).gte(paid.wt?.grossSrc ?? D(0)));
        const paidCharged = !paid.o.deliveryFee.isZero() || !paid.o.callcenterFee.isZero() || paid.fees.length > 0;
        check('control: the paid run DID charge fees (so the free run proves something)', paidCharged);

        console.log('\n[4] fee-PROFILE order (non drop-shipping): accrual skipped');
        const ptpl = await db.order.findFirst({
          where: { feeProfileId: { not: null }, type: { not: 'drop_shipping' }, deletedAt: null, items: { some: { kind: 'primary' } } },
          orderBy: { id: 'desc' },
        });
        if (!ptpl) {
          console.log('     (no fee-profile order locally - skipped)');
        } else {
          await tx.profileFee.update({
            where: { id: ptpl.feeProfileId as number },
            data: {
              details: {
                call_center: { 'order.confirmed': '12.00', 'order.handling': '5.00' },
                logistic: { 'order.delivered': '8.00', 'order.fulfilled': '6.00' },
              } as Prisma.InputJsonValue,
            },
          });
          const prof = await tx.profileFee.findUniqueOrThrow({ where: { id: ptpl.feeProfileId as number }, select: { details: true } });
          console.log('     profile', ptpl.feeProfileId, 'type', ptpl.type, 'details', JSON.stringify(prof.details));
          const runP = async (feeFree: boolean, epoch: number) => {
            await tx.orderPhaseApplied.deleteMany({ where: { orderId: ptpl.id } });
            await tx.order.update({
              where: { id: ptpl.id },
              data: { epoch, status: 'dip', payment: 'unpaid', financeSettledAt: null, feesTotal: null, feeFree },
            });
            await mutations.transition(ptpl.id, 'delivered', actor);
            const fees = await tx.orderFee.findMany({ where: { orderId: ptpl.id, epoch } });
            const o = await tx.order.findUniqueOrThrow({ where: { id: ptpl.id } });
            return { fees, o };
          };
          const pp = await runP(false, 9101);
          const pf = await runP(true, 9102);
          console.log('     paid: fees', pp.fees.map((f) => f.feeKey + '=' + f.amount).join(',') || 'none', 'feesTotal', String(pp.o.feesTotal));
          check('free profile order: 0 order_fees rows', pf.fees.length === 0, String(pf.fees.length));
          check('control: paid profile order DID accrue fees', pp.fees.length > 0, String(pp.fees.length));
        }

        throw ROLLBACK;
      },
      { timeout: 600_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  } finally {
    if (realOrder) Object.defineProperty(db, 'order', realOrder);
    await app.close();
  }
  console.log(`\n${checks} checks, ${failures} failure(s)`);
  process.exit(failures ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
