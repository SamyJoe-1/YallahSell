/**
 * 140 "Trader wallet": END-TO-END CHECK through the real Nest services.
 *
 * It COMMITS real rows (concurrency cannot be tested inside one rolled-back
 * transaction), so it refuses any database whose name does not end in `_test`.
 *
 *   DATABASE_URL=mysql://…/something_test npx ts-node -r tsconfig-paths/register scripts/trader-wallet-e2e.ts
 *
 * Countries: Saudi (SAR 3.75), Kuwait (KWD 0.307), UAE (AED 3.6725), Egypt
 * (EGP 48.5), USA. The UAE due amount is set in SAR on purpose.
 */
import './test-redis';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { CacheService } from '../src/cache/cache.service';
import { WALLET_LIST_NS } from '../src/wallet/wallet.cache';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrdersService } from '../src/orders/orders.service';
import { TraderWalletService } from '../src/trader-wallet/trader-wallet.service';
import { TraderWalletWriteService } from '../src/trader-wallet/trader-wallet-write.service';
import { TraderWalletStatementService } from '../src/trader-wallet/trader-wallet-statement.service';
import { TraderDueService } from '../src/trader-wallet/trader-due.service';
import type { TraderWalletTxnListArgs } from '../src/trader-wallet/trader-wallet.models';
import { WalletService } from '../src/wallet/wallet.service';
import { WalletWriteService } from '../src/wallet/wallet-write.service';
import { describe, statementFilter, WalletStatementService } from '../src/wallet/wallet-statement.service';
import type { WalletTxnListArgs } from '../src/wallet/wallet.models';
import type { CreateManualWalletTxnInput } from '../src/wallet/manual-txn';

let failures = 0;
let passed = 0;
function check(label: string, got: unknown, want: unknown): void {
  const text = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (typeof x === 'bigint' ? x.toString() : x));
  const a = text(got);
  const b = text(want);
  if (a === b) {
    passed += 1;
    console.log(`  ok    ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL  ${label}\n          got  ${a}\n          want ${b}`);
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
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const cache = app.get(CacheService);
  const orders = app.get(OrderMutationsService);
  const wallet = app.get(TraderWalletService);
  const write = app.get(TraderWalletWriteService);
  const statements = app.get(TraderWalletStatementService);
  const dues = app.get(TraderDueService);
  const tag = Date.now().toString(36);
  const before140 = new Date(Date.now() - 3 * 86_400_000);
  const actor = 1n;

  // ── Fixtures ───────────────────────────────────────────────────────────────
  await db.users.upsert({
    where: { id: actor },
    create: { id: actor, first_name: 'E2E', last_name: 'Staff', username: 'e2e', email: 'e2e@example.test', updated_at: new Date() } as never,
    update: {},
  });
  const country = async (code: string, currencyCode: string, rate: string) => {
    const c = await db.country.upsert({
      where: { code },
      create: { code, nameEn: code, nameAr: code, nameRu: code, flagSvg: '', currencyCode, exchangeRate: rate },
      update: { exchangeRate: rate, currencyCode },
    });
    await db.countryFee.upsert({
      where: { countryId: c.id },
      create: { countryId: c.id, deliveryFee: 5, callcenterFee: 2, rtoFee: 3 },
      update: {},
    });
    return c;
  };
  const SA = await country('SA', 'SAR', '3.75');
  const KW = await country('KW', 'KWD', '0.307');
  const AE = await country('AE', 'AED', '3.6725');
  const EG = await country('EG', 'EGP', '48.5');
  const US = await country('US', 'USD', '1');

  const cat = await db.category.create({ data: { nameAr: 'c', nameEn: 'c', nameRu: 'c', slug: `c-${tag}` } });
  let n = 0;
  const code = (): string => {
    n += 1;
    return String.fromCharCode(65 + Math.floor(Math.random() * 26), 65 + Math.floor(Math.random() * 26), 65 + Math.floor(Math.random() * 26));
  };
  const trader = async (label: string): Promise<number> => {
    for (;;) {
      try {
        return (await db.trader.create({ data: { name: `${label} ${tag}`, code: code() } })).id;
      } catch {
        /* code taken, draw another */
      }
    }
  };
  const product = async (traders: number[]): Promise<number> => {
    n += 1;
    const p = await db.product.create({
      data: { titleAr: `p${n}`, titleEn: `p${n}`, titleRu: `p${n}`, slug: `p-${tag}-${n}`, categoryId: cat.id },
    });
    await db.productTrader.createMany({ data: traders.map((traderId) => ({ productId: p.id, traderId })) });
    return p.id;
  };
  const sku = async (productId: number, c: { id: number }, traderId: number | null = null): Promise<{ id: bigint; productId: number }> => {
    n += 1;
    await db.productCountryOffer.upsert({
      where: { productId_countryId: { productId, countryId: c.id } } as never,
      create: { productId, countryId: c.id, shipsFromCountryId: c.id },
      update: {},
    });
    const l = await db.skuList.create({ data: { countryId: c.id, code: `${tag}-${n}`, productId } });
    const s = await db.productSku.create({
      data: { productId, countryId: c.id, skuListId: l.id, traderId, varietyKey: `v${n}`, traderPrice: 20, stock: 1000 } as never,
    });
    return { id: s.id, productId };
  };
  type Sku = { id: bigint; productId: number };
  const order = async (
    c: { id: number; currencyCode: string; exchangeRate: unknown },
    items: Array<[Sku, number, string?]>,
    over: Record<string, unknown> = {},
  ): Promise<bigint> => {
    const o = await db.order.create({
      data: {
        type: 'drop_shipping', status: 'delivered', deliveredAt: new Date(),
        countryId: c.id, currencyCode: c.currencyCode, exchangeRate: c.exchangeRate,
        merchantId: 900n, stockManaged: true, financeManaged: true,
        clientName: 'Test', clientPhone: '+966500000000',
        primaryTotal: 300, grandTotal: 300, finalTotal: 300,
        ...over,
      } as never,
    });
    for (const [s, qty, kind] of items) {
      await db.orderItem.create({
        data: { orderId: o.id, skuId: s.id, productId: s.productId, kind: (kind ?? 'primary') as never, qty, unitCost: 20 },
      });
    }
    return o.id;
  };
  const pay = async (...ids: bigint[]) => orders.bulkMarkPaid(ids, actor);
  const rows = async (orderId: bigint) =>
    (await db.traderWalletTxn.findMany({ where: { orderId }, orderBy: { id: 'asc' } })).map((r) =>
      [r.traderId, r.kind, r.status, r.qty, `${r.grossSrc.toFixed(2)} ${r.currencyCode}`, r.grossBase.toFixed(2)].join('|'),
    );
  const money = async (id: number) => {
    await cache.bumpVersion(WALLET_LIST_NS); // fixtures are written behind the services' back
    const o = await wallet.overview(list(id));
    return [`${o.dueSrc} ${o.currencyCode}`, o.withdrawnSrc, o.availableSrc, o.availableBase];
  };
  const stages = async (id: number) => {
    await cache.bumpVersion(WALLET_LIST_NS);
    const o = await wallet.overview(list(id));
    return [o.dispatching, o.delivered, o.returned].map((s) => `${s.pieces}:${s.src} ${s.currencyCode}`);
  };
  const key = (): string => {
    n += 1;
    return `key-${tag}-${n}`;
  };
  const withdraw = (traderId: number, amount: string, currencyCode: string, idemKey = key()) =>
    write.withdraw({ traderId, amount, currencyCode, note: null, proofPath: null, idemKey }, actor);
  const list = (traderId: number, over: object = {}) =>
    ({ page: 1, perPage: 50, datePreset: 'all', dir: 'desc', traderId, ...over }) as unknown as TraderWalletTxnListArgs;

  const A = await trader('A');
  const B = await trader('B');

  // ── 1. Due amounts dialog ──────────────────────────────────────────────────
  console.log('\n1. Due Trader dialog');
  const P = await product([A]);
  const sa1 = await sku(P, SA);
  const sa2 = await sku(P, SA);
  const kw1 = await sku(P, KW);
  const ae1 = await sku(P, AE);
  const d0 = await dues.get(P);
  check('one row per country, not per SKU, in each country currency', d0.rows.map((r) => `${r.countryCode}:${r.amount}:${r.currencyCode}`).sort(), ['AE:null:AED', 'KW:null:KWD', 'SA:null:SAR']);
  check('trader shown, and paid', [d0.traders.map((t) => t.id), d0.traderId], [[A], A]);
  await dues.save({ productId: P, rows: [
    { countryId: SA.id, amount: '10', currencyCode: 'SAR' },
    { countryId: KW.id, amount: '1.25', currencyCode: 'KWD' },
    { countryId: AE.id, amount: '12', currencyCode: 'SAR' },
  ] }, actor);
  const d1 = await dues.get(P);
  check('saved, with an edited currency on UAE', d1.rows.map((r) => `${r.countryCode}:${r.amount}:${r.currencyCode}`).sort(), ['AE:12.00:SAR', 'KW:1.25:KWD', 'SA:10.00:SAR']);
  await refused('a country the product is not sold in', () => dues.save({ productId: P, rows: [{ countryId: EG.id, amount: '1', currencyCode: 'EGP' }] }, actor), 'not sold');
  await refused('a currency without a rate', () => dues.save({ productId: P, rows: [{ countryId: SA.id, amount: '1', currencyCode: 'ZZZ' }] }, actor), 'no exchange rate');

  // ── 2. Paid orders in several countries ────────────────────────────────────
  console.log('\n2. Set as paid, several countries');
  const o1 = await order(SA, [[sa1, 3]]);
  check('delivered but unpaid: nothing earned yet', await rows(o1), []);
  check('cards before any payment', await money(A), ['0.00 SAR', '0.00', '0.00', '0.00']);
  check('delivered pill shows the estimate', await stages(A), ['0:0.00 SAR', '3:30.00 SAR', '0:0.00 SAR']);
  check('paid', (await pay(o1)).failed, 0);
  check('3 pieces x 10 SAR = 30 SAR = $8.00', await rows(o1), [`${A}|order|approved|3|30.00 SAR|8.00`]);
  await pay(o1);
  check('paying twice credits once', (await rows(o1)).length, 1);
  check('one currency: the wallet is in SAR', await money(A), ['30.00 SAR', '0.00', '30.00', '8.00']);

  const oAe = await order(AE, [[ae1, 2]]);
  await pay(oAe);
  check('UAE order due in SAR uses the SAR rate, not AED', await rows(oAe), [`${A}|order|approved|2|24.00 SAR|6.40`]);
  check('still one currency', await money(A), ['54.00 SAR', '0.00', '54.00', '14.40']);

  const oKw = await order(KW, [[kw1, 2]]);
  await pay(oKw);
  check('Kuwait: 2.50 KWD = $8.14', await rows(oKw), [`${A}|order|approved|2|2.50 KWD|8.14`]);
  check('mixed currencies: the wallet is in USD', await money(A), ['22.54 USD', '0.00', '22.54', '22.54']);

  const oMix = await order(SA, [[sa1, 1], [sa2, 2, 'up_sell'], [sa1, 1, 'free_gift']]);
  await pay(oMix);
  check('every SKU of the country pays the same, all pieces count', await rows(oMix), [`${A}|order|approved|4|40.00 SAR|10.67`]);

  // ── 3. Nobody to pay / who to pay ──────────────────────────────────────────
  console.log('\n3. Which trader is paid');
  const noTrader = await product([]);
  const nt = await sku(noTrader, SA);
  await dues.save({ productId: noTrader, rows: [{ countryId: SA.id, amount: '10', currencyCode: 'SAR' }] }, actor);
  const oNt = await order(SA, [[nt, 5]]);
  check('order without a trader is still paid', (await pay(oNt)).failed, 0);
  check('no trader: nothing is sent', await rows(oNt), []);

  const noDue = await product([A]);
  const nd = await sku(noDue, SA);
  const oNd = await order(SA, [[nd, 1]]);
  await pay(oNd);
  check('trader but no amount set: nothing', await rows(oNd), []);

  const two = await product([A, B]);
  const tB = await sku(two, SA, B);
  const tNone = await sku(two, SA);
  const seven = [{ countryId: SA.id, amount: '7', currencyCode: 'SAR' }];
  await refused('two traders: the amount needs a chosen one', () => dues.save({ productId: two, rows: seven }, actor), 'Choose');
  await refused('a trader who is not on the product', () => dues.save({ productId: noDue, traderId: B, rows: [] }, actor), 'not linked');
  await dues.save({ productId: two, traderId: B, rows: seven }, actor);
  const oTwo = await order(SA, [[tB, 1], [tNone, 1, 'up_sell']]);
  await pay(oTwo);
  check('two traders: the chosen one is paid for every SKU', await rows(oTwo), [`${B}|order|approved|2|14.00 SAR|3.73`]);

  // The owner's case: amount saved for one trader, a second one linked later.
  const Pav = await trader('Pavel');
  const Other = await trader('Other');
  const gram = await product([Pav]);
  const gs = await sku(gram, SA);
  await dues.save({ productId: gram, rows: [{ countryId: SA.id, amount: '1.20', currencyCode: 'SAR' }] }, actor);
  await db.productTrader.create({ data: { productId: gram, traderId: Other } });
  const running = await order(SA, [[gs, 5]]);
  await db.order.update({ where: { id: running }, data: { status: 'dip' } });
  const oGram = await order(SA, [[gs, 4]]);
  await pay(oGram);
  check('second trader linked later: the first is still paid', await rows(oGram), [`${Pav}|order|approved|4|4.80 SAR|1.28`]);
  check('the dialog still names him', (await dues.get(gram)).traderId, Pav);
  check('his cards: running and delivered pieces', (await stages(Pav)).slice(0, 2), ['5:6.00 SAR', '4:4.80 SAR']);
  check('the second trader has none of it', (await stages(Other)).map((x) => x.split(' ')[0]), ['0:0.00', '0:0.00', '0:0.00']);
  await dues.save({ productId: gram, traderId: Other, rows: [] }, actor);
  const oSwitch = await order(SA, [[gs, 1]]);
  await pay(oSwitch);
  check('chosen trader changed: the next order pays the new one', await rows(oSwitch), [`${Other}|order|approved|1|1.20 SAR|0.32`]);
  check('and what the first one earned stays his', (await stages(Pav))[1], '4:4.80 SAR');
  await db.productTrader.deleteMany({ where: { productId: gram, traderId: Other } });
  const oLeft = await order(SA, [[gs, 1]]);
  await pay(oLeft);
  check('chosen trader removed from the product: the only one left is paid', await rows(oLeft), [`${Pav}|order|approved|1|1.20 SAR|0.32`]);

  const gone = await trader('Gone');
  const archived = await product([gone]);
  const ar = await sku(archived, SA);
  await dues.save({ productId: archived, rows: [{ countryId: SA.id, amount: '9', currencyCode: 'SAR' }] }, actor);
  await db.trader.update({ where: { id: gone }, data: { deletedAt: new Date() } });
  const oAr = await order(SA, [[ar, 1]]);
  await pay(oAr);
  check('archived trader: nothing', await rows(oAr), []);

  const oBoth = await order(SA, [[sa1, 1], [tB, 2, 'cross_sell'], [nt, 1, 'up_sell']]);
  await pay(oBoth);
  check('one order, two traders, each their own', await rows(oBoth), [`${A}|order|approved|1|10.00 SAR|2.67`, `${B}|order|approved|2|14.00 SAR|3.73`]);

  // ── 4. Refund ──────────────────────────────────────────────────────────────
  console.log('\n4. Refund');
  const C = await trader('C');
  const PC = await product([C]);
  const c1 = await sku(PC, SA);
  const cKw = await sku(PC, KW);
  await dues.save({ productId: PC, rows: [
    { countryId: SA.id, amount: '10', currencyCode: 'SAR' },
    { countryId: KW.id, amount: '2', currencyCode: 'KWD' },
  ] }, actor);
  const r1 = await order(SA, [[c1, 3]]);
  const r2 = await order(SA, [[c1, 1]]);
  await pay(r1, r2);
  await dues.save({ productId: PC, rows: [{ countryId: SA.id, amount: '99', currencyCode: 'KWD' }] }, actor);
  await db.country.update({ where: { id: SA.id }, data: { exchangeRate: '4.10' } });
  check('a later price or rate change moves nothing earned', await money(C), ['40.00 SAR', '0.00', '40.00', '10.67']);
  check('refund works', (await orders.bulkRefund([r1], actor)).failed, 0);
  check('the exact same amount comes back, despite the new price and rate', await rows(r1), [`${C}|order|approved|3|30.00 SAR|8.00`, `${C}|refund|approved|-3|-30.00 SAR|-8.00`]);
  await orders.bulkRefund([r1], actor);
  check('refunding twice takes it once', (await rows(r1)).length, 2);
  check('balance after refund', await money(C), ['10.00 SAR', '0.00', '10.00', '2.67']);
  check('pieces moved to returned', await stages(C), ['0:0.00 SAR', '1:10.00 SAR', '3:30.00 SAR']);
  await db.country.update({ where: { id: SA.id }, data: { exchangeRate: '3.75' } });
  await dues.save({ productId: PC, rows: [{ countryId: SA.id, amount: '10', currencyCode: 'SAR' }] }, actor);

  // ── 5. Reset ───────────────────────────────────────────────────────────────
  console.log('\n5. Reset');
  await orders.bulkReset([r1], actor);
  check('reset after refund leaves zero, not minus', await money(C), ['10.00 SAR', '0.00', '10.00', '2.67']);
  check('both rows rejected', (await rows(r1)).map((x) => x.split('|')[2]), ['rejected', 'rejected']);
  await orders.bulkReset([r2], actor);
  check('reset of a paid order takes it back', await money(C), ['0.00 USD', '0.00', '0.00', '0.00']);
  await db.order.update({ where: { id: r2 }, data: { status: 'delivered', deliveredAt: new Date() } });
  await pay(r2);
  check('delivered and paid again: earned once', await money(C), ['10.00 SAR', '0.00', '10.00', '2.67']);

  // ── 6. Review ──────────────────────────────────────────────────────────────
  console.log('\n6. Hold, reject, approve, correct');
  const live = async (o: bigint) => (await db.traderWalletTxn.findFirstOrThrow({ where: { orderId: o, kind: 'order', status: { not: 'rejected' } } })).id;
  let t = await live(r2);
  await write.setStatus(t, 'pending', actor, 'check');
  check('on hold does not count', await money(C), ['0.00 SAR', '0.00', '0.00', '0.00']);
  await write.setStatus(t, 'rejected', actor, 'no');
  await write.setStatus(t, 'approved', actor, null);
  check('approved again counts once', await money(C), ['10.00 SAR', '0.00', '10.00', '2.67']);
  const fixed = await write.correct(t, '15.50', 'wrong price', actor);
  check('corrected amount replaces the old one', await money(C), ['15.50 SAR', '0.00', '15.50', '4.13']);
  await refused('the replaced row cannot be approved back', () => write.setStatus(t, 'approved', actor, null), 'replaced by');
  await refused('nor corrected again', () => write.correct(t, '1', 'x', actor), 'live order payout');
  await refused('same amount is refused', () => write.correct(fixed, '15.5', 'x', actor), 'same as the old');
  check('pieces are not doubled by a correction', (await stages(C))[1], '1:15.50 SAR');
  await orders.bulkRefund([r2], actor);
  check('refund mirrors the corrected amount', await money(C), ['0.00 SAR', '0.00', '0.00', '0.00']);
  await refused('a refunded order cannot be rejected (would take it twice)', () => write.setStatus(fixed, 'rejected', actor, null), 'no longer paid');
  const refundRow = await db.traderWalletTxn.findFirstOrThrow({ where: { orderId: r2, kind: 'refund' } });
  await refused('a refund row has no status buttons', () => write.setStatus(refundRow.id, 'rejected', actor, null), 'follows its order');

  const h = await order(SA, [[c1, 2]]);
  await pay(h);
  t = await live(h);
  await write.setStatus(t, 'pending', actor, null);
  await orders.bulkRefund([h], actor);
  check('refund of a held credit: rejected, no mirror, balance zero', [await rows(h), await money(C)], [[`${C}|order|rejected|2|20.00 SAR|5.33`], ['0.00 SAR', '0.00', '0.00', '0.00']]);

  // ── 7. Withdrawals ─────────────────────────────────────────────────────────
  console.log('\n7. Withdrawals');
  await refused('empty wallet', () => withdraw(C, '1', 'SAR'), 'balance');
  const w = [await order(SA, [[c1, 4]]), await order(SA, [[c1, 6]])];
  await pay(...w);
  check('100 SAR available', await money(C), ['100.00 SAR', '0.00', '100.00', '26.67']);
  await refused('more than available', () => withdraw(C, '100.01', 'SAR'), 'available balance is 100.00 SAR');
  await refused('wrong currency', () => withdraw(C, '10', 'USD'), 'just changed');
  const k = key();
  const w1 = await withdraw(C, '40', 'SAR', k);
  check('same request twice pays once', await withdraw(C, '40', 'SAR', k), w1);
  await refused('same key, other amount', () => withdraw(C, '41', 'SAR', k), 'already used');
  check('after 40', await money(C), ['100.00 SAR', '40.00', '60.00', '16.00']);
  const race = await Promise.allSettled(Array.from({ length: 8 }, () => withdraw(C, '25', 'SAR')));
  check('8 at once for 25 from 60: only 2 pass', race.filter((x) => x.status === 'fulfilled').length, 2);
  check('never below zero', await money(C), ['100.00 SAR', '90.00', '10.00', '2.67']);
  const last = await withdraw(C, '10', 'SAR');
  check('taking the rest empties both currencies', await money(C), ['100.00 SAR', '100.00', '0.00', '0.00']);
  await write.setStatus(last, 'rejected', actor, 'bank sent it back');
  check('a rejected withdrawal returns the money', await money(C), ['100.00 SAR', '90.00', '10.00', '2.67']);
  await withdraw(C, '5', 'SAR');
  await refused('it cannot be approved once the balance is spent', () => write.setStatus(last, 'approved', actor, null), 'no longer covers');
  await refused('a withdrawal cannot be on hold', () => write.setStatus(last, 'pending', actor, null), 'approved or rejected');
  await orders.bulkRefund([w[1]], actor);
  check('refund after withdrawal: the trader owes it', await money(C), ['40.00 SAR', '95.00', '-55.00', '-14.67']);
  await refused('nothing to withdraw while negative', () => withdraw(C, '1', 'SAR'), 'balance');
  const kwOrder = await order(KW, [[cKw, 10]]);
  await pay(kwOrder);
  check('a second currency turns the wallet to USD', await money(C), ['75.82 USD', '25.34', '50.48', '50.48']);
  await withdraw(C, '50.48', 'USD');
  check('withdraw all in USD', await money(C), ['75.82 USD', '75.82', '0.00', '0.00']);

  // ── 8. Cards: pieces ───────────────────────────────────────────────────────
  console.log('\n8. Cards and pop-ups');
  const E = await trader('E');
  const PE = await product([E]);
  const eg = await sku(PE, EG);
  const us = await sku(PE, US);
  await dues.save({ productId: PE, rows: [{ countryId: EG.id, amount: '97', currencyCode: 'EGP' }] }, actor);
  await order(EG, [[eg, 2]], { status: 'wfd' });
  await order(EG, [[eg, 3]], { status: 'dip' });
  await order(EG, [[eg, 7]], { status: 'confirmed' });
  await order(EG, [[eg, 4]], { status: 'returned', returnedAt: new Date() });
  // History from before the wallet existed counts too.
  await order(EG, [[eg, 100]], { deliveredAt: before140 });
  await order(EG, [[eg, 200]], { deliveredAt: before140, payment: 'paid', paidAt: before140 });
  await order(EG, [[eg, 300]], { deliveredAt: null });
  await order(EG, [[eg, 400]], { status: 'returned', deliveredAt: before140, returnedAt: before140 });
  await order(EG, [[eg, 9]], { status: 'cancelled' });
  await order(EG, [[eg, 1]], { financeManaged: false });
  await order(EG, [[eg, 8]], { payment: 'paid', paidAt: new Date() });
  const ePaid = await order(EG, [[eg, 5]]);
  await pay(ePaid);
  check('dispatching = wfd + dip, delivered, returned; old paid orders count pieces, not money', await stages(E), ['5:485.00 EGP', '614:39285.00 EGP', '404:39188.00 EGP']);
  check('Due counts only what was credited', await money(E), ['485.00 EGP', '0.00', '485.00', '10.00']);
  const late = await order(EG, [[eg, 6]], { deliveredAt: before140 });
  check('delivered before, not paid yet: counted', (await stages(E))[1], '620:39867.00 EGP');
  await pay(late);
  check('setting it as paid does not count it twice', (await stages(E))[1], '620:39867.00 EGP');
  await db.traderWalletTxn.deleteMany({ where: { orderId: late } });
  await order(US, [[us, 2]], { status: 'dip' });
  const disp = await wallet.dispatched(E);
  const transit = (r: (typeof disp.rows)[number]) => `${r.status}:${r.items.reduce((n, i) => n + i.qty, 0)}:${r.amounts.map((a) => `${a.amount} ${a.currencyCode}`).join(',')}`;
  check('transit pop-up: unpaid only, delivered first, then wfd / dip', disp.rows.map(transit), ['delivered:1:', 'delivered:300:29100.00 EGP', 'delivered:100:9700.00 EGP', 'dip:2:', 'dip:3:291.00 EGP', 'wfd:2:194.00 EGP']);
  check('its totals', disp.totals, [{ currencyCode: null, count: 2, qty: 3, amount: null }, { currencyCode: 'EGP', count: 4, qty: 405, amount: '39285.00' }]);
  await cache.bumpVersion(WALLET_LIST_NS);
  check('the Transit button counts the same pieces', (await wallet.overview(list(E))).transitPieces, 408);

  // The link moves to another trader: earned money and pieces stay where they were.
  const F = await trader('F');
  await db.productTrader.deleteMany({ where: { productId: PE } });
  await db.productTrader.create({ data: { productId: PE, traderId: F } });
  check('relinked product: old trader keeps what was earned', [await money(E), (await stages(E))[1]], [['485.00 EGP', '0.00', '485.00', '10.00'], '5:485.00 EGP']);
  check('new trader starts from the rest, nothing counted twice', (await stages(F))[1], '615:38800.00 EGP');

  // ── 8b. /traders list, delivered table, orders filter and export ───────────
  console.log('\n8b. List widgets, delivered table, orders Trader filter');
  {
  const G = await trader('G');
  const H = await trader('H');
  const PG = await product([G]);
  const PG2 = await product([G]);
  const g1 = await sku(PG, SA);
  const g2 = await sku(PG2, SA);
  const foreign = await sku(await product([B]), SA);
  await dues.save({ productId: PG, rows: [{ countryId: SA.id, amount: '10', currencyCode: 'SAR' }] }, actor);
  await dues.save({ productId: PG2, rows: [{ countryId: SA.id, amount: '5', currencyCode: 'SAR' }] }, actor);
  const codeOf = async (s: Sku) => (await db.productSku.findUniqueOrThrow({ where: { id: s.id }, select: { skuList: { select: { code: true } } } })).skuList.code;
  const [c1, c2] = [await codeOf(g1), await codeOf(g2)];
  const gPaid = await order(SA, [[g1, 1]], { deliveredAt: new Date(Date.now() - 3_600_000) });
  await pay(gPaid);
  const gOpen = await order(SA, [[g1, 2], [g1, 3, 'up_sell'], [g2, 1, 'cross_sell'], [foreign, 4, 'up_sell']]);
  const gWfd = await order(SA, [[g1, 6]], { status: 'wfd', deliveredAt: null });
  const gBack = await order(SA, [[g1, 7]], { status: 'returned', returnedAt: new Date() });
  await cache.bumpVersion(WALLET_LIST_NS);

  const [stat] = await wallet.listStats([G]);
  check('list: balance', `${stat.availableSrc} ${stat.currencyCode}`, '10.00 SAR');
  check('list: orders / pieces per stage, only his lines', [stat.delivered, stat.dispatching, stat.returned].map((s) => `${s.orders}/${s.pieces}`), ['2/7', '1/6', '1/7']);
  check('list: unknown id ignored', (await wallet.listStats([999999])).length, 0);
  const noProducts = await trader('NP');
  const noOrders = await trader('NO');
  await product([noOrders]);
  check(
    'status: active with orders, idle without, inactive with no product',
    await wallet.statuses([G, noOrders, noProducts]).then((r) => [G, noOrders, noProducts].map((id) => r.find((s) => s.traderId === id)?.status)),
    ['active', 'idle', 'inactive'],
  );

  const dl = await wallet.delivered(list(G));
  check('delivered table: totals cover every page', [dl.totalPieces, dl.totalAmounts.length > 0], [dl.rows.reduce((n, r) => n + r.items.reduce((m, i) => m + i.qty, 0), 0), true]);
  const view = (r: (typeof dl.rows)[number]) => [r.orderId, r.items.map((i) => `${i.sku} x${i.qty}`).join(','), r.amounts.map((a) => `${a.amount} ${a.currencyCode}`).join(','), r.paid];
  check('delivered table: same SKU merged, other traders left out', dl.rows.map(view), [
    [gOpen.toString(), `${c1} x5,${c2} x1`, '55.00 SAR', false],
    [gPaid.toString(), `${c1} x1`, '10.00 SAR', true],
  ]);
  check('delivered table: matches the card pieces', dl.rows.flatMap((r) => r.items).reduce((n, i) => n + i.qty, 0), 7);
  const p2 = await wallet.delivered(list(G, { perPage: 1, page: 2 }));
  check('delivered table: paginated', [p2.pageInfo.total, p2.rows.map((r) => r.orderId)], [2, [gPaid.toString()]]);
  check('delivered table: order filter', (await wallet.delivered(list(G, { orderIds: [String(gOpen)] }))).rows.length, 1);
  check('delivered table: product filter narrows lines and money', (await wallet.delivered(list(G, { productIds: [PG2] }))).rows.map(view), [[gOpen.toString(), `${c2} x1`, '5.00 SAR', false]]);
  check('delivered table: "refunded" type shows none', (await wallet.delivered(list(G, { kind: 'refund' }))).rows.length, 0);
  check('export sheet holds every delivered order', (await wallet.deliveredForExport(list(G, { perPage: 1 }))).length, 2);
  check('transit: the paid order is gone, delivered first', (await wallet.dispatched(G)).rows.map((r) => r.status), ['delivered', 'wfd']);
  await write.correct(await live(gPaid), '4', 'x', actor);
  await cache.bumpVersion(WALLET_LIST_NS);
  check('a corrected credit shows the corrected amount', (await wallet.delivered(list(G))).rows.map((r) => r.amounts[0]?.amount), ['55.00', '4.00']);

  const queue = app.get(OrdersService);
  const boss = { id: actor, canViewAll: true };
  const q = (over: object) => ({ page: 1, perPage: 100, datePreset: 'all', ...over }) as never;
  const idsFor = async (over: object) => (await queue.list(boss, q(over))).rows.map((r) => String(r.id)).sort();
  check('orders filter by trader', await idsFor({ traderId: G }), [gPaid, gOpen, gWfd, gBack].map(String).sort());
  check('a trader with no products matches nothing', await idsFor({ traderId: H }), []);
  check('two traders on a product: the paid one only', [(await idsFor({ traderId: B })).includes(String(oTwo)), (await idsFor({ traderId: A })).includes(String(oTwo))], [true, false]);
  check('status tabs follow the filter', (await queue.counts(boss, q({ traderId: G }))).reduce((n: number, c: { count: number }) => n + c.count, 0), 4);
  check('reversed filter excludes', (await idsFor({ traderId: G, exclude: ['trader'] })).includes(String(gOpen)), false);
  const sheet = await queue.exportPage(boss, q({ traderId: G, ids: [String(gOpen)] }), 1, 50);
  const nameOf = async (id: number) => (await db.trader.findUniqueOrThrow({ where: { id } })).name;
  check('export: trader name per line', sheet.rows.map((r) => (r as { trader: string }).trader), [await nameOf(G), await nameOf(G), await nameOf(B), await nameOf(G)]);
  }

  // ── 9. List, totals, detail, statement ─────────────────────────────────────
  console.log('\n9. Table, details, statement');
  const all = await wallet.list(list(C));
  check('list holds every row', all.pageInfo.total, await db.traderWalletTxn.count({ where: { traderId: C } }));
  check('filter by kind', (await wallet.list(list(C, { kind: 'refund' }))).rows.every((r) => r.kind === 'refund'), true);
  check('filter by country', (await wallet.list(list(C, { countryIds: [KW.id] }))).rows.map((r) => r.orderId), [kwOrder.toString()]);
  check('search by order number', (await wallet.list(list(C, { search: `#${kwOrder}` }))).rows.length, 1);
  check('country options', (await wallet.countries(C)).map((c) => c.code).sort(), ['KW', 'SA']);
  const tot = await wallet.totals(list(C));
  check('totals in USD equal the available balance', tot.reduce((a, x) => a + Number(x.amountBase), 0).toFixed(2), '0.00');
  const det = await wallet.detail((await live(kwOrder)).toString());
  check('detail lines', det.lines.map((l) => `${l.qty}x${l.unit}=${l.total}`), ['10x2.00=20.00']);
  check('balance around the row', [det.balanceBeforeBase, det.balanceAfterBase], ['-14.67', '50.48']);
  check('review allowed while the order is paid', [det.canReview, det.canCorrect], [true, true]);
  const st = await statements.compute(list(C));
  check('statement adds up', [st.opening.toFixed(2), st.closing.toFixed(2), st.lines.at(-1)?.balance.toFixed(2)], ['0.00', '0.00', '0.00']);
  const stF = await statements.compute(list(C, { kind: 'withdrawal' }));
  check('filtered statement keeps the real closing balance', [stF.filtered, stF.closing.toFixed(2), stF.lines.every((l) => l.txn.kind === 'withdrawal')], [true, '0.00', true]);

  // ── 10. The merchant wallet is untouched ───────────────────────────────────
  console.log('\n10. Merchant wallet isolation');
  const merchantRow = async (o: bigint) =>
    (await db.walletTxn.findMany({ where: { orderId: o } })).map((r) => [r.kind, r.status, r.grossBase.toFixed(2), r.grossSrc?.toFixed(2)].join('|'));
  const withT = await order(SA, [[sa1, 2]]);
  const without = await order(SA, [[nt, 2]]);
  await pay(withT, without);
  check('merchant earns the same with or without a trader', await merchantRow(withT), await merchantRow(without));
  check('and it is a real amount', (await merchantRow(withT)).length, 1);
  const dump = async () => JSON.stringify([await db.walletTxn.findMany(), await db.walletRollup.findMany(), await db.orderLedger.findMany({ orderBy: { id: 'asc' } } as never)], (_k, v: unknown) => (typeof v === 'bigint' ? v.toString() : v));
  const before = await dump();
  const tA = await live(withT);
  await write.setStatus(tA, 'pending', actor, null);
  await write.setStatus(tA, 'approved', actor, null);
  await write.correct(tA, '3', 'x', actor);
  await withdraw(A, '1', 'USD');
  check('trader actions change nothing in the merchant wallet or ledger', (await dump()) === before, true);
  await orders.bulkRefund([withT, without], actor);
  check('refunds match too', await merchantRow(withT), await merchantRow(without));

  // ── 11. Concurrency on orders ──────────────────────────────────────────────
  console.log('\n11. Races');
  const many = await Promise.all(Array.from({ length: 12 }, () => order(SA, [[c1, 1]])));
  await Promise.all([pay(...many), pay(...many), withdraw(C, '0.01', 'USD').catch(() => null)]);
  check('two people pay the same 12 orders: 12 credits', await db.traderWalletTxn.count({ where: { orderId: { in: many } } }), 12);
  await Promise.all([orders.bulkRefund(many, actor), orders.bulkRefund(many, actor), orders.bulkReset(many.slice(0, 6), actor)]);
  const net = await db.traderWalletTxn.aggregate({ where: { orderId: { in: many }, status: 'approved' }, _sum: { grossBase: true, grossSrc: true, qty: true } });
  check('refund and reset at once: net exactly zero', [Number(net._sum.grossBase ?? 0), Number(net._sum.grossSrc ?? 0), net._sum.qty ?? 0], [0, 0, 0]);

  // ── 12. Manual transactions (141), both wallets ────────────────────────────
  console.log('\n12. Compensate / Deduct');
  const mWallet = app.get(WalletService);
  const mWrite = app.get(WalletWriteService);
  const mStatements = app.get(WalletStatementService);
  const role = await db.roles.upsert({
    where: { key: 'merchant' },
    create: { key: 'merchant', name: 'Merchant', updated_at: new Date() } as never,
    update: {},
  });
  const merchant = async (): Promise<bigint> => {
    n += 1;
    const u = await db.users.create({
      data: { first_name: 'M', last_name: `${n}`, username: `m-${tag}-${n}`, email: `m-${tag}-${n}@example.test`, updated_at: new Date() } as never,
    });
    await db.user_roles.create({ data: { user_id: u.id, role_id: role.id } as never });
    return u.id;
  };
  let keys = 0;
  const newKey = (): string => `${tag}-manual-${(keys += 1)}`;
  type Extra = { details?: Array<{ key: string; value: string }>; proofPath?: string; idemKey?: string };
  const give = (userId: bigint, type: string, amount: string, currencyCode: string, x: Extra = {}) =>
    mWrite.createManual({ userId: userId.toString(), type, amount, currencyCode, idemKey: newKey(), ...x } as CreateManualWalletTxnInput, actor);
  const giveT = (traderId: number, type: string, amount: string, currencyCode: string, x: Extra = {}) =>
    write.createManual({ traderId: String(traderId), type, amount, currencyCode, idemKey: newKey(), ...x } as never, actor);
  const staff = { id: actor, canViewAll: true } as never;
  const card = async (u: bigint): Promise<string> => {
    const o = await mWallet.overview(staff, u.toString());
    const roll = await db.walletRollup.findUnique({ where: { userId: u } });
    // The card, the real balance and their agreement, in one string.
    return `${o.withdrawnLocal} ${o.withdrawnCurrency} / ${o.withdrawnBase} / ${roll?.withdrawnBase.toFixed(2) ?? 'none'}`;
  };
  const mList = (u: bigint, x: Record<string, unknown> = {}) =>
    mWallet.list(staff, { page: 1, perPage: 50, userId: u.toString(), ...x } as WalletTxnListArgs);

  // Merchant, from an empty wallet.
  const M1 = await merchant();
  await give(M1, 'compensate', '37.50', 'SAR', { details: [{ key: 'Reason', value: 'Lost parcel' }, { key: 'Ref', value: '٤٢' }], proofPath: '/uploads/invoice-proofs/a.pdf' });
  check('merchant: +37.50 SAR on an empty wallet', await card(M1), '37.50 SAR / 10.00 / 10.00');
  await give(M1, 'deduct', '7.50', 'SAR');
  check('merchant: then −7.50 SAR', await card(M1), '30.00 SAR / 8.00 / 8.00');
  const rowsUp = (await mList(M1, { category: 'compensate' })).rows;
  check('merchant: visible and filterable', rowsUp.map((r) => [r.kind, r.label, r.status, r.grossSrc, r.proofUrl, r.details]), [
    ['compensate', 'Compensation', 'approved', '37.50', '/uploads/invoice-proofs/a.pdf', [{ key: 'Reason', value: 'Lost parcel' }, { key: 'Ref', value: '٤٢' }]],
  ]);
  check('merchant: filter the other type', (await mList(M1, { category: 'deduct' })).rows.map((r) => [r.label, r.grossSrc]), [['Deduction', '-7.50']]);
  check('merchant: filter by source', (await mList(M1, { kind: 'deduct' })).rows.length, 1);
  check('merchant: search the word', [(await mList(M1, { search: 'compensation' })).rows.length, (await mList(M1, { search: 'deduct' })).rows.length], [1, 1]);
  const md = await mWallet.detail(staff, (await mList(M1, { category: 'deduct' })).rows[0].id);
  check('merchant: balance around the row', [md.balance.beforeBase, md.balance.changeBase, md.balance.afterBase], ['10.00', '-2.00', '8.00']);
  check('merchant: not editable', [md.correctionDraft, md.payment], [null, null]);
  const ms = await mStatements.compute(M1, {});
  check('merchant: statement', [ms.lines.map((l) => describe(l)), ms.closing?.toFixed(2)], [['Compensation · Reason: Lost parcel · Ref: ٤٢', 'Deduction'], '8.00']);
  const mf = await mStatements.compute(M1, {}, undefined, statementFilter({ category: 'deduct' } as WalletTxnListArgs));
  check('merchant: statement follows the type filter', mf.lines.map((l) => describe(l)), ['Deduction']);

  // Below zero, several currencies, races, repeats.
  await give(M1, 'deduct', '100', 'SAR');
  check('merchant: may go below zero', await card(M1), '-70.00 SAR / -18.67 / -18.67');
  check('merchant: shown as owing', (await mWallet.overview(staff, M1.toString())).isInvoice, true);
  await give(M1, 'compensate', '3.07', 'KWD');
  check('merchant: mixed currencies show USD', await card(M1), '-8.67 USD / -8.67 / -8.67');
  const M2 = await merchant();
  await Promise.all([...Array.from({ length: 15 }, () => give(M2, 'compensate', '10', 'USD')), ...Array.from({ length: 15 }, () => give(M2, 'deduct', '4', 'USD'))]);
  check('merchant: 30 at once on a new wallet', await card(M2), '90.00 USD / 90.00 / 90.00');
  const same = newKey();
  const ids = await Promise.all(Array.from({ length: 8 }, () => give(M2, 'compensate', '5', 'USD', { idemKey: same })));
  check('merchant: one form sent 8 times counts once', [new Set(ids.map(String)).size, await card(M2)], [1, '95.00 USD / 95.00 / 95.00']);
  await refused('merchant: the key cannot be reused', () => give(M2, 'deduct', '5', 'USD', { idemKey: same }), 'already used');
  await refused('merchant: unknown account', () => give(999999n, 'compensate', '5', 'USD'), 'does not exist');
  await refused('merchant: staff are not merchants', () => give(actor, 'compensate', '5', 'USD'), 'does not exist');
  await refused('merchant: currency without a rate', () => give(M2, 'compensate', '5', 'XXX'), 'exchange rate');
  await refused('merchant: less than a cent', () => give(M2, 'compensate', '0.10', 'EGP'), 'US cent');
  await refused('merchant: cannot be deleted', () => mWrite.deleteTxn(ids[0], actor), 'cannot be deleted');
  await refused('merchant: status is fixed', () => mWrite.setTxnStatus(ids[0], 'rejected', actor, null), '');
  check('merchant: refusals moved nothing', await card(M2), '95.00 USD / 95.00 / 95.00');

  // With a real paid order beside it.
  const oM = await order(SA, [[nt, 1]], { merchantId: M2 });
  const bare = (await db.walletRollup.findUnique({ where: { userId: M2 } }))!.withdrawnBase;
  await pay(oM);
  const earned = (await db.walletTxn.findFirstOrThrow({ where: { orderId: oM } })).grossBase;
  const real = (await db.walletRollup.findUnique({ where: { userId: M2 } }))!.withdrawnBase;
  check('merchant: order money adds on top', real.toFixed(2), bare.add(earned).toFixed(2));
  await orders.bulkRefund([oM], actor);
  check('merchant: a refund leaves the manual money alone', (await db.walletTxn.aggregate({ where: { userId: M2, kind: { in: ['compensate', 'deduct'] } }, _sum: { grossBase: true } }))._sum.grossBase?.toFixed(2), '95.00');

  // Trader.
  const T1 = await trader('T1');
  const avail = async (t: number): Promise<string[]> => {
    const o = await wallet.overview(list(t));
    return [`${o.availableSrc} ${o.currencyCode}`, o.availableBase, `${o.dueSrc}`, `${o.withdrawnSrc}`];
  };
  const merchantSide = await dump();
  const t1 = await giveT(T1, 'compensate', '10', 'KWD', { details: [{ key: 'Reason', value: 'Bonus' }] });
  check('trader: +10 KWD, the due card is untouched', await avail(T1), ['10.00 KWD', '32.57', '0.00', '0.00']);
  await giveT(T1, 'deduct', '4', 'KWD');
  check('trader: −4 KWD', (await avail(T1))[0], '6.00 KWD');
  check('trader: visible and filterable', (await wallet.list(list(T1, { kind: 'compensate' }))).rows.map((r) => [r.label, r.status, r.grossSrc, r.details]), [['Compensation', 'approved', '10.00', [{ key: 'Reason', value: 'Bonus' }]]]);
  const td = await wallet.detail(t1.toString());
  check('trader: details and no review buttons', [td.row.details?.length, td.canReview, td.canCorrect, td.balanceAfterSrc], [1, false, false, '10.00']);
  const ts = await statements.compute(list(T1));
  check('trader: statement adds up', [ts.lines.length, ts.closing.toFixed(2)], [2, (await avail(T1))[1]]);
  await withdraw(T1, '6', 'KWD');
  check('trader: compensation can be withdrawn', await avail(T1), ['0.00 KWD', '0.00', '0.00', '6.00']);
  await refused('trader: but not twice', () => withdraw(T1, '1', 'KWD'), '');
  await giveT(T1, 'deduct', '2', 'KWD');
  check('trader: may go below zero', (await avail(T1))[0], '-2.00 KWD');
  await refused('trader: status is fixed', () => write.setStatus(t1, 'rejected', actor, null), 'cannot change status');
  await refused('trader: cannot be corrected', () => write.correct(t1, '5', 'x', actor), '');
  await refused('trader: unknown trader', () => giveT(99999999, 'compensate', '5', 'USD'), '');
  const T2 = await trader('T2');
  const tk = newKey();
  await Promise.all([...Array.from({ length: 10 }, () => giveT(T2, 'compensate', '3', 'AED')), ...Array.from({ length: 10 }, () => giveT(T2, 'deduct', '1', 'AED')), ...Array.from({ length: 5 }, () => giveT(T2, 'compensate', '7', 'AED', { idemKey: tk }))]);
  check('trader: 25 at once, one of them a repeat', (await avail(T2))[0], '27.00 AED');
  check('trader rows change nothing for merchants', (await dump()) === merchantSide, true);
  const traderSide = JSON.stringify(await db.traderWalletTxn.count());
  await give(M2, 'compensate', '1', 'USD');
  check('merchant rows change nothing for traders', JSON.stringify(await db.traderWalletTxn.count()), traderSide);
  check('currency list', (await mWallet.currencies()).map((c) => c.code), ['AED', 'EGP', 'KWD', 'SAR', 'USD']);

  // ── 13. Filters drive the cards ────────────────────────────────────────────
  console.log('\n13. Filters on the cards');
  const G = await trader('G');
  const PG1 = await product([G]);
  const PG2 = await product([G]);
  await product([A]); // another trader's product
  const g1 = await sku(PG1, SA);
  const g2 = await sku(PG2, SA);
  const g1eg = await sku(PG1, EG);
  await dues.save({ productId: PG1, rows: [{ countryId: SA.id, amount: '1.2', currencyCode: 'SAR' }, { countryId: EG.id, amount: '10', currencyCode: 'EGP' }] }, actor);
  await dues.save({ productId: PG2, rows: [{ countryId: SA.id, amount: '5', currencyCode: 'SAR' }] }, actor);
  const both = await order(SA, [[g1, 6], [g2, 2]]); // 7.20 + 10.00
  const egOrder = await order(EG, [[g1eg, 4]]); // 40 EGP
  const back = await order(SA, [[g2, 3]]); // 15.00, refunded below
  await pay(both, egOrder, back);
  await orders.bulkRefund([back], actor);
  await order(SA, [[g1, 5]], { status: 'dip', dipAt: new Date() });
  await order(SA, [[g2, 7]], { status: 'wfd', wfdAt: before140 });
  await order(SA, [[g1, 9]], { deliveredAt: before140 });
  await giveT(G, 'compensate', '3', 'SAR');
  await withdraw(G, '1', 'USD');
  const cards = async (over: object = {}) => {
    await cache.bumpVersion(WALLET_LIST_NS);
    const o = await wallet.overview(list(G, over));
    return [o.currencyCode, o.dueSrc, o.withdrawnSrc, o.availableSrc, o.dispatching.pieces, o.delivered.pieces, o.returned.pieces];
  };
  check('products offered: only this trader\'s', (await wallet.products(G)).map((p) => p.id).sort((a, b) => a - b), [PG1, PG2].sort((a, b) => a - b));
  // 17.20 SAR = 4.59, 40 EGP = 0.82, 3 SAR = 0.80
  check('no filter', await cards(), ['USD', '5.41', '1.00', '5.21', 12, 21, 3]);
  check('one product: only its own pieces and money', await cards({ productIds: [PG1], countryIds: [SA.id] }), ['SAR', '7.20', '0.00', '7.20', 5, 15, 0]);
  check('the other product', await cards({ productIds: [PG2] }), ['SAR', '10.00', '0.00', '10.00', 7, 2, 3]);
  check('both products', await cards({ productIds: [PG1, PG2], countryIds: [SA.id] }), ['SAR', '17.20', '0.00', '17.20', 12, 17, 3]);
  check('country', await cards({ countryIds: [EG.id] }), ['EGP', '40.00', '0.00', '40.00', 0, 4, 0]);
  check('order id', await cards({ orderIds: [both.toString()] }), ['SAR', '17.20', '0.00', '17.20', 0, 8, 0]);
  check('type: delivered orders', (await cards({ kind: 'order', countryIds: [SA.id] })).slice(4), [0, 17, 0]);
  check('type: refunds', await cards({ kind: 'refund' }), ['SAR', '-15.00', '0.00', '-15.00', 0, 0, 3]);
  check('type: withdrawals', await cards({ kind: 'withdrawal' }), ['USD', '0.00', '1.00', '-1.00', 0, 0, 0]);
  check('type: compensations', await cards({ kind: 'compensate' }), ['SAR', '0.00', '0.00', '3.00', 0, 0, 0]);
  check('status rejected: nothing counts', (await cards({ status: 'rejected' })).slice(1), ['0.00', '0.00', '0.00', 0, 0, 0]);
  check('today: the orders from before are out', (await cards({ datePreset: 'today' })).slice(4), [5, 12, 3]);
  check('yesterday: nothing', (await cards({ datePreset: 'yesterday' })).slice(1), ['0.00', '0.00', '0.00', 0, 0, 0]);
  // The cards and the table must accept the same transactions, filter by filter.
  for (const over of [{}, { datePreset: 'today' }, { datePreset: 'yesterday' }, { countryIds: [SA.id] }, { orderIds: [both.toString(), back.toString()] }, { search: both.toString() }, { search: 'Refund' }, { kind: 'order' }, { kind: 'compensate' }, { status: 'approved' }, { status: 'pending' }, { currencyCode: 'egp' }, { minAmount: '1' }, { maxAmount: '-0.5' }, { productIds: [PG1, PG2] }, { productIds: [99999999] }]) {
    await cache.bumpVersion(WALLET_LIST_NS);
    const t = await wallet.totals(list(G, over));
    const o = await wallet.overview(list(G, over));
    check(`cards = table footer: ${JSON.stringify(over)}`, o.availableBase, t.reduce((a, x) => a + Number(x.amountBase), 0).toFixed(2));
  }
  check('table by product: orders that include it', (await wallet.list(list(G, { productIds: [PG1] }))).rows.map((r) => r.orderId).sort(), [both, egOrder].map(String).sort());
  const bothTxn = await db.traderWalletTxn.findFirstOrThrow({ where: { orderId: both } });
  await write.correct(bothTxn.id, '8.60', 'half', actor);
  check('after a correction each product keeps its share', [await cards({ productIds: [PG1], countryIds: [SA.id] }), await cards({ productIds: [PG2] })].map((x) => [x[1], x[5]]), [['3.60', 15], ['5.00', 2]]);

  console.log(`\n${passed} passed, ${failures} failed`);
  await app.close();
}

main()
  .then(() => process.exit(failures ? 1 : 0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
