/**
 * Wallet Fees / Commission reconciliation: END-TO-END through the real services,
 * inside ONE transaction that is ROLLED BACK. No money moves, nothing is left.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/wallet-fees-e2e.ts
 *
 * Takes a real drop-shipping order as a template, then for every combination of
 *   - basket      (plain / up-sell / up+cross-sell / free gift / gift bigger than lift)
 *   - fee profile (no up/cross-sell fee / 0 / 3.50 / 11.50 / 500 per unit)
 *   - row age     (NEW order, and an OLD one carrying the removed lift_split_bp = 5000,
 *                  which settle() must ignore)
 * it delivers the order through OrderMutationsService.transition, marks it paid,
 * and checks the invariant the wallet page is built on:
 *
 *      COD - Fees  =  Commission credited   (Fees = fees + operation fees + product cost)
 *
 * plus an independent recomputation of the expected commission from the basket and
 * the profile, so a bug that moved BOTH sides would still be caught.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrderApplyService } from '../src/orders/order-apply.service';
import { WalletService } from '../src/wallet/wallet.service';
import { rollUp } from '../src/orders/order-money';

type Tx = Prisma.TransactionClient;
const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);
const ROLLBACK = new Error('rollback (expected)');
let failures = 0;
let checks = 0;
function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  if (!ok) {
    failures += 1;
    console.log(`  FAIL  ${label}${detail ? ` : ${detail}` : ''}`);
  }
}

interface Basket {
  name: string;
  primary: { price: string; cost: string };
  up?: { qty: number; price: string; cost: string };
  cross?: { qty: number; price: string; cost: string };
  gift?: { qty: number; cost: string };
}
const BASKETS: Basket[] = [
  { name: 'plain', primary: { price: '100', cost: '20' } },
  { name: 'upsell x2', primary: { price: '64.99', cost: '10.01' }, up: { qty: 2, price: '16.50', cost: '5' } },
  {
    name: 'up x2 + cross x1',
    primary: { price: '104', cost: '10' },
    up: { qty: 2, price: '16.50', cost: '5' },
    cross: { qty: 1, price: '33.01', cost: '10.01' },
  },
  { name: 'upsell + free gift', primary: { price: '80', cost: '20' }, up: { qty: 1, price: '40', cost: '10' }, gift: { qty: 1, cost: '8' } },
  { name: 'gift bigger than lift', primary: { price: '80', cost: '20' }, up: { qty: 1, price: '12', cost: '10' }, gift: { qty: 1, cost: '30' } },
];
// per-unit up/cross-sell rate on the drop-shipping profile; null = key absent
const RATES: (string | null)[] = [null, '0', '3.50', '11.50', '500'];

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const mutations = app.get(OrderMutationsService);
  const apply = app.get(OrderApplyService);
  const wallet = app.get(WalletService);
  const actor = 1n;

  const tpl = await db.order.findFirst({
    where: { type: 'drop_shipping', financeManaged: true, deletedAt: null, financeSettledAt: null, items: { some: { kind: 'primary' } } },
    include: { items: { where: { kind: 'primary' }, take: 1 } },
    orderBy: { id: 'desc' },
  });
  if (!tpl) throw new Error('no drop-shipping template order locally');
  const sku = tpl.items[0];

  const realTx = db.$transaction.bind(db);
  const patched = ['order', 'orderFee', 'orderItem', 'orderLedger', 'orderPhaseApplied', 'orderStockMove', 'walletTxn', 'walletRollup', '$queryRaw', '$executeRaw'] as const;
  const saved = patched.map((k) => [k, Object.getOwnPropertyDescriptor(db, k)] as const);
  let scenarios = 0;
  try {
    await realTx(
      async (tx: Tx) => {
        (db as unknown as { $transaction: unknown }).$transaction = async (fn: (t: Tx) => Promise<unknown>) => fn(tx);
        // EVERY delegate the services touch must read/write through the ONE rolled-back
        // transaction. A delegate left on the pool opens a second connection that waits
        // (1205) on rows this transaction holds — the script then hangs until killed.
        for (const k of patched) {
          const v = (tx as never)[k];
          Object.defineProperty(db, k, {
            value: typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(tx) : v,
            configurable: true,
          });
        }
        (mutations as unknown as { activity: unknown }).activity = { record: () => undefined, recordCritical: async () => undefined };
        (mutations as unknown as { invalidate: unknown }).invalidate = async () => undefined;

        // The profile that prices this order's per-unit fee.
        const profId = await (
          apply as unknown as { unitFeeProfileId: (t: Tx, o: unknown) => Promise<number | null> }
        ).unitFeeProfileId(tx, { ...tpl });
        if (profId === null) throw new Error('no dropshipping profile resolves for the template order');
        const prof = await tx.profileFee.findUniqueOrThrow({ where: { id: profId } });
        const baseDetails = (prof.details ?? {}) as Record<string, Record<string, string>>;

        for (const basket of BASKETS) {
          for (const rate of RATES) {
            for (const variant of ['new', 'old-bp', 'delivered-before-fee-rule'] as const) {
              const legacy = variant === 'old-bp';
              scenarios += 1;
              const tag = `[${basket.name} | rate ${rate ?? 'absent'} | ${variant}]`;
              const cc = { ...(baseDetails.call_center ?? {}) };
              delete cc['order.upsell'];
              delete cc['order.crosssell'];
              if (rate !== null) {
                cc['order.upsell'] = rate;
                cc['order.crosssell'] = rate;
              }
              await tx.profileFee.update({
                where: { id: profId },
                data: { details: { ...baseDetails, call_center: cc } as Prisma.InputJsonValue },
              });

              const epoch = 2000 + scenarios;
              await tx.orderItem.deleteMany({ where: { orderId: tpl.id } });
              await tx.orderPhaseApplied.deleteMany({ where: { orderId: tpl.id } });
              const mk = (
                kind: 'primary' | 'up_sell' | 'cross_sell' | 'free_gift',
                qty: number,
                cost: string,
                price: string | null,
              ) =>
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
              await mk('primary', 1, basket.primary.cost, null);
              if (basket.up) await mk('up_sell', basket.up.qty, basket.up.cost, basket.up.price);
              if (basket.cross) await mk('cross_sell', basket.cross.qty, basket.cross.cost, basket.cross.price);
              if (basket.gift) await mk('free_gift', basket.gift.qty, basket.gift.cost, '0');
              const lines = await tx.orderItem.findMany({
                where: { orderId: tpl.id },
                select: { kind: true, qty: true, unitCost: true, unitPrice: true },
              });
              const primaryTotal = D(basket.primary.price);
              const totals = rollUp(lines as never, primaryTotal);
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
                  liftTotal: totals.liftTotal,
                  grandTotal: primaryTotal.add(totals.liftTotal),
                  primaryCostTotal: totals.primaryCostTotal,
                  liftCostTotal: totals.liftCostTotal,
                  freeGiftCost: totals.freeGiftCost,
                  liftSplitBp: legacy ? 5000 : 0,
                },
              });

              try {
                await mutations.transition(tpl.id, 'delivered', actor);
                // An order delivered BEFORE the up/cross-sell fee rule existed has no fee rows.
                if (variant === 'delivered-before-fee-rule') await tx.orderFee.deleteMany({ where: { orderId: tpl.id, epoch } });
                await mutations.bulkMarkPaid([tpl.id], actor);
              } catch (e) {
                check(`${tag} delivers + settles`, false, e instanceof Error ? e.message : String(e));
                continue;
              }
              const o = await tx.order.findUniqueOrThrow({ where: { id: tpl.id } });
              const t = await tx.walletTxn.findFirst({ where: { orderId: tpl.id, epoch, kind: 'order', status: 'approved' } });
              if (!t) {
                check(`${tag} wallet txn exists`, false, `status=${o.status} payment=${o.payment} settled=${String(o.financeSettledAt)}`);
                continue;
              }

              const units = (basket.up?.qty ?? 0) + (basket.cross?.qty ?? 0);
              const fee = rate === null ? D(0) : D(rate).mul(units);
              const liftProfit = totals.liftTotal.sub(totals.liftCostTotal);
              const liftRaw = liftProfit.sub(totals.freeGiftCost);
              const liftNet = liftRaw.isNegative() ? D(0) : liftRaw;
              const ops = o.deliveryFee.add(o.callcenterFee);
              const expected = primaryTotal.sub(totals.primaryCostTotal).sub(ops).add(liftNet).sub(fee);

              if (process.env.SHOW && (tag.includes('rate 11.50') || tag.includes('bigger'))) {
                console.log(
                  `${tag} COD ${o.grandTotal} cost ${o.primaryCostTotal}+${o.liftCostTotal}+${o.freeGiftCost} ops ${ops} fees_total ${String(o.feesTotal)} company ${String(o.companyLiftNet)} => commission ${String(t.grossSrc)} (expected ${expected})`,
                );
              }
              check(`${tag} no company lift share`, (o.companyLiftNet ?? D(0)).isZero(), `company_lift_net=${String(o.companyLiftNet)}`);
              check(`${tag} fees_total = up/cross fee`, (o.feesTotal ?? D(0)).equals(fee), `${String(o.feesTotal)} vs ${fee}`);
              check(`${tag} commission = independent expectation`, (t.grossSrc ?? D(0)).equals(expected), `${String(t.grossSrc)} vs ${expected}`);

              const money = await (
                wallet as unknown as { orderMoneyFor: (r: unknown[]) => Promise<Map<string, { cod: string; fees: string }>> }
              ).orderMoneyFor([t]);
              const m = money.get(tpl.id.toString());
              const feesShown = D(m?.fees ?? 0);
              const gap = D(m?.cod ?? 0).sub(feesShown).sub(t.grossSrc ?? D(0));
              // The ONLY legitimate difference: free-gift cost the lift could not cover
              // (the company absorbs it, so the commission is higher than COD - Fees).
              const overflow = liftRaw.isNegative() ? liftRaw.abs() : D(0);
              // Export sheet: Product Cost + Delivery + RTO + every fee column (+ Other)
              // must add up to the Total Fees column, order by order.
              const parts = await wallet.feesByRow([{ orderId: tpl.id.toString(), epoch }]);
              const po = parts.orders.get(tpl.id.toString());
              let sheet = (po?.cost ?? D(0)).add(po?.company ?? D(0)).add(po?.delivery ?? D(0)).add(po?.rto ?? D(0));
              for (const amt of parts.fees.get(`${tpl.id}:${epoch}`)?.values() ?? []) sheet = sheet.add(amt);
              check(`${tag} export: Product Cost + fees = Total Fees`, sheet.equals(feesShown), `${sheet} vs ${feesShown}`);
              check(
                `${tag} COD - Fees = Commission`,
                gap.isZero() || gap.equals(overflow.negated()),
                `COD ${m?.cod} - fees ${feesShown} = ${D(m?.cod ?? 0).sub(feesShown)} vs commission ${String(t.grossSrc)} (gap ${gap}, gift overflow ${overflow})`,
              );
            }
          }
        }
        throw ROLLBACK;
      },
      { timeout: 600_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  } finally {
    (db as unknown as { $transaction: unknown }).$transaction = realTx;
    for (const [k, d] of saved) if (d) Object.defineProperty(db, k, d);
    await app.close();
  }
  console.log(`\n${scenarios} scenarios, ${checks} checks, ${failures} failure(s)`);
  process.exit(failures ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
