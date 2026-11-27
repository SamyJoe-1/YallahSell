/**
 * Primary price: the picker, the add-line path, quantity change, swap and remove
 * must ALL agree. Runs inside ONE rolled-back transaction.
 *   npx ts-node -r tsconfig-paths/register scripts/primary-price-e2e.ts
 *
 * For a DROP-SHIPPING order (public margin profile) and a SERVICES order
 * (merchant 132 — PRIVATE margin profile) it asserts, after every step:
 *   order.primary_total == (what `primaryMap` — the picker's own function — says) × qty
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderItemsService } from '../src/orders/order-items.service';
import { SellPriceService } from '../src/pricing/sell-price.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';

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
  const items = app.get(OrderItemsService);
  const prices = app.get(SellPriceService);
  const mutations = app.get(OrderMutationsService);
  (mutations as unknown as { activity: unknown }).activity = { record: () => undefined, recordCritical: async () => undefined };
  (mutations as unknown as { invalidate: unknown }).invalidate = async () => undefined;

  const realTx = db.$transaction.bind(db);
  const patched = ['order', 'orderItem', 'productSellPrice', 'orderLedger', '$queryRaw', '$executeRaw'] as const;
  const saved = patched.map((k) => [k, Object.getOwnPropertyDescriptor(db, k)] as const);

  // Orders are looked up, not hard-coded: ids drift as orders are deleted and
  // re-created (#34963 / #34965 were once the drop-shipping / services pair and
  // are now logistic). Everything below runs in ONE rolled-back transaction, so
  // borrowing the newest order of each merchant key is safe in any real state.
  const pick = async (merchantKey: bigint): Promise<bigint> => {
    const o = await db.order.findFirst({ where: { merchantKey, deletedAt: null }, orderBy: { id: 'desc' }, select: { id: true } });
    if (!o) throw new Error(`no order with merchant_key ${merchantKey} to borrow`);
    return o.id;
  };
  const scenarios = [
    { label: 'DROP-SHIPPING (public margin profile)', orderId: await pick(0n) },
    { label: 'SERVICES merchant 132 (PRIVATE margin profile)', orderId: await pick(132n) },
  ];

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
        (items as unknown as { activity: unknown }).activity = { record: () => undefined, recordCritical: async () => undefined };

        for (const sc of scenarios) {
          console.log(`\n=== ${sc.label} — order #${sc.orderId} ===`);
          const order = await tx.order.findUniqueOrThrow({ where: { id: sc.orderId } });
          const mk = order.merchantKey;
          // start clean: no lines, no total
          await tx.orderItem.deleteMany({ where: { orderId: order.id } });
          await tx.order.update({ where: { id: order.id }, data: { primaryTotal: D(0), grandTotal: D(0), finalTotal: null, status: 'pending', payment: 'unpaid' } });

          const skus = await tx.productSku.findMany({
            where: { merchantKey: mk, countryId: order.countryId, deletedAt: null, active: true, traderPrice: { not: null }, saleType: mk === 0n ? 'dropshipping' : undefined },
            select: { id: true, traderPrice: true, countryId: true },
            orderBy: { id: 'asc' },
            take: 60,
          });
          // two SKUs the picker actually prices
          const priced: Array<{ id: bigint; unit: Prisma.Decimal; cost: Prisma.Decimal }> = [];
          const pm = await prices.primaryMap(skus.map((s) => ({ id: s.id, traderPrice: s.traderPrice!, countryId: s.countryId })), mk);
          for (const s of skus) {
            const hit = pm.get(s.id);
            if (hit) priced.push({ id: s.id, unit: D(hit.suggested), cost: s.traderPrice! });
            if (priced.length === 2 && !priced[0].unit.equals(priced[1].unit)) break;
            if (priced.length > 2) priced.pop();
          }
          if (priced.length < 2) throw new Error(`need 2 priced SKUs for ${sc.label}, found ${priced.length}`);
          const [A, B] = priced;
          console.log(`  picker prices: A(sku ${A.id}, cost ${A.cost}) = ${A.unit} | B(sku ${B.id}, cost ${B.cost}) = ${B.unit}`);

          const total = async () => (await tx.order.findUniqueOrThrow({ where: { id: order.id } })).primaryTotal;
          const lineOf = async (skuId: bigint) => (await tx.orderItem.findFirstOrThrow({ where: { orderId: order.id, skuId, kind: 'primary' } })).id;

          // 1. add A ×1
          await items.addItem({ orderId: order.id, skuId: A.id, kind: 'primary', qty: 1 }, 1n);
          check('add A×1 → total = picker price(A)', (await total()).equals(A.unit), `${await total()} vs ${A.unit}`);

          // 2. qty A → 2
          await items.updateItem(await lineOf(A.id), { qty: 2 } as never, 1n);
          check('A qty 2 → total = picker price(A) × 2', (await total()).equals(A.unit.mul(2)), `${await total()} vs ${A.unit.mul(2)}`);

          // 3. add B (second primary): total = A×2 + B×1, each at its picker price
          await items.addItem({ orderId: order.id, skuId: B.id, kind: 'primary', qty: 1 }, 1n);
          check('2 primary lines → total = Σ picker price × qty', (await total()).equals(A.unit.mul(2).add(B.unit)), `${await total()} vs ${A.unit.mul(2).add(B.unit)}`);

          // 4. remove A: B alone → B's price (the old bug: B inherited A's total)
          await items.removeItem(await lineOf(A.id), 1n);
          check('swap: remove A → total = picker price(B), NOT A\'s', (await total()).equals(B.unit), `${await total()} vs ${B.unit}`);

          // 5. remove B: no lines → 0
          await items.removeItem(await lineOf(B.id), 1n);
          check('remove last line → total 0', (await total()).isZero(), `${await total()}`);

          // 6. add B again ×3 straight away
          await items.addItem({ orderId: order.id, skuId: B.id, kind: 'primary', qty: 3 }, 1n);
          check('add B×3 → total = picker price(B) × 3', (await total()).equals(B.unit.mul(3)), `${await total()} vs ${B.unit.mul(3)}`);

          // 7. the document the page reads agrees (grand total = primary total)
          const o = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
          check('grand_total follows primary_total', o.grandTotal.equals(o.primaryTotal), `${o.grandTotal} vs ${o.primaryTotal}`);
          const unit = o.primaryTotal.div(3);
          check('unit price on the page (total ÷ qty) = picker price', unit.equals(B.unit), `${unit} vs ${B.unit}`);

          // 8. UP-SELL: the line is priced exactly as the picker offers it.
          const upMap = await prices.upSellMap(mk, [{ id: B.id, traderPrice: B.cost, countryId: order.countryId }]);
          const upOffer = upMap.get(B.id);
          if (upOffer === undefined) {
            console.log('  (up-sell not offered for B on this account — skipped)');
          } else {
            await items.addItem({ orderId: order.id, skuId: B.id, kind: 'up_sell', qty: 1 }, 1n);
            const up = await tx.orderItem.findFirstOrThrow({ where: { orderId: order.id, skuId: B.id, kind: 'up_sell' } });
            const up0 = up;
            if (mk !== 0n) {
              const mpf = await tx.marginProfile.findFirstOrThrow({ where: { merchantKey: mk, countryId: order.countryId } });
              check(`Services up-sell = cost ${B.cost} + auto uplift ${mpf.autoUplift}`, up0.unitPrice !== null && up0.unitPrice.equals(B.cost.add(mpf.autoUplift!)), `${up0.unitPrice}`);
            }
            check(`up-sell line price = picker offer (${upOffer})`, up.unitPrice !== null && up.unitPrice.equals(D(upOffer)), `${up.unitPrice} vs ${upOffer}`);
            const o2 = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
            check('primary total untouched by the up-sell', o2.primaryTotal.equals(B.unit.mul(3)), `${o2.primaryTotal}`);
            check('grand total = primary + up-sell', o2.grandTotal.equals(B.unit.mul(3).add(D(upOffer))), `${o2.grandTotal}`);
            await tx.orderItem.deleteMany({ where: { orderId: order.id, kind: 'up_sell' } });
            await tx.order.update({ where: { id: order.id }, data: { grandTotal: B.unit.mul(3), finalTotal: null } });
          }

          // 9. CONFIRM: the status change must not move the price, and must not refuse a priced order.
          const reason = await tx.reason.findFirst({ select: { id: true } });
          const totalBefore = await total();
          try {
            for (const st of ['processing', 'confirmed']) {
              await mutations.transition(order.id, st as never, 1n, reason?.id ?? null, new Date(Date.now() + 86_400_000));
            }
            const c = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
            check(`CONFIRM: status ${c.status}, total unchanged (${totalBefore})`, c.status === 'confirmed' && c.primaryTotal.equals(totalBefore), `${c.status} ${c.primaryTotal}`);
            check('CONFIRM: unit price still = picker price', c.primaryTotal.div(3).equals(B.unit), `${c.primaryTotal.div(3)} vs ${B.unit}`);
          } catch (e) {
            check('CONFIRM accepted a correctly priced order', false, (e as Error).message);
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
