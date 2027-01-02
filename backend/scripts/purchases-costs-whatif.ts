/**
 * Order Purchases, "what if" someone may not see buying prices and the margin
 * (`purchases.costs.view`): every screen, file, message and history, through the
 * real API with real permissions.
 *
 * Each answer is compared with the one of a person who sees everything. Hidden
 * fields must read ******, all others must be the same, and no hidden number may
 * appear anywhere else in the answer.
 *
 * It COMMITS rows, so it refuses a database whose name does not end in `_test`.
 *
 *   DATABASE_URL=mysql://…/something_test npx ts-node -r tsconfig-paths/register scripts/purchases-costs-whatif.ts [screens|files]
 *
 * With no argument it runs both halves. They can run side by side.
 */
import './test-redis';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import request from 'supertest';
import { AdminExportService } from '../src/admin/admin.export.service';
import { AppModule } from '../src/app.module';
import { TokenService } from '../src/auth/token.service';
import { AuthzService } from '../src/authz/authz.service';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { PrismaService } from '../src/prisma/prisma.service';
import type { Paper } from '../src/purchases/paper/paper';
import { PurchasePapers } from '../src/purchases/paper/purchase-papers';

const STARS = '******';
/** Fields of the API that are a buying price, or tell it. */
const SECRET = new Set([
  'buying', 'buyingTotal', 'taxTotal', 'taxPercent', 'deliveryFees', 'margin', 'marginPercent',
  'owed', 'paid', 'remaining', 'total', 'credit', 'amount', 'min', 'avg', 'max',
]);
type Json = null | string | number | boolean | Json[] | { [k: string]: Json };
type Obj = { [k: string]: Json };
interface Reply { data: Obj | null; error: string | null; text: string }
interface Who { id: bigint; token: string }

const cases: { group: string; name: string; ok: boolean; why: string }[] = [];
let group = '';
function note(name: string, problems: string[]): void {
  const why = [...new Set(problems)].slice(0, 6).join('; ');
  cases.push({ group, name, ok: problems.length === 0, why });
  console.log(`${problems.length ? '  LEAK ' : '  ok   '} ${String(cases.length).padStart(3)} ${name}${why ? `\n            ${why.slice(0, 700)}` : ''}`);
}

/** Every number in a text, the way a person would read it. */
const numbers = (text: string): string[] =>
  text
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, ' ')
    .replace(/(\d),(?=\d{3})/g, '$1')
    .match(/\d+(\.\d+)?/g) ?? [];
const norm = (v: string): string => String(Number(v));

const LIST = 'datePreset: all, perPage: 100';
const ORDER = `id ref supplierId supplierName status paymentState counted deleted currencyCode exchangeRate deadline codes note complaint sellingTotal sellingTyped
  buyingTotal buyingTyped taxTotal taxTyped deliveryFees margin owed paid remaining orderedQty receivedQty unhandledQty productsCount firstProduct firstSku`;
const PAYMENT = 'id orderId orderRef supplierName kind amount currencyCode paidAt reference note by voidedAt voidReason files { url name }';
const DETAIL = `{ order { ${ORDER} } supplier { id name } nextStatuses
  items { id productId productName skuId skuCode qty buying buyingCurrency buyingRate taxPercent selling sellingCurrency sellingRate buyingTotal taxTotal sellingTotal margin receivedQty }
  deliveries { id note lines { skuCode qty } } payments { ${PAYMENT} } stockMoves { id skuCode qty } logs { id action data by } }`;
const PRICE = 'id productId supplierId supplierName minQty buying buyingCurrency selling sellingCurrency';
const SUMMARY = '{ byStatus { status orders } receiving currencyCode total paid credit buying selling margin totalOrders pieces }';
const ANALYTICS = `{ currencyCode converted ordersCount total buying paid credit selling margin unitsOrdered byStatus { status orders } byMonth { month orders buying paid }
  topSuppliers { supplierId name orders products total credit paid margin marginPercent } topProducts { productId name orders units currencyCode selling buying margin }
  unitCosts { productId product supplier units min avg max } }`;
const HEALTH = '{ rows { productId name orders suppliers currencyCode buying selling margin marginPercent } pageInfo { total } }';
const BREAKDOWN = '{ orders { orderId ref status currencyCode buying selling marginPercent } suppliers { supplier currencyCode buying selling } }';
const SUPPLIERS = '{ rows { id name currencyCode ordersCount productsTotal balanceCurrency total credit paid } }';

async function main(): Promise<void> {
  const part = process.argv[2];
  const db0 = new URL(process.env.DATABASE_URL ?? 'mysql://none/none').pathname.slice(1);
  if (!db0.endsWith('_test')) throw new Error(`Refusing to run on "${db0}": use a throwaway database ending in _test.`);
  const app = await NestFactory.create(AppModule, { logger: ['error'] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();
  await app.listen(0);
  const db = app.get(CatalogPrismaService);
  const auth = app.get(PrismaService);
  const authz = app.get(AuthzService);
  const tokens = app.get(TokenService);
  const jobs = app.get(AdminExportService);
  const papers = app.get(PurchasePapers);
  const tag = Date.now().toString(36);

  // ── People ────────────────────────────────────────────────────────────────
  const KEYS = ['view', 'analytics.view', 'wallet.view', 'suppliers.view', 'suppliers.manage', 'suppliers.contact', 'prices.manage', 'costs.view',
    'orders.view', 'orders.create', 'orders.edit', 'orders.editLocked', 'orders.delete', 'orders.approve', 'orders.receive', 'orders.finish', 'orders.reset',
    'payments.view', 'payments.manage', 'payments.void', 'export'].map((k) => `purchases.${k}`).concat('users.viewPii');
  for (const key of KEYS) await auth.permission.upsert({ where: { key }, update: {}, create: { key, group: 'purchases' } });
  const perms = new Map((await auth.permission.findMany({ where: { key: { in: KEYS } } })).map((p) => [p.key, p.id]));
  const staff = async (name: string, keys: string[], denied: string[] = []): Promise<Who> => {
    const u = await auth.user.create({ data: { username: `${name}${tag}`, firstName: name, lastName: 'Test', email: `${name}.${tag}@example.test`, status: 'active' } as never });
    const role = await auth.role.create({ data: { name: `${name} ${tag}`, key: `${name}-${tag}`, scope: 'admin' } });
    await auth.rolePermission.createMany({ data: keys.map((k) => ({ roleId: role.id, permissionId: perms.get(k)! })) });
    await auth.userRole.create({ data: { userId: u.id, roleId: role.id } });
    if (denied.length) await auth.userPermission.createMany({ data: denied.map((k) => ({ userId: u.id, permissionId: perms.get(k)!, effect: 'deny' as const })) });
    return { id: u.id, token: await tokens.signAccess(u.id, role.id) };
  };
  const COSTS = 'purchases.costs.view';
  const boss = await staff('boss', KEYS);
  const clerk = await staff('clerk', KEYS.filter((k) => k !== COSTS));
  const denied = await staff('denied', KEYS, [COSTS]);
  const accountant = await staff('accountant', ['view', 'orders.view', 'wallet.view', 'payments.view', 'analytics.view', 'suppliers.view', 'export'].map((k) => `purchases.${k}`).concat('users.viewPii', 'purchases.suppliers.contact'));
  const reader = await staff('reader', ['view', 'orders.view', 'wallet.view', 'analytics.view', 'suppliers.view', 'export'].map((k) => `purchases.${k}`).concat('users.viewPii', 'purchases.suppliers.contact'));

  const server = app.getHttpServer() as never;
  const ask = async (who: Who, query: string, variables: object = {}): Promise<Reply> => {
    const r = await request(server).post('/graphql').set('Authorization', `Bearer ${who.token}`).send({ query, variables });
    const body = r.body as { data?: Obj | null; errors?: { message: string }[] };
    return { data: body.data ?? null, error: body.errors?.[0]?.message ?? null, text: r.text };
  };
  const must = async (who: Who, query: string, variables: object = {}): Promise<Obj> => {
    const r = await ask(who, query, variables);
    if (r.error || !r.data) throw new Error(`${query.slice(0, 120)} -> ${r.error}`);
    return r.data;
  };

  // ── Data: odd numbers, so a hidden one is recognised wherever it turns up ──
  const SA = await db.country.findFirstOrThrow({ where: { code: 'SA' } });
  const cat = await db.category.create({ data: { nameAr: 'c', nameEn: `cat ${tag}`, nameRu: 'c', slug: `w-${tag}` } });
  let n = 0;
  const makeSku = async (): Promise<{ sku: string; product: number }> => {
    n += 1;
    const t = `Thing ${tag} ${String.fromCharCode(64 + n)}`;
    const p = await db.product.create({ data: { titleAr: t, titleEn: t, titleRu: t, slug: `w-${tag}-${n}`, categoryId: cat.id, status: 'accepted_admin' } as never });
    await db.productCountryOffer.create({ data: { productId: p.id, countryId: SA.id, shipsFromCountryId: SA.id } });
    const l = await db.skuList.create({ data: { countryId: SA.id, code: `W${tag}${n}`, productId: p.id, stock: 10 } });
    const s = await db.productSku.create({ data: { productId: p.id, countryId: SA.id, skuListId: l.id, varietyKey: `v${n}`, varietyJson: '{"Size":"XL"}', stock: 10, virtualStock: 10, traderPrice: 20 } as never });
    return { sku: String(s.id), product: p.id };
  };
  const A = await makeSku();
  const B = await makeSku();
  const C = await makeSku();
  const supplier = async (name: string, currencyCode: string): Promise<number> =>
    Number((((await must(boss, `mutation($i: SavePurchaseSupplierInput!) { savePurchaseSupplier(input: $i) { id } }`,
      { i: { name: `${name} ${tag}`, currencyCode, countryIds: [SA.id] } })).savePurchaseSupplier) as Obj).id);
  const S = await supplier('Canary', 'SAR');
  const S2 = await supplier('Dune', 'AED');
  const S3 = await supplier('Quartz', 'SAR');
  const key = (): string => `w-${tag}-${(n += 1)}`;
  const line = (s: { sku: string }, qty: number, buying: string, selling: string, tax = '0', cur = 'SAR', sell = cur) =>
    ({ skuId: s.sku, qty, buying, buyingCurrency: cur, selling, sellingCurrency: sell, taxPercent: tax });
  const order = async (supplierId: number | null, items: object[], over: object = {}): Promise<string> =>
    String((await must(boss, `mutation($i: CreatePurchaseOrderInput!) { createPurchaseOrder(input: $i) }`, { i: { supplierId, idemKey: key(), items, ...over } })).createPurchaseOrder);
  const M = {
    status: (who: Who, id: string, to: string) => ask(who, `mutation { setPurchaseStatus(id: "${id}", status: ${to}) ${DETAIL} }`),
    credit: (who: Who, id: string) => ask(who, `mutation { setPurchaseCredit(id: "${id}") ${DETAIL} }`),
    pay: (who: Who, id: string, amount: string) => ask(who, `mutation($i: AddPurchasePaymentInput!) { addPurchasePayment(input: $i) ${DETAIL} }`,
      { i: { orderId: id, amount, idemKey: key(), reference: 'TRX-1', files: [{ url: `/uploads/purchase-files/${randomUUID()}.pdf`, name: 'receipt.pdf' }] } }),
    totals: (who: Who, id: string, over: object) => ask(who, `mutation($i: SetPurchaseTotalsInput!) { setPurchaseTotals(input: $i) ${DETAIL} }`, { i: { orderId: id, ...over } }),
    receive: (who: Who, id: string) => ask(who, `mutation($i: ReceivePurchaseGoodsInput!) { receivePurchaseGoods(input: $i) ${DETAIL} }`, { i: { orderId: id, idemKey: key() } }),
    bulk: (who: Who, ids: string[], action: string, over: object = {}) => ask(who, `mutation($i: BulkPurchaseOrdersInput!) { bulkPurchaseOrders(input: $i) { done skipped { id ref reason } } }`, { i: { ids, action, idemKey: key(), ...over } }),
    dropItem: (who: Who, id: string, totals?: string) => ask(who, `mutation($t: String) { deletePurchaseItem(id: "${id}", totals: $t) ${DETAIL} }`, { t: totals ?? null }),
    saveItem: (who: Who, orderId: string, l: object) => ask(who, `mutation($i: SavePurchaseItemInput!) { savePurchaseItem(input: $i) ${DETAIL} }`, { i: { orderId, ...l } }),
  };
  const sure = async (r: Promise<Reply>): Promise<void> => {
    const x = await r;
    if (x.error) throw new Error(x.error);
  };
  const approved = async (id: string): Promise<string> => { await sure(M.status(boss, id, 'payment_approval')); return id; };

  const pendingO = await order(S, [line(A, 3, '17.43', '31.19', '15')]);
  const unset = await approved(await order(S, [line(A, 4, '17.57', '32.29', '5')]));
  const onCredit = await approved(await order(S, [line(A, 7, '13.37', '29.53', '15'), line(B, 9, '6.83', '14.71')]));
  await sure(M.totals(boss, onCredit, { deliveryFees: '41.19' }));
  await sure(M.credit(boss, onCredit));
  await sure(M.status(boss, onCredit, 'processing'));
  const partly = await approved(await order(S, [line(B, 11, '7.91', '16.37', '15')]));
  await sure(M.pay(boss, partly, '57.61'));
  const fullyPaid = await approved(await order(S, [line(B, 5, '8.27', '15.83')]));
  await sure(M.pay(boss, fullyPaid, '41.35'));
  const done = await approved(await order(S, [line(A, 2, '14.59', '30.11', '15')]));
  await sure(M.credit(boss, done));
  await sure(M.status(boss, done, 'processing'));
  await sure(M.receive(boss, done));
  const rowsToStock = ((await must(boss, `{ purchaseStockPreview(orderIds: ["${done}"]) { rows { itemId pending } } }`)).purchaseStockPreview as Obj).rows as Obj[];
  await must(boss, `mutation($l: [PurchaseStockLineInput!]!) { confirmPurchaseStock(lines: $l) }`, { l: rowsToStock.map((r) => ({ itemId: r.itemId, pendingSeen: r.pending })) });
  const typed = await approved(await order(S, [line(A, 6, '12.89', '28.67', '15')]));
  await sure(M.totals(boss, typed, { buying: '71.77', tax: '9.43', selling: '163.31' }));
  await sure(M.credit(boss, typed));
  const loss = await approved(await order(S, [line(B, 8, '19.97', '12.13')]));
  await sure(M.credit(boss, loss));
  const mixed = await approved(await order(S2, [line(C, 5, '23.71', '9.87', '5', 'AED', 'USD'), line(A, 3, '11.53', '27.91', '0', 'SAR')], { currencyCode: 'AED' }));
  await sure(M.pay(boss, mixed, '33.47'));
  const big = await approved(await order(S3, [line(C, 90, '1234.56', '1999.99', '15')]));
  await sure(M.credit(boss, big));
  const cancelled = await order(S, [line(A, 3, '18.61', '33.07')]);
  await sure(M.status(boss, cancelled, 'cancelled'));
  const kept = await approved(await order(S, [line(B, 4, '9.67', '17.77', '15')]));
  await sure(M.credit(boss, kept));
  await must(boss, `mutation { deletePurchaseOrder(id: "${kept}", totals: "keep") }`);
  const voided = await approved(await order(S, [line(B, 6, '10.31', '18.59')]));
  await sure(M.pay(boss, voided, '21.73'));
  const vp = (((await must(boss, `{ purchaseOrder(id: "${voided}") ${DETAIL} }`)).purchaseOrder as Obj).payments as Obj[]).find((p) => p.kind === 'paid')!;
  await must(boss, `mutation { voidPurchasePayment(id: "${vp.id as string}", reason: "typo") { order { id } } }`);
  const pricing = (who: Who, over: object) => ask(who, `mutation($i: SavePurchasePricingInput!) { savePurchasePricing(input: $i) }`, { i: { productId: A.product, prices: [], removedPrices: [], offers: [], removedOffers: [], ...over } });
  const price = (supplierId: number | null, minQty: number, buying: string | null, selling: string | null, id?: number) => ({ id, supplierId, minQty, buying, buyingCurrency: 'SAR', selling, sellingCurrency: 'SAR' });
  await sure(pricing(boss, {
    prices: [price(S, 1, '13.13', '29.29'), price(null, 1, '14.17', null), price(S, 100, '11.19', null), price(null, 500, '10.79', null), price(S2, 1, null, '26.23')],
    offers: [{ minQty: 100, selling: '27.27', sellingCurrency: 'SAR' }],
  }));

  const prices = async (who: Who, args = ''): Promise<Obj[]> => (await must(who, `{ purchasePrices(productId: ${A.product}${args}) { ${PRICE} } }`)).purchasePrices as Obj[];

  const wallet = (args: string): string => `{ purchaseWallet(datePreset: all, ${args}) { currencyCode converted total credit paid ordersCount } }`;

  const all = { pending: pendingO, 'payment not set': unset, 'on credit, in processing': onCredit, 'partly paid': partly, paid: fullyPaid, 'finished, in stock': done, 'totals typed by hand': typed, 'sold at a loss': loss, 'three currencies': mixed, 'very large': big, cancelled, 'deleted, money kept': kept, 'a payment was removed': voided };
  const mine = `supplierIds: [${S}, ${S2}, ${S3}]`;
  const orders = (args: string): string => `{ purchaseOrders(${LIST}, ${args}) { rows { ${ORDER} } pageInfo { total } } }`;

  // ── The two checks ────────────────────────────────────────────────────────
  const hidden = new Set<string>();
  const open = new Set<string>();
  const learn = (v: Json, k = '', secret = false): void => {
    if (Array.isArray(v)) return v.forEach((x) => learn(x, k, secret));
    if (v && typeof v === 'object') return Object.entries(v).forEach(([kk, x]) => learn(x, kk, secret || kk === 'cost' || kk === 'money'));
    if (k === 'data' && typeof v === 'string') return learn(JSON.parse(v) as Json);
    for (const d of numbers(String(v ?? ''))) (secret || SECRET.has(k) ? hidden : open).add(norm(d));
  };
  /** Hidden numbers inside `text`. Whole ones are left out: 15 can be a quantity. */
  const found = (text: string): string[] =>
    [...new Set(numbers(text).map(norm))].filter((d) => hidden.has(d) && !open.has(d) && (!Number.isInteger(Number(d)) || Number(d) > 99_999)).map((d) => `shows ${d}`);
  /** `b` is the boss's answer, `c` the other person's. */
  const diff = (b: Json, c: Json, k: string, opts: { payments: boolean }, out: string[]): void => {
    if (Array.isArray(b)) {
      if (!Array.isArray(c)) return void out.push(`${k} is not a list`);
      // The bank receipt has the amount printed on it.
      if (k === 'files') return;
      if (k === 'payments' && !opts.payments) return void (c.length && out.push('payments listed'));
      if (b.length !== c.length) return void out.push(`${k}: ${c.length} rows instead of ${b.length}`);
      const id = (x: Json): string => (x && typeof x === 'object' && !Array.isArray(x) ? String(x.id ?? x.orderId ?? x.productId ?? x.supplierId ?? x.supplier ?? x.month ?? x.status ?? '') + String(x.supplier ?? '') : '');
      const by = (l: Json[]): Json[] => (l.every((x) => id(x)) ? [...l].sort((x, y) => id(x).localeCompare(id(y))) : l);
      const [bb, cc] = [by(b), by(c)];
      return bb.forEach((x, i) => diff(x, cc[i], k, opts, out));
    }
    if (k === 'pageInfo') return void (JSON.stringify(b) !== JSON.stringify(c) && out.push('another number of rows'));
    if (b && typeof b === 'object') {
      if (!c || typeof c !== 'object' || Array.isArray(c)) return void out.push(`${k} is missing`);
      return Object.entries(b).forEach(([kk, x]) => diff(x, c[kk], kk, opts, out));
    }
    if (k === 'data') return;
    if (SECRET.has(k)) {
      const gone = c === null && !opts.payments && ['owed', 'paid', 'remaining', 'credit', 'total'].includes(k);
      if (b === null ? c !== null : c !== STARS && !gone) out.push(`${k} is ${String(c)}, not ******`);
      return;
    }
    if (b !== c && !['url', 'name'].includes(k)) out.push(`${k} is ${String(c)}, he should see ${String(b)}`);
  };
  const screen = async (name: string, who: Who, query: string, variables: object = {}, payments = who !== reader): Promise<void> => {
    const b = await ask(boss, query, variables);
    if (b.error) return note(name, [`the boss got: ${b.error}`]);
    if (b.text.includes(STARS)) return note(name, ['the boss sees stars']);
    learn(b.data);
    const c = await ask(who, query, variables);
    if (c.error) return note(name, [`refused: ${c.error}`]);
    const out: string[] = [];
    diff(b.data, c.data, '', { payments }, out);
    note(name, [...out, ...found(c.text), ...(/receipt\.pdf/.test(c.text) ? ['the bank receipt is there, with the amount on it'] : [])]);
  };
  // Everything hidden is known before the first check.
  for (const id of [pendingO, unset, onCredit, partly, fullyPaid, done, typed, loss, mixed, big, cancelled, kept, voided])
    learn((await must(boss, `{ purchaseOrder(id: "${id}") ${DETAIL} }`)) as Json);
  for (const q of [`{ purchaseWallet(datePreset: all) { total credit paid } }`, `{ purchaseWallet(datePreset: all, showIn: "USD") { total credit paid } }`,
    `{ purchaseAnalytics(datePreset: all) ${ANALYTICS} }`, `{ purchaseProductsHealth(${LIST}) ${HEALTH} }`, `{ purchaseSuppliers(${LIST}) ${SUPPLIERS} }`,
    `{ purchaseOrderSummary(${LIST}) ${SUMMARY} }`, ...[A, B, C].flatMap((x) => [`{ purchasePrices(productId: ${x.product}) { ${PRICE} } }`, `{ purchaseProductBreakdown(datePreset: all, productId: ${x.product}) ${BREAKDOWN} }`])])
    learn((await must(boss, q)) as Json);


  if (part !== 'files') {
  // ── 1. Orders ─────────────────────────────────────────────────────────────
  group = 'Orders';
  for (const [name, id] of Object.entries(all)) await screen(`the order page: ${name}`, clerk, `{ purchaseOrder(id: "${id}") ${DETAIL} }`);
  await screen('the orders table', clerk, orders(mine));
  for (const s of ['pending', 'payment_approval', 'processing', 'finished', 'cancelled']) await screen(`the table, only ${s}`, clerk, orders(`${mine}, statuses: [${s}]`));
  for (const p of ['unset', 'credit', 'paid']) await screen(`the table, payment ${p}`, clerk, orders(`${mine}, payments: [${p}]`));
  await screen('the table, sorted by total', clerk, orders(`${mine}, sort: "total", dir: asc`));
  await screen("the wallet's orders table", clerk, orders(`${mine}, wallet: true`));
  await screen('the cards above the table', clerk, `{ purchaseOrderSummary(${LIST}, ${mine}) ${SUMMARY} }`);
  await screen('the cards, one order only', clerk, `{ purchaseOrderSummary(${LIST}, ids: ["${onCredit}"]) ${SUMMARY} }`);
  await screen('the cards in one currency', clerk, `{ purchaseOrderSummary(${LIST}, ${mine}, currency: "SAR") ${SUMMARY} }`);
  await screen('the stock pop-up', clerk, `{ purchaseStockPreview(orderIds: ["${onCredit}"]) { rows { orderId itemId skuCode qty receivedQty pending } skipped { id reason } } }`);
  for (const q of ['93.59', '13.37', '149.16', '57.61'])
    note(`search the orders for the hidden ${q}`, (((await must(clerk, orders(`search: "${q}"`))).purchaseOrders as Obj).rows as Obj[]).length ? ['it finds the order'] : []);

  // ── 2. Wallet and payments ────────────────────────────────────────────────
  group = 'Wallet and payments';
  await screen('the company wallet', clerk, wallet(mine));
  await screen("one supplier's wallet", clerk, wallet(`supplierId: ${S}`));
  await screen('the wallet shown in USD', clerk, wallet(`${mine}, showIn: "USD"`));
  await screen('the wallet shown in EGP', clerk, wallet(`supplierId: ${S}, showIn: "EGP"`));
  await screen('the wallet of one single order', clerk, wallet(`ids: ["${onCredit}"]`));
  await screen('the wallet: an accountant without the permission', accountant, wallet(mine));
  await screen('the wallet: no payments permission either', reader, wallet(mine), {}, true);
  const pays = (args: string): string => `{ purchasePayments(${LIST}, ${args}) { rows { ${PAYMENT} } pageInfo { total } } }`;
  await screen('the payments table', clerk, pays(mine));
  await screen('the payments table, credit only', clerk, pays(`${mine}, kind: credit`));
  await screen('the payments table, removed ones', clerk, pays(`${mine}, voided: true`));
  const ids = async (who: Who, args: string): Promise<string> => JSON.stringify((((await must(who, pays(`${mine}, ${args}`))).purchasePayments as Obj).rows as Obj[]).map((r) => r.id));
  note('sort the payments by the hidden amount', (await ids(clerk, 'sort: "amount", dir: desc')) === (await ids(clerk, 'sort: "paidAt", dir: desc')) ? [] : ['the order of the rows tells which is bigger']);

  // ── 3. Suppliers, products and prices ─────────────────────────────────────
  group = 'Suppliers, products, prices';
  const sups = (args: string): string => `{ purchaseSuppliers(${LIST}, ${args}) ${SUPPLIERS} }`;
  await screen('the suppliers table', clerk, sups(`search: "${tag}"`));
  await screen('the suppliers we still owe', clerk, sups(`search: "${tag}", owed: true`));
  await screen("a supplier's products pop-up", clerk, `{ purchaseSupplierProducts(supplierId: ${S3}) { productId title prices { ${PRICE} } } }`);
  await screen('the pricing pop-up, quantity offers too', clerk, `{ purchasePrices(productId: ${A.product}) { ${PRICE} } }`);
  await screen('the pricing pop-up, one supplier', clerk, `{ purchasePrices(productId: ${A.product}, supplierId: ${S}) { ${PRICE} } }`);
  const his = await ask(clerk, `{ purchaseSupplierProducts(supplierId: ${S}) { productId title prices { ${PRICE} } } }`);
  note('a supplier with quantity offers', [...found(his.text), ...(his.text.includes(`"buying":"${STARS}"`) ? [] : ['no stars on his buying price'])]);
  await screen('the products table', clerk, `{ purchaseProducts(${LIST}, search: "Thing ${tag}") { rows { id title skuCode price { ${PRICE} } pricesCount } } }`.replace('pricesCount', ''));
  await screen('selling offers stay visible', clerk, `{ purchaseOffers(productId: ${A.product}) { id minQty selling sellingCurrency } }`);
  await screen('the lists in the forms', clerk, `{ purchaseFormOptions { suppliers { id name } currencies } }`);

  // ── 4. Analytics ──────────────────────────────────────────────────────────
  group = 'Analytics';
  const an = (args: string): string => `{ purchaseAnalytics(datePreset: all, ${args}) ${ANALYTICS} }`;
  await screen('the analytics page', clerk, an(mine));
  await screen('analytics of one supplier', clerk, an(`supplierId: ${S}`));
  await screen('analytics of one product', clerk, an(`${mine}, productId: ${A.product}`));
  await screen('analytics in USD', clerk, an(`${mine}, currency: "USD"`));
  await screen('analytics: no payments permission either', reader, an(mine));
  await screen('analytics: accountant', accountant, an(mine));
  const health = (args: string): string => `{ purchaseProductsHealth(${LIST}, ${args}) ${HEALTH} }`;
  await screen('products health', clerk, health(mine));
  await screen('products health in USD', clerk, health(`${mine}, currency: "USD"`));
  for (const [nm, p] of [['A', A], ['B', B], ['C', C]] as const) await screen(`product ${nm}: orders and suppliers pop-up`, clerk, `{ purchaseProductBreakdown(datePreset: all, ${mine}, productId: ${p.product}) ${BREAKDOWN} }`);
  const rowIds = async (who: Who, args: string): Promise<string> => JSON.stringify((((await must(who, health(`${mine}, ${args}`))).purchaseProductsHealth as Obj).rows as Obj[]).map((r) => r.productId));
  for (const max of [-1000, 0, 25, 40, 99]) note(`guess the margin with the "margin up to ${max}%" filter`, (await rowIds(clerk, `maxMargin: ${max}`)) === (await rowIds(clerk, 'dir: asc')) ? [] : ['the filter answers, so he can work the margin out']);
  note('sort products health by the hidden margin', (await rowIds(clerk, 'dir: asc')) === (await rowIds(clerk, 'dir: desc')) ? [] : ['the order of the rows tells it']);
  const top = ((await must(clerk, an(mine))).purchaseAnalytics as Obj).topSuppliers as Obj[];
  note('top suppliers are not ranked by what we pay them', top.every((r, i) => i === 0 || Number(top[i - 1].orders) >= Number(r.orders)) ? [] : ['ranked by the hidden total']);

  }
  if (part !== 'screens') {
  // ── 5. Files ──────────────────────────────────────────────────────────────
  group = 'PDF and Excel';
  const made: string[] = [];
  const savePaper = papers.save.bind(papers);
  papers.save = async (p: Paper) => { const f = await savePaper(p); made.push(p.texts.join('\n')); return f; };
  const encode = jobs as unknown as { encodeTables: (a: unknown) => Promise<Buffer> };
  encode.encodeTables = (a) => { made.push(JSON.stringify(a)); return Promise.resolve(Buffer.from('x')); };
  const file = async (who: Who, call: string): Promise<string> => {
    made.length = 0;
    const job = Object.values(await must(who, `mutation { ${call} { id } }`))[0] as Obj;
    for (let i = 0; i < 400; i += 1) {
      const s = await jobs.get(String(job.id), who.id);
      if (s.status === 'ready') return made.join('\n');
      if (s.status === 'failed') return 'FAILED';
      await new Promise((r) => setTimeout(r, 15));
    }
    return 'FAILED';
  };
  const F: Array<[string, (f: string) => string, boolean]> = [
    ['suppliers list', (f) => `exportPurchaseSuppliers(${LIST}, search: "${tag}", format: "${f}")`, true],
    ['products list', (f) => `exportPurchaseProducts(${LIST}, search: "Thing ${tag}", format: "${f}")`, true],
    ['orders list', (f) => `exportPurchaseOrders(${LIST}, ${mine}, format: "${f}")`, true],
    ['company wallet', (f) => `exportPurchaseWallet(datePreset: all, ${mine}, format: "${f}")`, true],
    ["supplier's own wallet", (f) => `exportPurchaseWallet(datePreset: all, supplierId: ${S}, format: "${f}")`, true],
    ['wallet in several currencies', (f) => `exportPurchaseWallet(datePreset: all, supplierId: ${S2}, showIn: "USD", format: "${f}")`, true],
    ['analytics', (f) => `exportPurchaseAnalytics(datePreset: all, ${mine}, format: "${f}")`, true],
    ...Object.entries(all).filter(([k]) => !k.startsWith('deleted')).map(([k, id]): [string, (f: string) => string, boolean] => [`one order: ${k}`, (f) => `exportPurchaseOrder(id: "${id}", format: "${f}")`, true]),
  ];
  const filed = async (who: Who, tell: string, list: typeof F): Promise<void> => {
    for (const [name, call] of list)
      for (const f of ['pdf', 'xlsx']) {
        const b = await file(boss, call(f));
        const c = await file(who, call(f));
        const why = [...found(c)];
        if (c === 'FAILED' || b === 'FAILED') why.push('the file failed');
        if (b.includes(STARS)) why.push('the boss gets stars');
        if (!c.includes(STARS)) why.push('no stars: the numbers are just gone');
        if (/NaN|undefined|\bnull (SAR|AED|USD)/.test(c)) why.push('broken numbers (NaN)');
        // What he may see is still in it: every selling number of the boss's file.
        const lost = [...new Set(numbers(b).map(norm))].filter((d) => !Number.isInteger(Number(d)) && open.has(d) && !hidden.has(d) && !new Set(numbers(c).map(norm)).has(d));
        if (lost.length) why.push(`selling numbers lost: ${lost.slice(0, 4).join(', ')}`);
        if (/receipt\.pdf/.test(c)) why.push('the bank receipt is in it');
        note(`${name}, ${f === 'pdf' ? 'PDF' : 'Excel'}${tell}`, why);
        if (f === 'xlsx' && c !== 'FAILED') {
          // A column of stars with a number format gets a Total row that says 0.
          const summed = (JSON.parse(c) as Obj[]).flatMap((t) => (t.columns as Obj[]).filter((col) => col.type === 'number' && (t.rows as Obj[]).some((r) => r[String(col.key)] === STARS)).map((col) => `${String(t.name)}: ${String(col.label)}`));
          note(`${name}, Excel${tell}: the Total row`, summed.map((x) => `${x} would add up to 0`));
        }
      }
  };
  await filed(clerk, '', F);
  await filed(accountant, ' (accountant)', F.slice(2, 5));
  await filed(reader, ' (no payments permission)', F.slice(2, 5).concat(F.slice(9, 10)));
  const lineId = (((await must(boss, `{ purchaseOrder(id: "${onCredit}") ${DETAIL} }`)).purchaseOrder as Obj).items as Obj[])[0].id as string;
  note('the shipping manifest', found(await file(clerk, `exportPurchaseManifest(input: { orderId: "${onCredit}", lines: [{ itemId: "${lineId}", qty: 1 }] })`)));

  }
  if (part !== 'files') {
  // ── 6. What he does himself ───────────────────────────────────────────────
  group = 'Actions and messages';
  const quiet = (r: Reply): string[] => found(r.text);
  const starred = (r: Reply): string[] => [...(r.error ? [`refused: ${r.error}`] : []), ...(r.error || r.text.includes(STARS) ? [] : ['no stars in the answer']), ...found(r.text)];
  const no = (r: Reply): string[] => [...(r.error ? [] : ['it was accepted']), ...found(r.text)];
  note('add a product with a buying price', no(await M.saveItem(clerk, pendingO, line(C, 1, '5.55', '9.99'))));
  note('create an order with priced products', no(await ask(clerk, `mutation($i: CreatePurchaseOrderInput!) { createPurchaseOrder(input: $i) }`, { i: { supplierId: S, idemKey: key(), items: [line(C, 1, '5.55', '9.99')] } })));
  note('type a buying total', no(await M.totals(clerk, pendingO, { buying: '1' })));
  note('type a delivery fee', no(await M.totals(clerk, pendingO, { deliveryFees: '1' })));
  note('type a VAT amount', no(await M.totals(clerk, pendingO, { tax: '1' })));
  note('change the selling total', starred(await M.totals(clerk, pendingO, { selling: '95.01' })));
  const tries = await Promise.all(['99999', '500', '120'].map((a) => M.pay(clerk, onCredit, a)));
  note('find what is owed by trying payments', tries.flatMap((r) => [...no(r), ...(/left to pay/.test(r.error ?? '') ? ['"Only … is left" tells him he is above it'] : [])]));
  note('set an order on credit', starred(await M.credit(clerk, unset)));
  const paidOne = await approved(await order(S, [line(B, 7, '9.13', '19.19')]));
  const rest = await M.bulk(clerk, [paidOne], 'pay_rest');
  note('pay the rest from the bulk menu', [...(((rest.data?.bulkPurchaseOrders as Obj)?.done as Json[])?.length === 1 ? [] : [`not done: ${rest.text}`]), ...quiet(rest)]);
  const again = await approved(await order(S, [line(B, 7, '9.13', '19.19')]));
  note('pay all that is left, with a receipt', starred(await ask(clerk, `mutation($i: AddPurchasePaymentInput!) { addPurchasePayment(input: $i) ${DETAIL} }`, { i: { orderId: again, idemKey: key(), files: [{ url: `/uploads/purchase-files/${randomUUID()}.pdf`, name: 'receipt.pdf' }] } })));
  await screen('and its page afterwards', clerk, `{ purchaseOrder(id: "${paidOne}") ${DETAIL} }`);
  note('cancel a paid order', no(await M.status(clerk, partly, 'cancelled')));
  note('cancel paid orders in bulk: the reasons', quiet(await M.bulk(clerk, [partly, fullyPaid, mixed], 'status', { status: 'cancelled' })));
  note('change the supplier of a paid order', no(await ask(clerk, `mutation($i: UpdatePurchaseOrderInput!) { updatePurchaseOrder(input: $i) ${DETAIL} }`, { i: { id: partly, supplierId: S3 } })));
  note('change suppliers in bulk: the reasons', quiet(await M.bulk(clerk, [partly, fullyPaid], 'supplier', { supplierId: S3 })));
  const two = await approved(await order(S, [line(A, 4, '16.63', '30.07'), line(B, 1, '3.49', '7.07')]));
  await sure(M.pay(boss, two, '61.13'));
  const firstLine = (((await must(boss, `{ purchaseOrder(id: "${two}") ${DETAIL} }`)).purchaseOrder as Obj).items as Obj[])[0].id as string;
  note('delete a product that is already paid', no(await M.dropItem(clerk, firstLine)));
  note('receive goods', starred(await M.receive(clerk, onCredit)));
  note('change the currency of an order', starred(await ask(clerk, `mutation($i: UpdatePurchaseOrderInput!) { updatePurchaseOrder(input: $i) ${DETAIL} }`, { i: { id: pendingO, currencyCode: 'AED' } })));
  note('finish with a complaint', starred(await ask(clerk, `mutation { setPurchaseComplaint(id: "${done}", text: "late") ${DETAIL} }`)));
  const pv = (((await must(boss, `{ purchaseOrder(id: "${two}") ${DETAIL} }`)).purchaseOrder as Obj).payments as Obj[]).find((p) => p.kind === 'paid')!;
  note('remove a payment', starred(await ask(clerk, `mutation { voidPurchasePayment(id: "${pv.id as string}", reason: null) ${DETAIL} }`)));
  note('reset the payment of an order', starred(await ask(clerk, `mutation { resetPurchaseOrder(id: "${two}", type: "supplier_payment") ${DETAIL} }`)));
  // Prices
  const p13 = (await prices(boss)).find((p) => p.supplierId === S && p.minQty === 1)!;
  await pricing(clerk, { prices: [price(S, 1, '1.11', '28.28', p13.id as number)] });
  const after = (await prices(boss)).find((p) => p.id === p13.id)!;
  note('send a buying price anyway', after.buying === '13.13' && after.selling === '28.28' ? [] : [`stored ${String(after.buying)} / ${String(after.selling)}`]);
  await pricing(clerk, { prices: [price(S, 1, STARS, '28.29', p13.id as number)] });
  note('send the stars back as a price', (await prices(boss)).find((p) => p.id === p13.id)!.buying === '13.13' ? [] : ['the real price was lost']);
  note('add a buying offer', no(await pricing(clerk, { prices: [price(S, 50, '1.11', null)] })));
  const offer = (await prices(boss)).find((p) => p.minQty === 100)!;
  await pricing(clerk, { removedPrices: [offer.id as number, p13.id as number] });
  const left = await prices(boss);
  note('remove a price that has a hidden buying price', [offer, p13].flatMap((x) => (left.some((p) => p.id === x.id && p.buying === x.buying) ? [] : [`the hidden ${String(x.buying)} was deleted with it`])));

  // ── 7. Who, when, and where else ──────────────────────────────────────────
  group = 'Permission and cache';
  await screen('the permission is in his role but denied to him', denied, orders(`${mine}, perPage: 50`.replace(', perPage: 50', '')));
  await screen('denied to him: one order', denied, `{ purchaseOrder(id: "${onCredit}") ${DETAIL} }`);
  await screen('denied to him: the wallet', denied, wallet(mine));
  await screen('accountant: one order', accountant, `{ purchaseOrder(id: "${partly}") ${DETAIL} }`);
  await screen('no payments permission: one order', reader, `{ purchaseOrder(id: "${partly}") ${DETAIL} }`);
  const q = `{ purchaseWallet(datePreset: all, supplierId: ${S}, showIn: "KWD") { total paid credit } }`;
  const first = await ask(clerk, q);
  const second = await ask(boss, q);
  note('he opens a page first, then the boss', [...found(first.text), ...(second.text.includes(STARS) ? ['the boss got the stars from the cache'] : [])]);
  const id = perms.get(COSTS)!;
  await auth.userPermission.create({ data: { userId: clerk.id, permissionId: id, effect: 'allow' } });
  await authz.invalidateUserPerms(clerk.id);
  note('the permission is given: numbers at once', (await ask(clerk, wallet(mine))).text.includes(STARS) ? ['still stars'] : []);
  await auth.userPermission.deleteMany({ where: { userId: clerk.id, permissionId: id } });
  await authz.invalidateUserPerms(clerk.id);
  await screen('the permission is taken back: stars at once', clerk, wallet(mine));
  await new Promise((r) => setTimeout(r, 1500));
  const log = await db.activity_log.findMany({ where: { actor_id: { in: [boss.id, clerk.id] } } });
  note(`the platform activity log (${log.length} lines)`, found(JSON.stringify(log.map((l) => [l.entity_label, l.summary, l.diff_json]))));
  const logs = ((await must(clerk, `{ purchaseOrder(id: "${typed}") ${DETAIL} }`)).purchaseOrder as Obj).logs as Obj[];
  note('the history still says a buying price changed', logs.some((l) => String(l.data).includes(STARS)) ? [] : ['the change is silently missing']);

  }

  const bad = cases.filter((c) => !c.ok);
  console.log(`\n${cases.length} cases, ${cases.length - bad.length} hold, ${bad.length} problems. ${hidden.size} hidden numbers watched.`);
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(cases, null, 1));
  await app.close();
}

main()
  .then(() => process.exit(cases.some((c) => !c.ok) ? 1 : 0))
  .catch((e) => {
    console.error(e);
    process.exit(2);
  });
