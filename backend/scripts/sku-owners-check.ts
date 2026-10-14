/**
 * SAME SKU, SEVERAL OWNERS — does every door resolve THAT owner's row?
 *
 *   npx ts-node -r tsconfig-paths/register scripts/sku-owners-check.ts
 *
 * One product, one code per variant, shared by the platform (drop-shipping) and
 * three Services merchants who each carry a DIFFERENT set of variants at a
 * different price and stock:
 *
 *            Black        Blue        White
 *   DS       40  /100     40  /100    —
 *   A        30  / 10     —           —
 *   B        45  / 20     48  / 8     —
 *   C        —            —           60 / 5      (C's White has its OWN code)
 *
 * For every door that turns a code or a pick into an order line — the order
 * form (picker → add item), the bulk importer, and a webhook integration — and
 * for every follow-up (view, edit qty, delete line, status changes, returns) it
 * asserts the line points at the RIGHT owner's row, carries THAT owner's price,
 * and that stock moves on THAT row only.
 *
 * Real services, real DB; only QS's network is switched off. Everything it
 * creates is removed at the end (also on failure).
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { AdminProductService } from '../src/admin/admin.product.service';
import { OrderCreateService } from '../src/orders/order-create.service';
import { OrderItemsService } from '../src/orders/order-items.service';
import { OrderPickerService } from '../src/orders/order-picker.service';
import { OrderImportService } from '../src/orders/order-import.service';
import { OrderIngestService, IntakeRetryable } from '../src/orders/order-ingest.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrdersService } from '../src/orders/orders.service';
import { QsDispatchService } from '../src/qs-integration/qs-dispatch.service';
import { CacheService } from '../src/cache/cache.service';
import { walletOverviewKey } from '../src/wallet/wallet.cache';

const ACTOR = 95n;
const COUNTRY = 1;
const TAG = `OWN${Date.now().toString(36).toUpperCase()}`;
const P = { logistic: 90002, full_operation: 90004 } as const;

let pass = 0;
let fail = 0;
const json = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));
function check(label: string, ok: boolean, detail?: unknown): void {
  if (ok) pass++;
  else fail++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok || detail === undefined ? '' : ' ' + json(detail)}`);
}
async function refuses(label: string, fn: () => Promise<unknown>, re: RegExp): Promise<void> {
  try {
    await fn();
    check(label, false, 'no error');
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e);
    check(label, re.test(m), m);
  }
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const cache = app.get(CacheService);
  const products = app.get(AdminProductService);
  const creates = app.get(OrderCreateService);
  const items = app.get(OrderItemsService);
  const picker = app.get(OrderPickerService);
  const importer = app.get(OrderImportService);
  const ingest = app.get(OrderIngestService);
  const mutations = app.get(OrderMutationsService);
  const orders = app.get(OrdersService);
  const dispatch = app.get(QsDispatchService);
  (dispatch as unknown as { before: unknown }).before = async () => ({ involved: false });
  const qsOn = await dispatch.isActive();

  const orderIds: bigint[] = [];
  let productId = 0;
  const createdIntegrations: string[] = [];
  const createdCustom: number[] = [];

  const merchants = (
    await db.$queryRaw<{ id: bigint }[]>`
      SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
       WHERE r.\`key\` = 'merchant' AND u.deleted_at IS NULL AND u.active = 1 ORDER BY u.id LIMIT 3`
  ).map((m) => m.id.toString());
  if (merchants.length < 3) throw new Error('need 3 live merchants');
  const [A, B, C] = merchants;
  const categoryId = (await db.category.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true } })).id;
  const cityRow = await db.city.findFirstOrThrow({ where: { countryId: COUNTRY }, select: { id: true, nameEn: true } });
  const cityId = cityRow.id;

  const BLK = `${TAG}-BLK`;
  const BLU = `${TAG}-BLU`;
  const WHT = `${TAG}-WHT-C`;
  const variety = (v: string) => ({ varietyKey: `color:${v}`, varietyJson: JSON.stringify({ color: v }) });
  const row = (code: string, v: string, price: string, stock: number, merchant?: string) => ({
    code, ...variety(v), saleType: merchant ? 'wholesale' : 'dropshipping', merchantId: merchant,
    traderPrice: price, stock, virtualStock: stock, active: true,
  });
  const varieties = JSON.stringify([{ key: 'color', type: 'chip', label: { en: 'Color', ar: 'اللون' },
    values: ['black', 'blue', 'white'].map((v) => ({ v, label: { en: v, ar: v } })) }]);

  try {
    // ── setup ───────────────────────────────────────────────────────────────
    console.log('\nsetup — one product, one code per variant, four owners');
    productId = await products.save({
      titleAr: `${TAG} منتج`, titleEn: `${TAG} Product`, titleRu: `${TAG} Product`, categoryId, varieties,
      images: [], availability: true, isDropshipping: true, isWholesale: true, sortOrder: 0,
      offers: [{ countryId: COUNTRY, shipsFromCountryId: COUNTRY, defaultTraderPrice: '40.00', active: true, sortOrder: 0, skus: [
        row(BLK, 'black', '40.00', 100), row(BLU, 'blue', '40.00', 100),
        row(BLK, 'black', '30.00', 10, A),
        row(BLK, 'black', '45.00', 20, B), row(BLU, 'blue', '48.00', 8, B),
        row(WHT, 'white', '60.00', 5, C),
      ] }],
    } as never, ACTOR);
    await db.product.update({ where: { id: productId }, data: { status: 'accepted_admin' } });

    const skuRow = async (code: string, owner: string) => {
      const r = await db.productSku.findFirstOrThrow({
        where: { skuList: { code }, deletedAt: null, ...(owner === 'DS' ? { saleType: 'dropshipping' } : { saleType: 'wholesale', merchantId: BigInt(owner) }) },
        select: { id: true, stock: true, traderPrice: true, merchantKey: true },
      });
      return r;
    };
    const stockOf = async (id: bigint): Promise<number> => (await db.productSku.findUniqueOrThrow({ where: { id }, select: { stock: true } })).stock;
    const rows = {
      dsBlk: await skuRow(BLK, 'DS'), dsBlu: await skuRow(BLU, 'DS'),
      aBlk: await skuRow(BLK, A), bBlk: await skuRow(BLK, B), bBlu: await skuRow(BLU, B), cWht: await skuRow(WHT, C),
    };
    check('6 owner rows exist; the same code BLK is held by DS, A and B as three different rows',
      new Set([rows.dsBlk.id, rows.aBlk.id, rows.bBlk.id]).size === 3, rows);
    const price = (r: { traderPrice: unknown }) => Number(r.traderPrice);
    check('each owner row carries its OWN price', price(rows.dsBlk) === 40 && price(rows.aBlk) === 30 && price(rows.bBlk) === 45 && price(rows.bBlu) === 48 && price(rows.cWht) === 60);

    let seq = 0;
    const newOrder = async (type: 'drop_shipping' | 'logistic' | 'full_operation', merchant: string) => {
      seq++;
      const { id } = await creates.create({
        type, merchantId: BigInt(merchant), countryId: COUNTRY,
        feeProfileId: type === 'drop_shipping' ? undefined : P[type],
        clientName: `${TAG} client ${seq}`, phoneCode: '+966', phone: `5${String(20_000_000 + seq * 7919).slice(-8)}`,
        cityId: BigInt(cityId), address: `Street ${seq}`,
      } as never, ACTOR);
      orderIds.push(BigInt(id));
      return BigInt(id);
    };
    const lines = (orderId: bigint) => db.orderItem.findMany({ where: { orderId }, select: { id: true, skuId: true, qty: true, unitCost: true, kind: true } });

    // ── 1. ORDER FORM: the picker ───────────────────────────────────────────
    console.log('\n1. order form — the picker offers only THIS order\'s owner');
    const oA = await newOrder('full_operation', A);
    const oB = await newOrder('full_operation', B);
    const oC = await newOrder('logistic', C);
    const oD = await newOrder('drop_shipping', A);
    const pick = async (orderId: bigint) =>
      (await picker.search({ orderId, kind: 'primary', search: TAG, limit: 50 } as never)).items.filter((i) => i.code.startsWith(TAG));
    const pA = await pick(oA);
    const pB = await pick(oB);
    const pC = await pick(oC);
    const pD = await pick(oD);
    const ids = (l: Array<{ skuId: string }>) => l.map((i) => BigInt(i.skuId)).sort();
    check("A's order offers exactly A's rows (BLK only)", json(ids(pA)) === json([rows.aBlk.id]), pA.map((i) => i.code));
    check("B's order offers exactly B's rows (BLK + BLU)", json(ids(pB)) === json([rows.bBlk.id, rows.bBlu.id].sort()), pB.map((i) => i.code));
    check("C's order offers exactly C's row (White)", json(ids(pC)) === json([rows.cWht.id]), pC.map((i) => i.code));
    check("a drop-shipping order (even for merchant A) offers the PLATFORM rows only", json(ids(pD)) === json([rows.dsBlk.id, rows.dsBlu.id].sort()), pD.map((i) => i.code));

    // ── 2. ORDER FORM: add item ─────────────────────────────────────────────
    console.log('\n2. order form — add / edit / delete a line');
    await items.addItem({ orderId: oA, skuId: rows.aBlk.id, kind: 'primary' as never, qty: 3 }, ACTOR);
    await items.addItem({ orderId: oB, skuId: rows.bBlk.id, kind: 'primary' as never, qty: 2 }, ACTOR);
    await items.addItem({ orderId: oB, skuId: rows.bBlu.id, kind: 'primary' as never, qty: 1 }, ACTOR);
    await items.addItem({ orderId: oC, skuId: rows.cWht.id, kind: 'primary' as never, qty: 2 }, ACTOR);
    await items.addItem({ orderId: oD, skuId: rows.dsBlk.id, kind: 'primary' as never, qty: 4 }, ACTOR);
    const lA = await lines(oA);
    const lB = await lines(oB);
    check("A's line = A's BLK row, A's price 30", lA.length === 1 && lA[0].skuId === rows.aBlk.id && Number(lA[0].unitCost) === 30, lA);
    check("B's lines = B's BLK (45) and B's BLU (48), not DS/A", lB.length === 2 && lB.some((l) => l.skuId === rows.bBlk.id && Number(l.unitCost) === 45) && lB.some((l) => l.skuId === rows.bBlu.id && Number(l.unitCost) === 48), lB);
    const lD = await lines(oD);
    check("DS order of merchant A = the PLATFORM BLK row at 40", lD[0].skuId === rows.dsBlk.id && Number(lD[0].unitCost) === 40, lD);
    await refuses("A cannot add B's BLK row (same code, other owner)", () => items.addItem({ orderId: oA, skuId: rows.bBlk.id, kind: 'primary' as never, qty: 1 }, ACTOR), /different stock pool|cannot be added/);
    await refuses("A's Services order cannot take the platform's BLK row", () => items.addItem({ orderId: oA, skuId: rows.dsBlk.id, kind: 'primary' as never, qty: 1 }, ACTOR), /different stock pool|cannot be added/);
    await refuses("a DS order cannot take a merchant's row", () => items.addItem({ orderId: oD, skuId: rows.aBlk.id, kind: 'primary' as never, qty: 1 }, ACTOR), /different stock pool|cannot be added/);
    await items.updateItem(lB.find((l) => l.skuId === rows.bBlu.id)!.id, { qty: 3 }, ACTOR);
    const lB2 = await lines(oB);
    check("edit qty touches only that line (B's BLU 1 → 3), B's BLK untouched", lB2.find((l) => l.skuId === rows.bBlu.id)!.qty === 3 && lB2.find((l) => l.skuId === rows.bBlk.id)!.qty === 2, lB2);
    const oScratch = await newOrder('full_operation', B);
    await items.addItem({ orderId: oScratch, skuId: rows.bBlk.id, kind: 'primary' as never, qty: 1 }, ACTOR);
    await items.removeItem((await lines(oScratch))[0].id, ACTOR);
    check('delete a line removes just that line', (await lines(oScratch)).length === 0);

    // ── 3. VIEW the order ───────────────────────────────────────────────────
    console.log('\n3. view the full order — reads the line\'s own row, not "a SKU with that code"');
    const viewer = { id: ACTOR, canViewAll: true };
    type Det = { order: { items: Array<{ skuId: bigint | string; unitCost: unknown; sku?: { skuList?: { code: string } } }> } };
    const dB = (await orders.detail(viewer, oB)) as unknown as Det;
    const seen = dB.order.items.map((i) => String(i.skuId)).sort();
    check("B's order detail lists exactly B's two row ids", json(seen) === json([rows.bBlk.id.toString(), rows.bBlu.id.toString()].sort()), seen);
    check("…each joined through ITS OWN sku_id (code shown, and the owner's price 45 / 48)", dB.order.items.every((i) => i.sku?.skuList?.code) && dB.order.items.map((i) => Number(i.unitCost)).sort().join() === '45,48', dB.order.items.map((i) => [i.sku?.skuList?.code, Number(i.unitCost)]));
    const dA = (await orders.detail(viewer, oA)) as unknown as Det;
    check("A's order detail shows A's row (price 30) even though DS and B hold the same code", dA.order.items.length === 1 && String(dA.order.items[0].skuId) === rows.aBlk.id.toString() && Number(dA.order.items[0].unitCost) === 30, dA.order.items);

    // ── 4. BULK IMPORT ──────────────────────────────────────────────────────
    console.log('\n4. bulk import — the code is resolved inside the importing owner\'s pool');
    const importFor = async (type: 'drop_shipping' | 'logistic' | 'full_operation', merchant: string, sku: string, qty: number, tag: string) => {
      seq++;
      const scope = { type, countryId: COUNTRY, merchantId: BigInt(merchant), feeProfileId: type === 'drop_shipping' ? null : P[type] };
      const r = await importer.importChunk(scope as never, [{
        key: `x:${seq}`,
        rows: [{ row: 1, product: sku, name: `${TAG} import ${tag}`, mobile: `05${String(30_000_000 + seq * 7919).slice(-8)}`, address: `Imp ${seq}`, quantity: String(qty), codAmount: '100', city: null, area: null }],
      }] as never, [], ACTOR);
      const oc = r.outcomes[0];
      if (oc.ok && oc.orderId) orderIds.push(BigInt(oc.orderId));
      return oc;
    };
    const iA = await importFor('full_operation', A, BLK, 2, 'A-BLK');
    const iB = await importFor('full_operation', B, BLK, 2, 'B-BLK');
    const iD = await importFor('drop_shipping', A, BLK, 2, 'DS-BLK');
    check('all three imports of the SAME code succeeded', iA.ok && iB.ok && iD.ok, [iA, iB, iD].map((o) => o.message));
    const lines2 = async (oc: { orderId: string | null }) => (oc.orderId ? lines(BigInt(oc.orderId)) : []);
    const [liA, liB, liD] = [await lines2(iA), await lines2(iB), await lines2(iD)];
    check("A's import → A's BLK row at 30", liA[0]?.skuId === rows.aBlk.id && Number(liA[0].unitCost) === 30, liA);
    check("B's import → B's BLK row at 45", liB[0]?.skuId === rows.bBlk.id && Number(liB[0].unitCost) === 45, liB);
    check("DS import → the platform's BLK row at 40", liD[0]?.skuId === rows.dsBlk.id && Number(liD[0].unitCost) === 40, liD);
    const iAx = await importFor('full_operation', A, BLU, 1, 'A-BLU');
    check("A importing BLU (A does not carry it; DS and B do) is REFUSED, not given someone else's row", !iAx.ok, iAx);
    const iCx = await importFor('logistic', C, BLK, 1, 'C-BLK');
    check("C importing BLK (C does not carry it) is REFUSED", !iCx.ok, iCx);

    // ── 5. INTEGRATION (webhook) ────────────────────────────────────────────
    console.log('\n5. integration — a webhook order resolves in the connection owner\'s pool');
    const doc = { Name: 'name', Phone: 'phone', City: 'city', Address: 'address', 'COD Amount': 'cod', Reference: 'ref', Products: { SKU: 'sku', Pieces: 'qty' } };
    const mkIntegration = async (merchant: string, n: number): Promise<string> => {
      const intId = `${TAG}`.slice(-4) + String(n).padStart(3, '0');
      const cust = await db.integrationCustom.create({ data: { userId: BigInt(merchant), platformName: `${TAG}-${n}`, document: doc }, select: { id: true } });
      createdCustom.push(cust.id);
      await db.integration.create({ data: {
        id: intId, userId: BigInt(merchant), countryId: COUNTRY, type: 'custom', market: 'wholesale',
        feeProfileId: P.full_operation, status: true, verifiedAt: new Date(), customId: cust.id,
      } as never });
      createdIntegrations.push(intId);
      return intId;
    };
    const intA = await mkIntegration(A, 1);
    const intB = await mkIntegration(B, 2);
    let jobSeq = 0;
    const hook = async (integrationId: string, sku: string, qty: number) => {
      jobSeq++;
      const raw = JSON.stringify({ name: `${TAG} hook ${jobSeq}`, phone: `05${String(40_000_000 + jobSeq * 7919).slice(-8)}`, address: 'Hook street', city: cityRow.nameEn, cod: '120', ref: `${TAG}-${jobSeq}`, products: [{ sku, qty }] });
      // The service stamps the queue row in the same transaction as the order, so
      // the row must really exist — exactly as it does when the consumer runs it.
      const job = await db.integrationIntakeJob.create({
        data: { integrationId, source: 'custom', eventId: `${TAG}-${jobSeq}`, rawPayload: raw, status: 'pending' } as never,
        select: { id: true },
      });
      return ingest.run({ id: job.id, integrationId, source: 'custom', rawPayload: raw, headersJson: {} } as never);
    };
    const hA = await hook(intA, BLK, 2);
    const hB = await hook(intB, BLK, 2);
    orderIds.push(BigInt(hA.orderId), BigInt(hB.orderId));
    const lhA = await lines(BigInt(hA.orderId));
    const lhB = await lines(BigInt(hB.orderId));
    check("A's webhook (code BLK) → A's row at 30, not DS/B", lhA[0]?.skuId === rows.aBlk.id && Number(lhA[0].unitCost) === 30, lhA);
    check("B's webhook (same code BLK) → B's row at 45", lhB[0]?.skuId === rows.bBlk.id && Number(lhB[0].unitCost) === 45, lhB);
    await refuses("A's webhook for BLU (A does not carry it) is refused as 'not found', never given B's or DS's row",
      () => hook(intA, BLU, 1), /not found in the wholesale catalogue/);
    try { await hook(intA, BLU, 1); } catch (e) { check('…and it is RETRYABLE (fixes itself once A is given BLU)', e instanceof IntakeRetryable); }

    // ── 6. STATUS CHANGES move stock on THAT row only ───────────────────────
    console.log('\n6. status changes — stock moves on the order line\'s own row');
    const before = {
      dsBlk: await stockOf(rows.dsBlk.id), aBlk: await stockOf(rows.aBlk.id), bBlk: await stockOf(rows.bBlk.id), bBlu: await stockOf(rows.bBlu.id), cWht: await stockOf(rows.cWht.id),
    };
    const ship = (qsOn ? ['processing', 'confirmed', 'wfd', 'dip'] : ['processing', 'confirmed', 'wfd']) as never[];
    for (const to of ship) await mutations.transition(oB, to, ACTOR);
    const afterB = { dsBlk: await stockOf(rows.dsBlk.id), aBlk: await stockOf(rows.aBlk.id), bBlk: await stockOf(rows.bBlk.id), bBlu: await stockOf(rows.bBlu.id) };
    check("B's order (BLK×2, BLU×3) takes 2 from B's BLK and 3 from B's BLU", afterB.bBlk === before.bBlk - 2 && afterB.bBlu === before.bBlu - 3, { before, afterB });
    check("…and NOTHING from DS's or A's row with the same code", afterB.dsBlk === before.dsBlk && afterB.aBlk === before.aBlk, { before, afterB });
    for (const to of ['returned'] as never[]) {
      if (!qsOn) await mutations.transition(oB, 'dip' as never, ACTOR);
      await mutations.transition(oB, to, ACTOR);
    }
    check("returned: B's units go back to B's rows", (await stockOf(rows.bBlk.id)) === before.bBlk && (await stockOf(rows.bBlu.id)) === before.bBlu);
    for (const to of ship) await mutations.transition(oA, to, ACTOR);
    check("A's order takes 3 from A's BLK (10 → 7), DS and B untouched", (await stockOf(rows.aBlk.id)) === before.aBlk - 3 && (await stockOf(rows.dsBlk.id)) === before.dsBlk && (await stockOf(rows.bBlk.id)) === before.bBlk);
    // the physical SKU stays consistent
    const lists = await db.$queryRaw<{ code: string; total: number; rows_: bigint; }[]>`
      SELECT l.code, l.stock total, (SELECT SUM(s.stock) FROM product_skus s WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL) rows_
        FROM sku_list l WHERE l.code LIKE ${TAG + '%'}`;
    check('every physical SKU total still equals the sum of its owners (nothing unallocated by orders)', lists.every((l) => Number(l.total) === Number(l.rows_)), lists);

    // ── 7. PRODUCT edit / delete never reach another owner's row ────────────
    console.log('\n7. product edit / delete');
    const bBefore = await db.productSku.findUniqueOrThrow({ where: { id: rows.bBlk.id }, select: { stock: true, traderPrice: true, active: true } });
    await products.setRowStock({ skuId: rows.aBlk.id.toString(), stock: (await stockOf(rows.aBlk.id)) + 5, expectedStock: await stockOf(rows.aBlk.id), confirmExcess: true }, ACTOR);
    const bAfter = await db.productSku.findUniqueOrThrow({ where: { id: rows.bBlk.id }, select: { stock: true, traderPrice: true, active: true } });
    check("editing A's stock leaves B's BLK row (same code) untouched", json(bBefore) === json(bAfter));
    await db.productSku.update({ where: { id: rows.aBlk.id }, data: { active: false } });
    const oA2 = await newOrder('full_operation', A);
    await refuses("a retired owner row (A's BLK) can no longer be added to an order", () => items.addItem({ orderId: oA2, skuId: rows.aBlk.id, kind: 'primary' as never, qty: 1 }, ACTOR), /not found/);
    const pB2 = await pick(oB);
    check("…while B's BLK (same code, active) is still offered to B", pB2.some((i) => BigInt(i.skuId) === rows.bBlk.id));
    await db.productSku.update({ where: { id: rows.aBlk.id }, data: { active: true } });
    check("the order that already holds A's BLK still shows it after A's row was retired and restored", (await lines(oA)).some((l) => l.skuId === rows.aBlk.id));
  } finally {
    console.log('\ncleanup');
    for (const id of orderIds) {
      try {
        const net = await db.$queryRaw<{ n: bigint | null }[]>`SELECT SUM(qty) n FROM order_stock_moves WHERE order_id = ${id}`;
        const held = Number(net[0]?.n ?? 0);
        const users = await db.$queryRaw<{ user_id: bigint }[]>`SELECT DISTINCT user_id FROM wallet_txn WHERE order_id = ${id}`;
        await db.$transaction(async (tx) => {
          if (held !== 0) {
            // units this test order still holds go back through the same rows + totals
            const mv = await tx.$queryRaw<{ sku_id: bigint; q: bigint }[]>`SELECT sku_id, SUM(qty) q FROM order_stock_moves WHERE order_id = ${id} GROUP BY sku_id HAVING SUM(qty) <> 0`;
            for (const m of mv) {
              await tx.$executeRaw`UPDATE product_skus s JOIN sku_list l ON l.id = s.sku_list_id SET s.stock = s.stock - ${Number(m.q)}, l.stock = l.stock - ${Number(m.q)} WHERE s.id = ${m.sku_id}`;
            }
          }
          for (const t of ['wallet_txn', 'order_fees', 'order_ledger', 'order_phase_applied', 'order_stock_moves', 'order_contacts', 'order_items']) {
            await tx.$executeRawUnsafe(`DELETE FROM \`${t}\` WHERE order_id = ?`, id);
          }
          await tx.$executeRaw`DELETE FROM integration_intake_job WHERE order_id = ${id}`.catch(() => undefined);
          await tx.$executeRaw`DELETE FROM orders WHERE id = ${id}`;
        });
        for (const u of users) await cache.del(walletOverviewKey(BigInt(u.user_id)));
      } catch (e) {
        console.log(`  order ${id}: ${(e as Error).message.split('\n').pop()}`);
      }
    }
    for (const i of createdIntegrations) {
      await db.$executeRaw`DELETE FROM integration_intake_job WHERE integration_id = ${i}`.catch(() => undefined);
      await db.$executeRaw`DELETE FROM integrations WHERE id = ${i}`.catch((e: Error) => console.log('  integration:', e.message.split('\n').pop()));
    }
    for (const c of createdCustom) await db.$executeRaw`DELETE FROM integration_custom WHERE id = ${c}`.catch(() => undefined);
    if (productId) await db.$executeRaw`DELETE FROM products WHERE id = ${productId}`.catch((e: Error) => console.log('  product:', e.message.split('\n').pop()));
    const left = await db.skuList.count({ where: { code: { startsWith: TAG } } });
    console.log(`  leftover test SKUs: ${left}`);
    await app.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
