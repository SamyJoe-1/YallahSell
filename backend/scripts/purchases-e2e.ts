/**
 * 145 "Order Purchases": END-TO-END CHECK through the real Nest services.
 *
 * It COMMITS real rows (concurrency cannot be tested inside one rolled-back
 * transaction), so it refuses any database whose name does not end in `_test`.
 *
 *   DATABASE_URL=mysql://…/something_test npx ts-node -r tsconfig-paths/register scripts/purchases-e2e.ts [a|b|c]
 *
 * `a` = suppliers to resets, `b` = harder stock cases to hidden information, `c` =
 * what counts, what is locked, what a change does to the money. Each part makes
 * its own rows, so they can run at the same time. Default: all.
 */
import './test-redis';
import { NestFactory } from '@nestjs/core';
import { AdminExportService } from '../src/admin/admin.export.service';
import { AppModule } from '../src/app.module';
import { CacheService } from '../src/cache/cache.service';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import type { Paper } from '../src/purchases/paper/paper';
import { PurchasePapers } from '../src/purchases/paper/purchase-papers';
import { PurchaseBulkService } from '../src/purchases/purchase-bulk.service';
import { PurchaseExportService } from '../src/purchases/purchase-export.service';
import { PurchaseOrdersService } from '../src/purchases/purchase-orders.service';
import { PurchaseOrdersWriteService } from '../src/purchases/purchase-orders-write.service';
import { PurchasePaymentsService } from '../src/purchases/purchase-payments.service';
import { PurchaseProductsService } from '../src/purchases/purchase-products.service';
import { PurchaseReceivingService } from '../src/purchases/purchase-receiving.service';
import { PurchaseReportsService } from '../src/purchases/purchase-reports.service';
import { PurchaseStockService } from '../src/purchases/purchase-stock.service';
import { PurchaseSuppliersService } from '../src/purchases/purchase-suppliers.service';
import type { PurchaseCaps } from '../src/purchases/purchases.access';
import type { PurchaseOrdersArgs } from '../src/purchases/purchases.inputs';
import { StockReportService } from '../src/stock-report/stock-report.service';

const t0 = Date.now();
const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`.padStart(6);
let failures = 0;
let passed = 0;
function check(label: string, got: unknown, want: unknown): void {
  const text = (v: unknown): string =>
    JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? x.toString() : x));
  if (text(got) === text(want)) {
    passed += 1;
    console.log(`  ok    ${at()}  ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}\n          got  ${text(got)}\n          want ${text(want)}`);
  }
}
async function refused(label: string, run: () => Promise<unknown>, part: string): Promise<void> {
  try {
    await run();
    check(label, 'accepted', 'refused');
  } catch (e) {
    const m = (e as Error).message;
    check(label, m.includes(part) ? 'refused' : m, 'refused');
  }
}

async function main(): Promise<void> {
  const name = new URL(process.env.DATABASE_URL ?? 'mysql://none/none').pathname.slice(1);
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to run on "${name}": use a throwaway database ending in _test.`);
  }
  const part = process.argv[2];
  // `create` + `init`, not a bare context: this also builds the GraphQL schema.
  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  await app.init();
  const db = app.get(CatalogPrismaService);
  const cache = app.get(CacheService);
  const suppliers = app.get(PurchaseSuppliersService);
  const products = app.get(PurchaseProductsService);
  const orders = app.get(PurchaseOrdersService);
  const write = app.get(PurchaseOrdersWriteService);
  const payments = app.get(PurchasePaymentsService);
  const receiving = app.get(PurchaseReceivingService);
  const stock = app.get(PurchaseStockService);
  const reports = app.get(PurchaseReportsService);
  const bulk = app.get(PurchaseBulkService);
  const exportsSvc = app.get(PurchaseExportService);
  const jobs = app.get(AdminExportService);
  const papers = app.get(PurchasePapers);
  const stockReport = app.get(StockReportService);

  const tag = `${Date.now().toString(36)}${part ?? ''}`;
  const all: PurchaseCaps = { contact: true, costs: true, payments: true, pii: true };
  const none: PurchaseCaps = { contact: false, costs: false, payments: false, pii: false };
  const actor = 1n;
  let n = 0;
  const key = (): string => `k-${tag}-${(n += 1)}`;
  const list = (over: object = {}): never =>
    ({ page: 1, perPage: 200, datePreset: 'all', dir: 'desc', ...over }) as never;

  // ── Fixtures ───────────────────────────────────────────────────────────────
  const user = async (id: bigint, username: string): Promise<void> => {
    await db.users.upsert({
      where: { id },
      create: { id, first_name: username, last_name: 'T', username, email: `${username}@example.test`, updated_at: new Date() } as never,
      update: {},
    });
  };
  // Both halves write these same rows, so a lost race is fine.
  await user(1n, 'e2estaff').catch(() => undefined);
  await user(900n, 'marketer900').catch(() => undefined);
  await user(901n, 'ours901').catch(() => undefined);
  await db.app_settings.upsert({
    where: { key: 'yallahsell_merchant_ids' },
    create: { key: 'yallahsell_merchant_ids', value: '["901"]', updated_at: new Date() } as never,
    update: { value: '["901"]' },
  }).catch(() => undefined);
  await cache.del('cfg:yallahsell-merchants');
  const adminRole = await db.roles.findFirstOrThrow({ where: { name: 'Super Admin' } }).catch(() => null);
  if (adminRole) {
    await db.user_roles
      .create({ data: { user_id: 1n, role_id: adminRole.id } as never })
      .catch(() => undefined);
  }
  const SA = await db.country.findFirstOrThrow({ where: { code: 'SA' } });
  const KW = await db.country.findFirstOrThrow({ where: { code: 'KW' } });
  const AE = await db.country.findFirstOrThrow({ where: { code: 'AE' } });
  await db.country.update({ where: { id: AE.id }, data: { exchangeRate: '3.6725' } });
  const cat = await db.category.create({ data: { nameAr: 'c', nameEn: `cat ${tag}`, nameRu: 'c', slug: `c-${tag}` } });
  const product = async (over: object = {}): Promise<number> => {
    n += 1;
    const t = `Item ${tag} ${n}`;
    return (
      await db.product.create({
        data: { titleAr: t, titleEn: t, titleRu: t, slug: `p-${tag}-${n}`, categoryId: cat.id, status: 'accepted_admin', ...over } as never,
      })
    ).id;
  };
  interface Sku { id: bigint; list: bigint; productId: number; code: string }
  const sku = async (productId: number, units: number, merchant: bigint | null = null, shared?: Sku): Promise<Sku> => {
    n += 1;
    await db.productCountryOffer.upsert({
      where: { productId_countryId: { productId, countryId: SA.id } } as never,
      create: { productId, countryId: SA.id, shipsFromCountryId: SA.id },
      update: {},
    });
    const code = shared?.code ?? `${tag}-${n}`;
    const listId =
      shared?.list ??
      (await db.skuList.create({ data: { countryId: SA.id, code, productId, stock: 0 } })).id;
    const s = await db.productSku.create({
      data: {
        productId, countryId: SA.id, skuListId: listId, varietyKey: `v${n}`, stock: units, virtualStock: units,
        varietyJson: '{"Colour":"Red","Size":"XL"}',
        ...(merchant === null
          ? { traderPrice: 20 }
          : { saleType: 'wholesale', merchantId: merchant, merchantKey: merchant, traderPrice: 20 }),
      } as never,
    });
    await db.skuList.update({ where: { id: listId }, data: { stock: { increment: units } } });
    if (merchant === null) {
      await db.productCountryOffer.updateMany({ where: { productId, countryId: SA.id }, data: { availableUnits: { increment: units } } });
    }
    return { id: s.id, list: listId, productId, code };
  };
  /** [row stock, physical total, market's available units] */
  const stockOf = async (s: Sku): Promise<number[]> => {
    const [r, l, o] = await Promise.all([
      db.productSku.findUniqueOrThrow({ where: { id: s.id } }),
      db.skuList.findUniqueOrThrow({ where: { id: s.list } }),
      db.productCountryOffer.findFirstOrThrow({ where: { productId: s.productId, countryId: SA.id } }),
    ]);
    return [r.stock, l.stock, o.availableUnits];
  };
  const supplier = (over: object = {}): Promise<number> => {
    n += 1;
    return suppliers.save({ name: `Supplier ${tag} ${n}`, currencyCode: 'SAR', countryIds: [SA.id], ...over }, actor, all);
  };
  const newOrder = async (supplierId: number | null, over: object = {}): Promise<bigint> =>
    write.create({ supplierId, idemKey: key(), ...over } as never, actor);
  const item = (orderId: bigint, s: Sku, qty: number, buying = '10', selling = '15', over: object = {}): Promise<bigint> =>
    write.saveItem({ orderId: String(orderId), skuId: String(s.id), qty, buying, buyingCurrency: 'SAR', selling, sellingCurrency: 'SAR', taxPercent: '0', ...over }, actor);
  const pay = (orderId: bigint, amount: string, over: object = {}): Promise<bigint> =>
    payments.add({ orderId: String(orderId), amount, idemKey: key(), ...over }, actor);
  const receive = (orderId: bigint, lines?: Array<[bigint, number]>, over: object = {}): Promise<void> =>
    receiving.receive({ orderId: String(orderId), lines: lines?.map(([itemId, qty]) => ({ itemId: String(itemId), qty })), idemKey: key(), ...over }, actor);
  const row = async (id: bigint) => (await orders.detail(id, all)).order;
  /** An order in Processing with these lines, on credit. */
  const processing = async (lines: Array<[Sku, number]>, supplierId?: number): Promise<{ id: bigint; items: bigint[] }> => {
    const id = await newOrder(supplierId ?? S1);
    const items: bigint[] = [];
    for (const [s, qty] of lines) items.push(await item(id, s, qty));
    await write.setStatus(id, 'payment_approval', actor);
    await payments.setCredit(id, actor);
    await write.setStatus(id, 'processing', actor);
    return { id, items };
  };
  const confirmLines = async (ids: bigint[]) =>
    (await stock.preview(ids, all)).rows.map((r) => ({ itemId: r.itemId, pendingSeen: r.pending }));
  const finish = async (ids: bigint[]): Promise<string[]> =>
    stock.confirm(await confirmLines(ids), actor);

  const digits = String(Date.now() + (part === 'b' ? 5 : part === 'c' ? 9 : 0)).slice(-9);
  const phone = `+9665${digits}`;
  const email = `boss.${tag}@supplier.test`;
  const iban = `SA03${digits}`;
  const bank = { bankName: 'Test Bank', accountName: 'Alpha', accountNumber: '111', swift: 'TESTSARI', iban };
  const S1 = await supplier({ name: `Alpha ${tag}`, phone, email, bank, countryIds: [SA.id, KW.id] });
  const P1 = await product();
  const drop = await sku(P1, 40);
  const service = await sku(P1, 7, 900n, drop);
  const cold = await sku(P1, 3, 901n, drop);

  // Lines picked before the order exists are saved with it, or nothing is.
  const line = (skuId: bigint): object => ({ skuId: String(skuId), qty: 2, buying: '10', buyingCurrency: 'SAR', selling: '15', sellingCurrency: 'SAR', taxPercent: '0' });
  const withLines = await newOrder(S1, { items: [line(drop.id), line(cold.id)] });
  check('create keeps its lines', await db.purchaseOrderItem.count({ where: { orderId: withLines } }), 2);
  const before = await db.purchaseOrder.count({ where: { supplierId: S1 } });
  await refused('a bad line refuses the create', () => newOrder(S1, { items: [line(drop.id), line(0n)] }), 'can no longer be used');
  check('and leaves no order behind', await db.purchaseOrder.count({ where: { supplierId: S1 } }), before);

  if (!part || part === 'a') {
  // ── 1. Suppliers and hidden contact info ──────────────────────────────────
  console.log('\n1. Suppliers');
  await refused('same phone twice', () => supplier({ phone }), `already belongs to Alpha ${tag}`);
  await refused('same email twice', () => supplier({ email }), 'This email already belongs');
  await refused('a currency without a rate', () => supplier({ currencyCode: 'ZZZ' }), 'no exchange rate');
  const S2 = await supplier({ name: `Beta ${tag}`, currencyCode: 'AED' });
  check('empty phone is allowed many times', (await supplier({ phone: null })) > 0, true);
  const hidden = await suppliers.one(S1, none);
  check('hidden contact reads ******', [hidden.phone, hidden.email, hidden.bank.iban], ['******', '******', '******']);
  check('search by phone finds him with the permission', (await suppliers.list(list({ search: digits }), all)).rows.map((r) => r.id), [S1]);
  check('search by phone finds nobody without it', (await suppliers.list(list({ search: digits }), none)).rows.length, 0);
  check('a number longer than any id finds nobody, not everybody', [(await suppliers.list(list({ search: '98765432109' }), all)).rows.length, (await suppliers.list(list({ search: '98765432109' }), none)).rows.length], [0, 0]);
  check('search by email finds nobody without it', (await suppliers.list(list({ search: `boss.${tag}` }), none)).rows.length, 0);
  await suppliers.save({ id: S1, name: `Alpha ${tag}`, phone: '******', email: '******', currencyCode: 'SAR', countryIds: [SA.id, KW.id] } as never, actor, none);
  const kept = await suppliers.one(S1, all);
  check('saving without the permission keeps his real phone and bank', [kept.phone, kept.email, kept.bank], [phone, email, bank]);
  const S3 = await supplier();
  check('no orders: deleted', await suppliers.remove(S3, actor, all), 'deleted');

  // ── 2. Products and suggested prices ──────────────────────────────────────
  console.log('\n2. Products and prices');
  const pending = await product({ status: 'moderator_approval' });
  await sku(pending, 5);
  await cache.bumpVersion('admincount');
  const mine = (over: object = {}) => products.list(list({ search: `Item ${tag}`, ...over }), all);
  check('only approved products', (await mine()).rows.map((r) => r.id), [P1]);
  const typed = async (type?: string) => (await mine({ type })).rows.map((r) => [r.skuCode, r.skuStock]);
  check('no type: physical total', await typed(), [[drop.code, 50]]);
  check('dropshipping', await typed('dropshipping'), [[drop.code, 40]]);
  check('service leaves our own merchant out', await typed('service'), [[drop.code, 7]]);
  check('cold is only our own merchant', await typed('cold'), [[drop.code, 3]]);
  check('every type it has, whichever is picked', [(await mine()).rows[0].kinds, (await mine({ type: 'cold' })).rows[0].kinds], [['dropshipping', 'service', 'cold'], ['dropshipping', 'service', 'cold']]);
  const choices = await products.skuChoices(P1, all);
  check('shared SKU: three owners, dropshipping first', choices.map((c) => [c.kind, c.stock, c.variant]), [['dropshipping', 40, 'Red / XL'], ['service', 7, 'Red / XL'], ['cold', 3, 'Red / XL']]);
  check('owner name hidden without users.viewPii', (await products.skuChoices(P1, none)).map((c) => c.owner), [null, '#900', '#901']);
  const pricing = (over: object, caps = all): Promise<void> =>
    products.savePricing({ productId: P1, prices: [], removedPrices: [], offers: [], removedOffers: [], ...over }, actor, caps);
  const price = (supplierId: number | null, buying: string | null, selling: string | null) =>
    pricing({ prices: [{ supplierId, minQty: 1, buying, buyingCurrency: 'SAR', selling, sellingCurrency: 'SAR' }] });
  await price(null, '8', '14');
  await price(S1, '7.5', '13');
  await refused('a second normal price for Alpha', () => price(S1, '7', null), 'already has a price');
  // Saved before 157, when a supplier could have two.
  await db.purchasePrice.create({ data: { productId: P1, supplierId: S1, buying: '7' } });
  await price(S2, '6', '12');
  await refused('a price with nothing in it', () => price(S1, null, null), 'Enter a buying');
  const offer = (minQty: number, selling: string, id?: number) => ({ id, minQty, selling, sellingCurrency: 'SAR' });
  const steps = async () => (await products.offers(P1, none)).map((o) => [o.minQty, o.selling]);
  await pricing({ offers: [offer(500, '12'), offer(100, '13.5')] });
  check('offers, smallest quantity first', await steps(), [[100, '13.50'], [500, '12.00']]);
  await refused('two offers from one quantity', () => pricing({ offers: [offer(500, '11')] }), 'same quantity');
  await refused('one bad row saves nothing', () => pricing({ prices: [{ supplierId: null, minQty: 1, buying: null, buyingCurrency: 'SAR', selling: '9', sellingCurrency: 'SAR' }], offers: [offer(500, '11')] }), 'same quantity');
  check('nothing of it was kept', [await steps(), (await products.prices(P1, null, all)).length], [[[100, '13.50'], [500, '12.00']], 4]);
  const [o100, o500] = (await products.offers(P1, none)).map((o) => o.id);
  await pricing({ offers: [offer(500, '13.5', o100), offer(100, '12', o500)] });
  check('two offers swap their quantities in one save', await steps(), [[100, '12.00'], [500, '13.50']]);
  await pricing({ removedOffers: [(await products.offers(P1, none))[1].id] });
  check('offer deleted', await steps(), [[100, '12.00']]);
  const any = (await products.prices(P1, null, all)).find((p) => p.supplierId === null)!;
  await pricing({ prices: [{ id: any.id, supplierId: null, minQty: 1, buying: '1', buyingCurrency: 'SAR', selling: '14', sellingCurrency: 'SAR' }] }, none);
  check('saving without the costs right keeps the buying price', (await products.prices(P1, null, all)).find((p) => p.id === any.id)?.buying, '8.00');
  check('prices for Alpha: his and "any", not Beta\'s', (await products.prices(P1, S1, all)).map((p) => p.buying).sort(), ['7.00', '7.50', '8.00']);
  check('his View pop-up', (await products.supplierProducts(S1, null, all)).filter((p) => p.productId === P1).map((p) => p.prices.length), [3]);
  check('table shows the "any" price and the count', (await mine()).rows.map((r) => [r.price?.buying, r.price?.selling, r.pricesCount]), [['8.00', '14.00', 4]]);
  check('buying price hidden without the permission', [...new Set((await products.prices(P1, S1, none)).map((p) => p.buying))], ['******']);

  // ── 2b. Buying offers (157) ────────────────────────────────────────────────
  const tier = (supplierId: number | null, minQty: number, buying: string | null, id?: number, selling: string | null = null) =>
    ({ id, supplierId, minQty, buying, buyingCurrency: 'SAR', selling, sellingCurrency: 'SAR' });
  const tiers = async (supplierId: number, caps = all) =>
    (await products.prices(P1, supplierId, caps)).filter((p) => p.minQty > 1).sort((a, b) => a.minQty - b.minQty || (a.supplierId ?? 0) - (b.supplierId ?? 0));
  const shown = async (supplierId: number) => (await tiers(supplierId)).map((p) => [p.supplierId, p.minQty, p.buying]);
  await pricing({ prices: [tier(S1, 100, '6.5'), tier(S1, 500, '5'), tier(S2, 100, '5.5'), tier(null, 100, '7')] });
  check('the same quantity for two suppliers and for any', await shown(S1), [[null, 100, '7.00'], [S1, 100, '6.50'], [S1, 500, '5.00']]);
  check('Beta sees his own', await shown(S2), [[null, 100, '7.00'], [S2, 100, '5.50']]);
  await refused('the same quantity twice for Alpha', () => pricing({ prices: [tier(S1, 100, '6')] }), 'same quantity');
  await refused('the same quantity twice for any supplier', () => pricing({ prices: [tier(null, 100, '6')] }), 'same quantity');
  await refused('an offer without a buying price', () => pricing({ prices: [tier(S1, 50, null, undefined, '9')] }), 'buying price only');
  await refused('an offer without the costs right', () => pricing({ prices: [tier(S1, 50, '6', undefined, '9')] }, none), 'buying price only');
  const [, a100, a500] = await tiers(S1);
  await pricing({ prices: [tier(S1, 500, '6.5', a100.id), tier(S1, 100, '5', a500.id)] });
  check('two buying offers swap in one save', await shown(S1), [[null, 100, '7.00'], [S1, 100, '5.00'], [S1, 500, '6.50']]);
  check('offers are stars without the costs right', (await tiers(S1, none)).map((p) => p.buying), ['******', '******', '******']);
  check('the table still shows the normal price and count', (await mine()).rows.map((r) => [r.price?.buying, r.pricesCount]), [['8.00', 4]]);
  const S4 = await supplier();
  const pricedTwice = await Promise.allSettled([price(S4, '9', null), price(S4, '9.5', null)]);
  check('two people price one supplier at once: one wins', pricedTwice.filter((r) => r.status === 'fulfilled').length, 1);
  await pricing({ removedPrices: (await products.prices(P1, null, all)).filter((p) => p.minQty > 1 || p.supplierId === S4).map((p) => p.id) });
  check('offers deleted, normal prices stay', [await shown(S1), (await products.prices(P1, null, all)).length], [[], 4]);

  // ── 3. Orders ─────────────────────────────────────────────────────────────
  console.log('\n3. Orders');
  const O1 = await newOrder(S1);
  check('takes the supplier currency', (await row(O1)).currencyCode, 'SAR');
  check('AED supplier', (await row(await newOrder(S2))).currencyCode, 'AED');
  check('no supplier: Riyal', (await row(await newOrder(null))).currencyCode, 'SAR');
  const same = key();
  const [a1, a2] = await Promise.all([newOrder(S1, { idemKey: same }), newOrder(S1, { idemKey: same })]);
  check('double click creates one order', (await db.purchaseOrder.count({ where: { idemKey: same } })) === 1 && a1 > 0n && a1 === a2, true);
  const i1 = await item(O1, drop, 4, '3', '10');
  check('10 x 4 = 40', (await row(O1)).sellingTotal, '40.00');
  await write.setTotals({ orderId: String(O1), selling: '50' }, actor, all);
  check('typed over to 50', [(await row(O1)).sellingTotal, (await row(O1)).sellingTyped], ['50.00', true]);
  await item(O1, drop, 7, '3', '10', { id: String(i1) });
  check('qty 7: back to automatic 70', [(await row(O1)).sellingTotal, (await row(O1)).sellingTyped], ['70.00', false]);
  await item(O1, drop, 100, '10', '15', { id: String(i1), taxPercent: '15' });
  await write.setTotals({ orderId: String(O1), deliveryFees: '50' }, actor, all);
  const m = await row(O1);
  check('buying 1000, VAT 150, owed 1200 with the delivery, margin 1500 - (1000 + 150 + 50) = 300', [m.buyingTotal, m.taxTotal, m.owed, m.margin], ['1000.00', '150.00', '1200.00', '300.00']);
  check('one line: its margin is the order margin', (await orders.detail(O1, all)).items[0].margin, '300.00');
  const O2 = await newOrder(S1);
  await item(O2, drop, 10, '36.725', '50', { buying: '36.73', buyingCurrency: 'AED' });
  const frozen = (await row(O2)).buyingTotal;
  check('AED item on a SAR order is converted', frozen, '375.05');
  await db.country.update({ where: { id: AE.id }, data: { exchangeRate: '9' } });
  await write.update({ id: String(O2), note: 'x' }, actor);
  await item(O2, drop, 10, '36.73', '50', { id: (await orders.detail(O2, all)).items[0].id, buyingCurrency: 'AED' });
  check('a new exchange rate never moves an old line', (await row(O2)).buyingTotal, frozen);
  await db.country.update({ where: { id: AE.id }, data: { exchangeRate: '3.6725' } });
  await write.update({ id: String(O2), currencyCode: 'AED' }, actor);
  check('order currency changed: line is now 1 to 1', (await row(O2)).buyingTotal, '367.30');
  await refused('pending product', () => item(O1, { ...drop, id: 999999999n }, 1), 'can no longer be used');
  await refused('skipping a status', () => write.setStatus(O1, 'processing', actor), "Can't move from pending to processing");
  await refused('no product yet', async () => write.setStatus(await newOrder(S1), 'payment_approval', actor), 'Add a product first');
  await refused('no supplier yet', async () => { const o = await newOrder(null); await item(o, drop, 1); await write.setStatus(o, 'payment_approval', actor); }, 'Pick a supplier first');
  await refused('paying before approval', () => pay(O1, '10'), 'Payment Approval first');
  await write.setStatus(O1, 'payment_approval', actor);
  await refused('processing without a payment decision', () => write.setStatus(O1, 'processing', actor), 'Set the supplier payment first');
  const ref = async (search: string) => (await orders.list(list({ search }), all)).rows.map((r) => r.id).sort();
  check('search YS-12, 12 and a pasted list', [await ref(`YS-${O1}`), await ref(String(O1)), await ref(`ys-${O1}, ${O2}`)], [[String(O1)], [String(O1)], [String(O1), String(O2)].sort()]);
  check('search by supplier name and SKU', [(await ref(`Alpha ${tag}`)).includes(String(O1)), (await ref(drop.code)).includes(String(O1))], [true, true]);
  const pair = [String(O1), String(O2)].sort();
  const alone = await sku(await product(), 5);
  const O3 = await newOrder(S1);
  await item(O3, alone, 1);
  check('search one SKU, SKUs in bulk, and SKUs mixed with ids', [await ref(alone.code), await ref(`${alone.code} ${O1}`), await ref(`${alone.code}, YS-${O1}, ys${O2}`), (await ref(`${alone.code}, ${drop.code}`)).filter((id) => [...pair, String(O3)].includes(id))], [[String(O3)], [String(O1), String(O3)].sort(), [...pair, String(O3)].sort(), [...pair, String(O3)].sort()]);
  const digits3 = String(Date.now());
  await db.purchaseOrderItem.updateMany({ where: { orderId: O3 }, data: { skuCode: digits3 } });
  await cache.bumpVersion('purchases');
  check('a SKU of digits only is found', await ref(digits3), [String(O3)]);
  await write.remove(O3, actor);
  await refused('a supplier with orders stays, and the reason names them', () => suppliers.remove(S2, actor, all), 'it has orders: YS-');
  for (const o of await db.purchaseOrder.findMany({ where: { supplierId: S2, deletedAt: null } })) await write.remove(o.id, actor);
  check('only deleted orders left: archived, not erased', [await suppliers.remove(S2, actor, all), (await suppliers.list(list({ archived: true, search: tag }), all)).rows.map((r) => r.id)], ['archived', [S2]]);
  await refused('archived supplier takes no new order', () => newOrder(S2), 'archived');
  await suppliers.restore(S2, actor);

  // ── 4. Payments ───────────────────────────────────────────────────────────
  console.log('\n4. Payments');
  await refused('more than what is owed', () => pay(O1, '1200.01'), 'Only 1200.00 SAR');
  await refused('zero', () => pay(O1, '0'), 'above zero');
  await refused('a date in the future', () => pay(O1, '1', { paidAt: new Date(Date.now() + 86_400_000) }), 'future');
  const pk = key();
  await pay(O1, '300', { idemKey: pk, reference: 'TRX-300', files: [{ url: '/uploads/purchase-files/a.pdf', name: 'proof.pdf' }] });
  await pay(O1, '300', { idemKey: pk });
  check('payments: found by order id, SKU and a mixed list', await Promise.all([`YS-${O1}`, drop.code, `${drop.code} ${O2}`].map(async (search) => (await payments.list(list({ search }), all)).rows.filter((p) => p.orderRef === `YS-${O1}`).length)), [2, 2, 2]);
  check('the credit row says what is left', (await payments.ofOrders([O1], all)).filter((p) => p.kind === 'credit').map((p) => p.amount), ['900.00']);
  const o1 = async () => { const r = await row(O1); return [r.paymentState, r.paid, r.remaining]; };
  check('same request twice pays once', await o1(), ['credit', '300.00', '900.00']);
  const race = await Promise.allSettled([pay(O1, '700'), pay(O1, '700')]);
  check('two people pay 700 of 900 together: one wins', [race.filter((r) => r.status === 'fulfilled').length, await o1()], [1, ['credit', '1000.00', '200.00']]);
  await refused('order made cheaper than what was paid', () => item(O1, drop, 10, '10', '15', { id: String(i1) }), "can't go below");
  await refused('supplier change with payments', () => write.update({ id: String(O1), supplierId: S2 }, actor), 'already paid to this supplier');
  await pay(O1, '200');
  check('paid in full, delivery included', await o1(), ['paid', '1200.00', '0.00']);
  check('paid in full: no credit row is shown', (await payments.ofOrders([O1], all)).some((p) => p.kind === 'credit'), false);
  await refused('delivery lowered under what was paid', () => write.setTotals({ orderId: String(O1), deliveryFees: '20' }, actor, all), "can't go below");
  await write.setTotals({ orderId: String(O1), deliveryFees: '60' }, actor, all);
  check('more delivery puts it back on credit', await o1(), ['credit', '1200.00', '10.00']);
  await write.setTotals({ orderId: String(O1), deliveryFees: '50' }, actor, all);
  await refused('one more halala', () => pay(O1, '0.01'), 'Nothing is left to pay');
  const first = (await payments.ofOrders([O1], all)).find((p) => p.amount === '300.00')!;
  check('proof file and reference kept', [first.files, first.reference], [[{ url: '/uploads/purchase-files/a.pdf', name: 'proof.pdf' }], 'TRX-300']);
  await payments.void(BigInt(first.id), 'wrong account', actor);
  check('void puts it back on credit', await o1(), ['credit', '900.00', '300.00']);
  await refused('voiding twice', () => payments.void(BigInt(first.id), null, actor), 'already removed');
  await refused('delete with payments', () => write.remove(O1, actor), 'money or goods in it');
  await write.setStatus(O1, 'processing', actor);

  // ── 5. Receiving, finishing, stock ────────────────────────────────────────
  console.log('\n5. Receiving and stock');
  const start = await stockOf(drop);
  check('stock before', start, [40, 50, 40]);
  await refused('receive 101 of 100', () => receive(O1, [[i1, 101]]), 'only 100 units');
  await receive(O1, [[i1, 29]]);
  check('29% is not enough to finish', (await stock.preview([O1], all)).skipped.map((s) => s.reason), ['At least 30% must be received first.']);
  await refused('finish at 29%', () => stock.confirm([{ itemId: String(i1), pendingSeen: 29 }], actor), 'At least 30%');
  await receive(O1, [[i1, 61]]);
  const pv = await stock.preview([O1], all);
  check('pop-up: received 90 of 100, stock 40', pv.rows.map((r) => [r.receivedQty, r.qty, r.pending, r.currentStock]), [[90, 100, 90, 40]]);
  await refused('status change cannot skip the stock step', () => write.setStatus(O1, 'finished', actor), 'stock confirmation');
  await refused('numbers moved since the pop-up opened', () => stock.confirm([{ itemId: String(i1), pendingSeen: 29 }], actor), 'changed. Reload');
  // A customer order sells 5 while the pop-up is open.
  await db.$executeRaw`UPDATE product_skus SET stock = stock - 5, virtual_stock = virtual_stock - 5 WHERE id = ${drop.id}`;
  await db.$executeRaw`UPDATE sku_list SET stock = stock - 5 WHERE id = ${drop.list}`;
  await db.$executeRaw`UPDATE product_country_offers SET available_units = available_units - 5 WHERE product_id = ${P1} AND country_id = ${SA.id}`;
  const both = await Promise.allSettled([1, 2].map(() => stock.confirm([{ itemId: String(i1), pendingSeen: 90 }], actor)));
  check('two people confirm together: once', both.filter((r) => r.status === 'fulfilled').length, 1);
  check('90 added on top of the sale: row, total, market', await stockOf(drop), [125, 135, 125]);
  check('finished', [(await row(O1)).status, (await row(O1)).finishedAt !== null], ['finished', true]);
  await refused('finish again', () => finish([O1]), 'orders changed');
  await receive(O1);
  check('late 10 are flagged', [(await row(O1)).unhandledQty, (await orders.list(list({ notInStock: true, search: String(O1) }), all)).rows.length], [10, 1]);
  await finish([O1]);
  check('late 10 added once', [await stockOf(drop), (await row(O1)).unhandledQty], [[135, 145, 135], 0]);
  await refused('delete after stock was added', async () => { await stock.reset(O1, 'supplier_payment', actor); await write.remove(O1, actor); }, 'money or goods in it');
  check('payments reset: the goods are here, so it is owed', await o1(), ['credit', '0.00', '1200.00']);

  // ── 6. Resets ─────────────────────────────────────────────────────────────
  console.log('\n6. Resets');
  await stock.reset(O1, 'received_goods', actor);
  check('takes back exactly 100', await stockOf(drop), [35, 45, 35]);
  check('back to Processing, nothing received', [(await row(O1)).status, (await row(O1)).receivedQty], ['processing', 0]);
  await stock.reset(O1, 'received_goods', actor);
  check('a second reset takes nothing', await stockOf(drop), [35, 45, 35]);
  await receive(O1);
  await finish([O1]);
  check('every received unit goes in', [await stockOf(drop), (await row(O1)).unhandledQty], [[135, 145, 135], 0]);
  const resets = await Promise.allSettled([stock.reset(O1, 'full', actor), stock.reset(O1, 'full', actor)]);
  check('two full resets together take back 100 once', [resets.some((r) => r.status === 'fulfilled'), await stockOf(drop)], [true, [35, 45, 35]]);
  check('full reset: Pending, empty, unset', [(await row(O1)).status, (await row(O1)).productsCount, (await row(O1)).paymentState], ['pending', 0, 'unset']);
  await write.remove(O1, actor);
  await refused('deleted order is gone', () => row(O1), 'does not exist');

  const P2 = await product();
  const solo = await sku(P2, 0);
  const sold = await processing([[solo, 10]]);
  await receive(sold.id);
  await finish([sold.id]);
  check('new units on an empty SKU', await stockOf(solo), [10, 10, 10]);
  await db.$executeRaw`UPDATE product_skus SET stock = 4 WHERE id = ${solo.id}`;
  await db.$executeRaw`UPDATE sku_list SET stock = 4 WHERE id = ${solo.list}`;
  await stock.reset(sold.id, 'full', actor);
  check('reset after 6 were sold: takes the 4 left, never below zero', [(await row(sold.id)).status, (await stockOf(solo)).slice(0, 2)], ['pending', [0, 0]]);

  }
  if (!part || part === 'c') {
  // ── 6b. What counts, what is locked, what a change does to the money ──────
  console.log('\n6b. Counting, locking, choices');
  const S4 = await supplier({ name: `Delta ${tag}` });
  const wallet = async () => { const w = await reports.wallet(list({ supplierId: S4 }), all); return [w.total, w.paid, w.credit, w.ordersCount]; };
  const credits = async (id: bigint) => (await payments.ofOrders([id], all)).filter((p) => p.kind === 'credit').map((p) => p.amount);
  const PA = await sku(await product(), 0);
  const PB = await sku(await product(), 0);
  const early = await newOrder(S4);
  const e1 = await item(early, PA, 10, '0.01', '0.02');
  check('a price of 0.01', (await row(early)).buyingTotal, '0.10');
  await item(early, PA, 10, '10', '20', { id: String(e1) });
  check('pending: on no wallet, and nothing to pay is shown', [await wallet(), (await row(early)).remaining, (await row(early)).counted], [['0.00', '0.00', '0.00', 0], null, false]);
  await write.setTotals({ orderId: String(early), tax: '7' }, actor, all);
  await item(early, PA, 10, '10', '20', { id: String(e1), taxPercent: '10' });
  check('a new VAT % replaces the typed VAT', (await row(early)).taxTotal, '10.00');
  await write.setTotals({ orderId: String(early), buying: '50' }, actor, all);
  check('typed Buying carries the VAT, and the line shows the order margin', [(await row(early)).taxTotal, (await row(early)).margin, (await orders.detail(early, all)).items[0].margin], ['5.00', '145.00', '145.00']);
  await write.setStatus(early, 'payment_approval', actor);
  await refused('a total of zero past Pending', () => write.setTotals({ orderId: String(early), buying: '0', tax: '0' }, actor, all), 'total to pay is 0');
  check('Payment Approval, payment not set: still not counted', await wallet(), ['0.00', '0.00', '0.00', 0]);
  await payments.setCredit(early, actor);
  check('set on credit: counted', await wallet(), ['55.00', '0.00', '55.00', 1]);
  await write.setStatus(early, 'cancelled', actor);
  const cards = await orders.summary(list({ statuses: ['cancelled'], supplierIds: [S4] }), all);
  check('cancelled: a record on the list, zero everywhere else', [await wallet(), cards.total, cards.pieces, cards.byStatus.map((s) => [s.status, s.orders]), await credits(early)], [['0.00', '0.00', '0.00', 0], '0.00', 0, [['cancelled', 1]], []]);

  const L = await processing([[PA, 10], [PB, 10]], S4);
  const [la, lb] = L.items;
  const edit = (over: object, unlock = true) => write.saveItem({ orderId: String(L.id), id: String(la), skuId: String(PA.id), qty: 10, buying: '10', buyingCurrency: 'SAR', selling: '15', sellingCurrency: 'SAR', taxPercent: '0', ...over } as never, actor, unlock);
  check('two products of 100', await wallet(), ['200.00', '0.00', '200.00', 1]);
  await refused('Processing locks the products', () => edit({ qty: 20, totals: 'update' }, false), 'locked');
  await refused('and the totals', () => write.setTotals({ orderId: String(L.id), buying: '1' }, actor, all), 'locked');
  await refused('with the permission it asks first', () => edit({ qty: 20 }), 'Choose what happens');
  await edit({ qty: 20, totals: 'keep' });
  check('"Just this": the product changed, no number moved', [(await row(L.id)).orderedQty, await wallet(), await credits(L.id)], [30, ['200.00', '0.00', '200.00', 1], ['200.00']]);
  await edit({ qty: 20, buying: '11', totals: 'update' });
  check('"Update totals": wallet and credit row follow', [await wallet(), await credits(L.id)], [['320.00', '0.00', '320.00', 1], ['320.00']]);
  const both2 = await reports.analytics(list({ supplierId: S4 }), all);
  const one = async (p: number) => reports.analytics(list({ supplierId: S4, productId: p }), all);
  const [oa, ob] = [await one(PA.productId), await one(PB.productId)];
  check('analytics by product counts that product only', [oa.buying, oa.unitsOrdered, ob.buying, ob.unitsOrdered, (Number(oa.margin) + Number(ob.margin)).toFixed(2), oa.credit], ['220.00', 20, '100.00', 10, both2.margin, '320.00']);
  await pay(L.id, '100.01');
  await write.update({ id: String(L.id), currencyCode: 'USD', totals: 'update' }, actor, true);
  const usdRow = await row(L.id);
  check('currency change converts totals and payments alike', [usdRow.owed, usdRow.paid, usdRow.remaining], ['85.34', '26.67', '58.67']);
  await payments.payRest(L.id, key(), actor);
  await write.update({ id: String(L.id), currencyCode: 'SAR', totals: 'update' }, actor, true);
  check('a paid order stays exactly paid', [(await row(L.id)).paymentState, (await row(L.id)).remaining], ['paid', '0.00']);
  await refused('goods before the order was made', () => receive(L.id, undefined, { receivedAt: new Date(Date.now() - 3 * 86_400_000) }), "can't arrive before");
  await refused('a payment two years old', () => pay(L.id, '1', { paidAt: new Date('1969-01-01') }), 'Nothing is left');
  await receive(L.id);
  await finish([L.id]);
  check('20 and 10 in stock', [(await stockOf(PA))[0], (await stockOf(PB))[0]], [20, 10]);
  await refused('lower than what was paid', () => edit({ qty: 5, receivedQty: 5, totals: 'update' }), 'Remove a payment first');
  await stock.reset(L.id, 'supplier_payment', actor);
  await refused('a payment from 1969', () => pay(L.id, '1', { paidAt: new Date('1969-01-01') }), 'one year back');
  await edit({ qty: 5, buying: '10', totals: 'update' });
  const cut = (await orders.detail(L.id, all)).items.find((i) => i.id === String(la))!;
  check('5 instead of 20: 15 go back out, arrivals follow', [(await stockOf(PA))[0], cut.receivedQty, cut.addedQty, (await orders.detail(L.id, all)).deliveries.map((d) => d.lines.map((x) => x.qty).sort())], [5, 5, 5, [[10, 5]]]);
  await write.deleteItem(lb, actor, true, 'update');
  check('deleting a received product takes its units out', [(await stockOf(PB))[0], await wallet()], [0, ['50.00', '0.00', '50.00', 1]]);
  await refused('the last product stays', () => write.deleteItem(la, actor, true, 'update'), 'only product');
  await write.setComplaint(L.id, 'broken box', actor);
  await stock.reset(L.id, 'received_goods', actor);
  await write.setComplaint(L.id, null, actor);
  check('a complaint can always be removed', (await row(L.id)).complaint, null);
  await receive(L.id);
  await finish([L.id]);
  await write.remove(L.id, actor, 'keep');
  const pages = async () => [(await orders.list(list({ supplierIds: [S4] }), all)).rows.some((r) => r.id === String(L.id)), (await orders.list(list({ supplierIds: [S4], wallet: true }), all)).rows.map((r) => [r.id, r.deleted])];
  check('deleted but kept: off the list, still in the wallet', [await pages(), await wallet(), (await stockOf(PA))[0]], [[false, [[String(L.id), true]]], ['50.00', '0.00', '50.00', 1], 5]);
  await refused('its supplier cannot be deleted', () => suppliers.remove(S4, actor, all), 'You still owe 50.00 SAR');
  await write.remove(L.id, actor, 'update');
  check('then deleted for good: money and stock gone', [await pages(), await wallet(), (await stockOf(PA))[0]], [[false, []], ['0.00', '0.00', '0.00', 0], 0]);

  const old = await processing([[PA, 1]], S4);
  await db.purchaseOrder.update({ where: { id: old.id }, data: { createdAt: new Date('2026-03-31T22:30:00Z') } });
  await cache.bumpVersion('purchases');
  const april = { datePreset: 'custom', dateFrom: '2026-04-01', dateTo: '2026-04-30' };
  check('00:30 in Cairo on April 1st is April, and payments follow their order', [(await payments.list(list({ supplierIds: [S4], ...april }), all)).rows.map((p) => p.orderId), (await reports.analytics(list({ supplierId: S4 }), all)).byMonth.map((m) => [m.month, m.orders])], [[String(old.id)], [['2026-04', 1]]]);

  }
  if (part === 'a' || part === 'c') {
    console.log(`\n${passed} passed, ${failures} failed`);
    await app.close();
    return;
  }

  // ── 7. Shared SKU, archived SKU, perishable ───────────────────────────────
  console.log('\n7. Harder stock cases');
  const base = await stockOf(drop);
  const b1 = await processing([[drop, 10], [drop, 5]]);
  const b2 = await processing([[drop, 20], [service, 6]]);
  await receive(b1.id);
  await receive(b2.id);
  await finish([b1.id, b2.id]);
  // The market's count includes merchant rows too (owner_key = 0), the rule `resync-offer-units` uses.
  check('one SKU on 3 lines of 2 orders: 10 + 5 + 20', await stockOf(drop), [base[0] + 35, base[1] + 41, base[2] + 41]);
  check('service units go to the merchant\'s own row', (await db.productSku.findUniqueOrThrow({ where: { id: service.id } })).stock, 13);
  const chain = (await db.purchaseStockMove.findMany({ where: { skuId: drop.id, orderId: { in: [b1.id, b2.id] } }, orderBy: { id: 'asc' } })).map((x) => [x.stockBefore, x.stockAfter]);
  check('each line starts where the one before ended', chain.every((c, i) => i === 0 || c[0] === chain[i - 1][1]), true);
  const P3 = await product();
  const gone = await sku(P3, 1);
  const keep = await sku(P3, 1);
  const arch = await processing([[keep, 5], [gone, 5]]);
  await receive(arch.id);
  await db.productSku.update({ where: { id: gone.id }, data: { deletedAt: new Date() } });
  await refused('archived SKU', () => finish([arch.id]), 'is archived');
  check('all or nothing: the other SKU did not move', [(await db.productSku.findUniqueOrThrow({ where: { id: keep.id } })).stock, (await row(arch.id)).status], [1, 'processing']);
  const P4 = await product({ perishable: true });
  const milk = await sku(P4, 2);
  const fresh = await processing([[milk, 8], [milk, 4]]);
  await receive(fresh.id);
  await finish([fresh.id]);
  check('expiry dates are not our business: units simply go in', [(await stockOf(milk))[0], await db.stockBatch.count({ where: { productSkuId: milk.id } })], [14, 0]);

  // ── 8. Stock Management history ───────────────────────────────────────────
  console.log('\n8. Stock Management history');
  await stock.reset(b2.id, 'received_goods', actor);
  const day = (d: number): string => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
  const ledger = async (skuId: bigint, over: object = {}) => {
    await cache.bumpVersion('reports');
    return (
      await stockReport.movements(
        { from: day(-1), to: day(1), skuIds: [String(skuId)], ...over } as never,
        { page: 1, pageSize: 50, sortField: 'AT', sortDir: 'DESC' } as never,
      )
    ).rows;
  };
  const staff = (await ledger(service.list)).filter((r) => r.skuId === String(service.id));
  check('staff see the order number', staff.map((r) => [r.statusAtMove, r.purchaseRef, r.qty, r.stockAfter]), [['DECLINED_PURCHASE', `YS-${b2.id}`, -6, 7], ['PURCHASE', `YS-${b2.id}`, 6, 13]]);
  const merchant = await ledger(service.list, { merchantId: '900' });
  check('a merchant sees the word only', merchant.map((r) => [r.statusAtMove, r.purchaseRef ?? null, r.byName ?? null]), [['DECLINED_PURCHASE', null, null], ['PURCHASE', null, null]]);
  check('no order number anywhere in his answer', JSON.stringify(merchant).includes(`YS-`), false);
  const agency = await ledger(service.list, { agencyScope: { ids: [900n], token: 'a1' } });
  check('an agency sees the word only', agency.map((r) => [r.statusAtMove, r.purchaseRef ?? null]), [['DECLINED_PURCHASE', null], ['PURCHASE', null]]);

  // ── 9. Bulk ───────────────────────────────────────────────────────────────
  console.log('\n9. Bulk actions');
  const c1 = await newOrder(S1);
  await item(c1, drop, 2);
  const c2 = await newOrder(S1);
  const run = (action: string, ids: bigint[], over: object = {}) =>
    bulk.run({ ids: ids.map(String), action, idemKey: key(), ...over } as never, actor);
  if (!adminRole) console.log('  (no super-admin role in this database: bulk permission checks skipped)');
  const moved = await run('status', [c1, c2], { status: 'payment_approval' });
  check('does what it can and says why not', [moved.done, moved.skipped.map((s) => [s.ref, s.reason])], [[String(c1)], [[`YS-${c2}`, 'Add a product first.']]]);
  check('pay the rest', (await run('pay_rest', [c1])).done.length, 1);
  check('paid', (await row(c1)).paymentState, 'paid');
  await run('status', [c1], { status: 'processing' });
  check('receive all', [(await run('receive_all', [c1])).done.length, (await row(c1)).receivedQty], [1, 2]);
  check('deadline', [(await run('deadline', [c1, c2], { deadline: day(-3) })).done.length, (await orders.list(list({ deadline: 'overdue', search: `${c1} ${c2}` }), all)).rows.length], [2, 2]);
  check('delete refuses the paid one', (await run('delete', [c1, c2])).done, [String(c2)]);

  // ── 10. Money views ───────────────────────────────────────────────────────
  console.log('\n10. Wallet and analytics');
  await payments.add({ orderId: String(b1.id), amount: '50', idemKey: key() }, actor);
  const w1 = await reports.wallet(list({ supplierId: S1 }), all);
  // Every filter of the list: cards, payments and rows speak of the same orders.
  const filterSets: [string, object][] = [
    ['product', { productIds: [P4] }],
    ['status', { statuses: ['processing'] }],
    ['payment', { payments: ['paid'] }],
    ['receiving', { receiving: 'full' }],
    ['deadline', { deadline: 'overdue' }],
    ['transport', { transport: 'air' }],
    ['currency', { currency: 'USD' }],
    ['search', { search: `YS-${b1.id}` }],
    ['cancelled', { statuses: ['cancelled'] }],
  ];
  for (const [name, f] of filterSets) {
    const args: PurchaseOrdersArgs = list({ supplierIds: [S1], perPage: 100, ...f });
    const [w, l, p] = await Promise.all([reports.wallet({ ...args, showIn: 'SAR' }, all), orders.list({ ...args, wallet: true }, all), payments.list(args, all)]);
    const sar = (k: 'owed' | 'paid') => l.rows.reduce((a, r) => a + Number(r[k]) * (r.currencyCode === 'SAR' ? 1 : 3.75 / Number(r.exchangeRate)), 0);
    const ids = new Set(l.rows.map((r) => r.id));
    check(`wallet filtered by ${name}: ${l.rows.length} orders`, [w.ordersCount, Math.abs(Number(w.total) - sar('owed')) < 0.02, Math.abs(Number(w.paid) - sar('paid')) < 0.02, p.rows.every((r) => ids.has(r.orderId)), p.rows.length > 0 || l.rows.length === 0], [l.rows.length, true, true, true, true]);
  }
  const his = (await orders.list(list({ supplierIds: [S1], wallet: true }), all)).rows;
  const total = (k: 'owed' | 'paid' | 'remaining') => his.reduce((a, r) => a + Number(r[k]), 0).toFixed(2);
  check('supplier wallet = the sum of his orders', [w1.total, w1.paid, w1.credit, w1.ordersCount], [total('owed'), total('paid'), total('remaining'), his.length]);
  const inList = (await suppliers.list(list({ search: `Alpha ${tag}` }), all)).rows[0];
  check('the suppliers table says the same', [inList.total, inList.paid, inList.credit], [w1.total, w1.paid, w1.credit]);
  const usd = await reports.wallet(list({ supplierId: S1, showIn: 'USD' }), all);
  check('shown in USD', [usd.converted, usd.total], [true, (Number(w1.total) / 3.75).toFixed(2)]);
  const an = await reports.analytics(list({ supplierId: S1 }), all);
  check('analytics agrees with the wallet', [an.paid, an.credit], [w1.paid, w1.credit]);
  // The filters pick orders; every number is about those orders, the list's own.
  const to1 = (await suppliers.countries()).keys().next().value ?? 1;
  await db.purchaseOrder.update({ where: { id: b1.id }, data: { toCountryId: Number(to1) } });
  await cache.bumpVersion('purchases');
  const code = (await db.purchaseOrderItem.findFirstOrThrow({ where: { orderId: b1.id } })).skuCode;
  const year = { datePreset: 'this_year' };
  const picks: [string, object][] = [
    ['order id', { search: `YS-${b1.id}` }],
    ['order ids', { search: his.slice(0, 2).map((r) => r.id).join(' ') }],
    ['SKU', { search: code }],
    ['SKU and id', { search: `${code}, YS-${b1.id}` }],
    ['supplier name', { search: `Alpha ${tag}` }],
    ['nothing found', { search: 'zzz-no-such-1' }],
    ['one status', { statuses: ['processing'] }],
    ['two statuses', { statuses: ['processing', 'finished'] }],
    ['a status without money', { statuses: ['pending'] }],
    ['destination', { toCountryId: Number(to1) }],
    ['another destination', { toCountryId: 999999 }],
    ['finished this year', { dateField: 'finished', ...year }],
    ['updated this year', { dateField: 'updated', ...year }],
    ['deadline this year', { dateField: 'deadline', ...year }],
  ];
  const sum = (xs: { orders: number }[]) => xs.reduce((s, x) => s + x.orders, 0);
  for (const [name, f] of picks) {
    const [a, l, every, cards] = await Promise.all([reports.analytics(list({ supplierId: S1, currency: 'SAR', ...f }), all), orders.list(list({ supplierIds: [S1], wallet: true, ...f }), all), orders.list(list({ supplierIds: [S1], ...f }), all), orders.summary(list({ supplierIds: [S1], ...f }), all)]);
    const going = every.rows.filter((r) => r.status === 'processing');
    check(`  its cards match the orders page: ${every.rows.length} orders, ${going.length} processing`,
      [sum(a.byStatus), a.receivedNone, a.receivedPartly, a.receivedFully, a.ordersCount, a.unitsOrdered, a.unitsReceiving, a.unitsReceived, ...(cards.currencyCode === 'SAR' ? [a.total, a.paid, a.credit, a.buying, a.selling, a.margin] : [])],
      [every.rows.length, going.filter((r) => r.receivedQty === 0).length, going.filter((r) => r.receivedQty > 0 && r.receivedQty < r.orderedQty).length, going.filter((r) => r.receivedQty > 0 && r.receivedQty >= r.orderedQty).length, cards.totalOrders, cards.pieces, cards.piecesReceiving, cards.piecesReceived, ...(cards.currencyCode === 'SAR' ? [cards.total, cards.paid, cards.credit, cards.buying, cards.selling, cards.margin] : [])]);
    const sar = l.rows.reduce((s, r) => s + Number(r.paid) * (r.currencyCode === 'SAR' ? 1 : 3.75 / Number(r.exchangeRate)), 0);
    check(`analytics by ${name}: ${l.rows.length} orders`, [a.ordersCount, sum(a.topSuppliers), sum(a.byMonth), Math.abs(Number(a.paid) - sar) < 0.02], [l.rows.length, l.rows.length, l.rows.length, true]);
  }
  await db.purchaseOrder.update({ where: { id: b1.id }, data: { deadline: new Date('2031-03-15T00:00:00Z') } });
  await cache.bumpVersion('purchases');
  check('months follow the date type', (await reports.analytics(list({ search: `YS-${b1.id}`, dateField: 'deadline' }), all)).byMonth.map((m) => [m.month, m.orders]), [['2031-03', 1]]);
  const counted = (await db.purchaseOrder.findMany({ where: { supplierId: S1, deletedAt: null, status: { not: 'cancelled' }, paymentState: { not: 'unset' } } }));
  const want = counted.reduce((n, o) => n + (Number(o.sellingTotal) - Number(o.buyingTotal) - Number(o.taxTotal) - Number(o.deliveryFees)) / Number(o.exchangeRate), 0);
  const rate = Number(counted[0].exchangeRate);
  const goods = counted.reduce((n, o) => n + Number(o.buyingTotal) / Number(o.exchangeRate), 0);
  check('analytics buying is the goods alone', Math.abs(Number(an.buying) - goods * rate) < 0.05, true);
  check('analytics margin counts buying, VAT and delivery', Math.abs(Number(an.margin) - want * rate) < 0.05, true);
  const added = await db.$queryRaw<{ q: string }[]>`SELECT COALESCE(SUM(m.qty),0) AS q FROM purchase_stock_moves m JOIN purchase_orders o ON o.id = m.order_id WHERE o.supplier_id = ${S1} AND o.deleted_at IS NULL`;
  check('units added = the stock moves', an.unitsStocked, Number(added[0].q));
  check('unit cost of a product by supplier', (await reports.analytics(list({ productId: P4 }), all)).unitCosts.map((c) => [c.min, c.avg, c.max, c.units]), [['10.00', '10.00', '10.00', 12]]);

  for (const s of an.topSuppliers) {
    check(`top supplier ${s.name}: credit + paid = total payments`, (Number(s.credit) + Number(s.paid)).toFixed(2), s.total);
  }
  check('top suppliers: margins add up to the card', Math.abs(an.topSuppliers.reduce((n, s) => n + Number(s.margin), 0) - Number(an.margin)) < 0.05, true);
  // The products page: most purchase orders first, cancelled ones never count.
  const live = await db.purchaseOrderItem.findMany({ where: { order: { deletedAt: null, status: { not: 'cancelled' } } }, select: { productId: true, orderId: true } });
  const held = new Map<number, Set<string>>();
  for (const x of live) held.set(x.productId, (held.get(x.productId) ?? new Set()).add(String(x.orderId)));
  const shown = (await products.list(list({}), all)).rows.map((p) => held.get(p.id)?.size ?? 0);
  check('products: most purchase orders first', shown, [...shown].sort((a, b) => b - a));
  // Products Health and Top 25, against the orders themselves.
  const health = await reports.productsHealth({ ...(list({ supplierId: S1 }) as object), dir: 'asc', page: 1, perPage: 200 } as never, all);
  const pct = health.rows.map((r) => Number(r.marginPercent));
  check('health: lowest margin first', pct, [...pct].sort((a, b) => a - b));
  const top = (await reports.analytics(list({ supplierId: S1 }), all)).topProducts;
  check('top products: most orders first', top.map((p) => p.orders), top.map((p) => p.orders).sort((a, b) => b - a));
  for (const h of health.rows) {
    const lines = await db.purchaseOrderItem.findMany({ where: { productId: h.productId, order: { supplierId: S1, deletedAt: null, status: { not: 'cancelled' }, paymentState: { not: 'unset' } } }, include: { order: { select: { currencyCode: true } } } });
    const codes = new Set(lines.map((x) => x.order.currencyCode));
    const popup = await reports.productBreakdown(list({ supplierId: S1, productId: h.productId }), all);
    check(`health of ${h.name}: orders and currency`, [h.orders, popup.orders.length, h.currencyCode], [new Set(lines.map((x) => String(x.orderId))).size, h.orders, codes.size === 1 ? [...codes][0] : 'USD']);
  }
  const low = await reports.productsHealth({ ...(list({ supplierId: S1 }) as object), dir: 'asc', page: 1, perPage: 200, maxMargin: pct[0] } as never, all);
  check('health: margin limit', low.rows.length, pct.filter((n) => n <= pct[0]).length);
  const hiddenHealth = await reports.productsHealth({ ...(list({ supplierId: S1 }) as object), page: 1, perPage: 200, maxMargin: pct[0] } as never, { ...all, costs: false });
  check('health without the costs permission: every row, in stars, the margin limit does nothing', [hiddenHealth.rows.length, [...new Set(hiddenHealth.rows.flatMap((r) => [r.buying, r.margin, r.marginPercent]))]], [pct.length, ['******']]);

  // ── 11. Nothing hidden leaks ──────────────────────────────────────────────
  console.log('\n11. Hidden information');
  const files: string[] = [];
  // Every PDF is really drawn; its words are kept beside it.
  const savePaper = papers.save.bind(papers);
  papers.save = async (p: Paper) => {
    const file = await savePaper(p);
    if (file.subarray(0, 4).toString() !== '%PDF') throw new Error('not a PDF');
    files.push(p.texts.join('\n'));
    return file;
  };
  (jobs as unknown as { encodeTables: (a: unknown) => Promise<Buffer> }).encodeTables = (a) => { files.push(JSON.stringify(a)); return Promise.resolve(Buffer.from('x')); };
  const everyFile = async (caps: PurchaseCaps): Promise<string> => {
    files.length = 0;
    const started = [];
    for (const f of ['pdf', 'xlsx'] as const) {
      started.push(
        await exportsSvc.suppliers(list({ search: tag }), f, actor, caps),
        await exportsSvc.products(list({ search: tag }), f, actor, caps),
        await exportsSvc.orders(list({ supplierIds: [S1] }), f, actor, caps),
        await exportsSvc.wallet(list({ supplierId: S1 }), f, actor, caps),
        await exportsSvc.analytics(list({ supplierId: S1 }), f, actor, caps),
        await exportsSvc.document(b1.id, f, actor, caps),
      );
    }
    const line = (await orders.detail(b1.id, caps)).items[0];
    started.push(
      await exportsSvc.manifest(
        { orderId: String(b1.id), client: 'Client X', courier: 'Station Y', codes: ['C-1'], lines: [{ itemId: line.id, qty: 1, cartons: 2, received: 1 }] },
        actor,
        caps,
      ),
    );
    for (const j of started) {
      for (let i = 0; i < 100; i += 1) {
        const s = await jobs.get(j.id, actor);
        if (s.status === 'ready') { await jobs.take(j.id, actor); break; }
        if (s.status === 'failed') { check(`export ${s.filename}`, 'failed', 'ready'); break; }
        await new Promise((r) => setTimeout(r, 20));
      }
    }
    return files.join('\n');
  };
  const open = await everyFile(all);
  check('13 files built; with the permission they hold the phone', [files.length, open.includes(phone), open.includes(email), open.includes(iban)], [13, true, true, true]);
  check('the manifest prints what was typed', ['Client X', 'Station Y', 'C-1', '2 | 1 units | 1 units'].every((x) => files.some((t) => t.includes(x))), true);
  const tabs = files.filter((t) => t.startsWith('[')).map((t) => JSON.parse(t) as { name: string; columns: { label: string }[] }[]);
  // The order's own file has the client; his wallet has the same four tabs without him.
  const hisWallet = tabs.filter((b) => b.length === 4 && !b[0].columns.some((c) => c.label === 'Client'));
  check('his own Excel wallet shows no selling price or margin', [hisWallet.length, hisWallet.some((b) => b.some((s) => s.columns.some((c) => /Selling|Margin/.test(c.label))))], [1, false]);
  const shut = await everyFile(none);
  check('13 files built; without it no file holds phone, email or bank', [files.length, shut.includes(digits), shut.includes(email), shut.includes(iban)], [13, false, false, false]);
  const reads = JSON.stringify([
    await suppliers.list(list({ search: tag }), none),
    await suppliers.one(S1, none),
    await suppliers.options(none),
    await products.supplierProducts(S1, null, none),
    await orders.list(list({ supplierIds: [S1] }), none),
    await orders.detail(b1.id, none),
    await payments.list(list({ supplierIds: [S1] }), none),
    await stock.preview([c1], none),
    await reports.analytics(list({ supplierId: S1 }), none),
  ]);
  check('no screen holds phone, email or bank', [reads.includes(digits), reads.includes(email), reads.includes(iban)], [false, false, false]);
  const d = await orders.detail(b1.id, none);
  check('costs and payments hidden: totals, lines, list', [d.order.buyingTotal, d.order.margin, d.order.paid, d.items[0].buying, d.payments.length], ['******', '******', null, '******', 0]);
  check('and in the history', d.logs.some((l) => /"money"|"cost":(?!\{("\w+":("\*{6}"|null|"[A-Z]{3}"|\[[^\]\d]*\]),?)*\})/.test(l.data ?? '')), false);
  check('the history has every step', (await orders.detail(b1.id, all)).logs.map((l) => l.action).reverse(), ['created', 'item_added', 'item_added', 'status', 'credit', 'status', 'received', 'finished', 'paid']);

  console.log(`\n${passed} passed, ${failures} failed`);
  await app.close();
}

main()
  .then(() => process.exit(failures ? 1 : 0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
