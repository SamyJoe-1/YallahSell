/**
 * Yallahsell Wallet, checked against the merchant wallets it is built on.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/company-wallet-check.ts
 *
 * Writes nothing: the edge cases run in ONE transaction that is rolled back, and
 * no figure reaches Redis.
 *   A. the cards = the sum of every wallet's own cards, together and one by one
 *   B. every filter finds exactly the rows the merchant wallet's filter finds
 *   C. Fees filter: the parts add up to the whole, column = card = footer
 *   D. agency-billed, store fee and withdrawal rows
 *   E. the Excel rows add up to the cards; Dispatching = every merchant's own pop-up
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { WalletService } from '../src/wallet/wallet.service';
import { WalletCategoryGql } from '../src/wallet/wallet.models';
import { CompanyWalletService } from '../src/company-wallet/company-wallet.service';
import { CompanyWalletFilesService } from '../src/company-wallet/company-wallet.files';
import { OrdersService } from '../src/orders/orders.service';
import { COMPANY_FEE_OPTIONS } from '../src/company-wallet/company-wallet.fees';
import type { CompanyWalletArgs } from '../src/company-wallet/company-wallet.models';

const D = (v: string | number | Prisma.Decimal | null): Prisma.Decimal =>
  new Prisma.Decimal(v ?? 0);
const ROLLBACK = new Error('rollback (expected)');
let passes = 0;
let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) passes += 1;
  else failures += 1;
  if (!ok || detail)
    console.log(
      `  ${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? ` : ${detail}` : ''}`,
    );
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const db = app.get(CatalogPrismaService);
  const wallet = app.get(WalletService);
  const company = app.get(CompanyWalletService);
  const files = app.get(CompanyWalletFilesService);
  const orders = app.get(OrdersService);
  const noCache = {
    version: async () => 0,
    mgetStrings: async (keys: string[]) => keys.map(() => null),
    getOrLoad: async (_k: string, _t: number, load: () => Promise<unknown>) =>
      load(),
    del: async () => undefined,
  };
  for (const s of [wallet, company])
    (s as unknown as { cache: unknown }).cache = noCache;
  const viewer = { id: 1n, canViewAll: true };
  const args = (a: Partial<CompanyWalletArgs> = {}): CompanyWalletArgs =>
    ({ page: 1, perPage: 1000, ...a }) as CompanyWalletArgs;
  const rowsOf = async (a: Partial<CompanyWalletArgs>) => {
    const out: Awaited<ReturnType<typeof company.list>>['rows'] = [];
    for (let page = 1; ; page += 1) {
      const p = await company.list(args({ ...a, page }), 1n);
      out.push(...p.rows);
      if (page >= p.pageInfo.totalPages) return out;
    }
  };

  console.log('\nA. cards vs every wallet’s own cards');
  const t0 = Date.now();
  const all = await company.summary(args());
  console.log(`  cards in ${Date.now() - t0} ms`, JSON.stringify(all));
  const owners = await db.$queryRaw<Array<{ id: bigint }>>`
    SELECT merchant_id AS id FROM orders UNION SELECT user_id FROM wallet_txn
    UNION SELECT fee_payer_id FROM orders WHERE fee_payer_id IS NOT NULL`;
  const sum = { o: D(0), f: D(0), w: D(0) };
  for (const { id } of owners) {
    const v = await wallet.overview(viewer, id.toString());
    const mine = await company.summary(args({ merchantIds: [id.toString()] }));
    sum.o = sum.o.add(v.estimatedBase);
    sum.f = sum.f.add(v.feesBase);
    sum.w = sum.w.add(v.totalWithdrawnBase);
    const near = (a: string, b: string): boolean =>
      D(a).sub(b).abs().lte('0.05');
    check(
      `#${id} orders`,
      near(v.estimatedBase, mine.orders.base),
      near(v.estimatedBase, mine.orders.base)
        ? ''
        : `${v.estimatedBase} vs ${mine.orders.base}`,
    );
    check(
      `#${id} fees`,
      near(v.feesBase, mine.fees.base),
      near(v.feesBase, mine.fees.base)
        ? ''
        : `${v.feesBase} vs ${mine.fees.base}`,
    );
    check(
      `#${id} withdrawn`,
      v.totalWithdrawnBase === mine.withdrawn.base,
      v.totalWithdrawnBase === mine.withdrawn.base
        ? ''
        : `${v.totalWithdrawnBase} vs ${mine.withdrawn.base}`,
    );
  }
  const cents = D(owners.length).mul('0.05');
  check(
    'Total Orders',
    sum.o.sub(all.orders.base).abs().lte(cents),
    `${all.orders.base} vs ${sum.o}`,
  );
  check(
    'Total Fees',
    sum.f.sub(all.fees.base).abs().lte(cents),
    `${all.fees.base} vs ${sum.f}`,
  );
  check(
    'Total Withdrawn',
    sum.w.sub(all.withdrawn.base).abs().lte(cents),
    `${all.withdrawn.base} vs ${sum.w}`,
  );

  console.log('\nB. filters vs the merchant wallet’s filters');
  const some = await db.walletTxn.findMany({
    where: { orderId: { not: null } },
    take: 3,
    orderBy: { id: 'desc' },
  });
  const ids = some.map((r) => r.orderId!.toString());
  const country = await db.order.findFirst({
    where: { id: some[0].orderId! },
    select: { countryId: true },
  });
  const day = (d: Date): string => d.toISOString().slice(0, 10);
  const cases: Array<[string, Partial<CompanyWalletArgs>]> = [
    ['none', {}],
    ...['approved', 'pending', 'rejected'].map(
      (s) => [`status ${s}`, { status: s }] as [string, never],
    ),
    ...['payout', 'invoice'].map(
      (s) => [`direction ${s}`, { docType: s }] as [string, never],
    ),
    ...Object.values(WalletCategoryGql).map(
      (c) => [`type ${c}`, { category: c }] as [string, never],
    ),
    ['search id', { search: ids[0] }],
    ['search ids', { search: `#${ids.join(', ')}` }],
    ['search word', { search: 'returned' }],
    ['search note', { search: 'reset' }],
    ['search wildcard', { search: '50%_x' }],
    [
      'search vs type',
      { search: 'refund', category: WalletCategoryGql.delivered },
    ],
    ['order ids', { orderIds: [...ids, 'abc'] }],
    ['order ids junk', { orderIds: ['abc'] }],
    ['country', { countryIds: [country!.countryId] }],
    ['this month', { datePreset: 'this_month' as never }],
    ['this year', { datePreset: 'this_year' as never }],
    [
      'custom',
      {
        datePreset: 'custom' as never,
        dateFrom: '2026-06-01',
        dateTo: day(some[2].createdAt),
      },
    ],
    [
      'custom time',
      {
        datePreset: 'custom' as never,
        dateFrom: '2026-06-01 10:30',
        dateTo: `${day(some[2].createdAt)} 13:15`,
      },
    ],
    [
      'mix',
      {
        status: 'approved' as never,
        category: WalletCategoryGql.delivered,
        countryIds: [country!.countryId],
        datePreset: 'this_year' as never,
      },
    ],
  ];
  for (const [name, a] of cases) {
    const want = await db.walletTxn.findMany({
      where: wallet['buildWhere'](null, args(a) as never),
      select: { id: true },
    });
    const got = await rowsOf(a);
    const w = want
      .map((r) => r.id.toString())
      .sort()
      .join();
    check(
      `${name} (${want.length})`,
      got
        .map((r) => r.id)
        .sort()
        .join() === w,
      `${got.length} rows`,
    );
  }
  const first = await company.list(args({ perPage: 25 }), 1n);
  const theirs = await wallet.adminList({ page: 1, perPage: 25 } as never, 1n);
  check(
    'same rows, labels and fees as the all-merchants feed',
    JSON.stringify(first, (k, v: unknown) => (k === 'rate' ? undefined : v)) ===
      JSON.stringify(theirs),
  );

  console.log('\nC. Fees filter');
  const feeRows = async (
    a: Partial<CompanyWalletArgs>,
  ): Promise<Prisma.Decimal> => {
    // Once per order (a refunded order shows two rows), like the cards.
    const seen = new Map<string, Prisma.Decimal>();
    for (const r of await rowsOf(a)) {
      if (r.feesTotal === null) continue;
      if (r.kind === 'store_fee' && r.status !== 'approved') continue;
      seen.set(r.orderId ? `${r.orderId}:${r.userId}` : r.id, D(r.feesTotal));
    }
    return [...seen.values()].reduce((s, v) => s.add(v), D(0));
  };
  const foot = (s: { totals: { fees: string }[] }): Prisma.Decimal =>
    s.totals.reduce((x, t) => x.add(t.fees), D(0));
  const sheetOf = async (
    a: Partial<CompanyWalletArgs>,
  ): Promise<Record<string, unknown>[]> => {
    const fetchPage = files.sheet(
      args(a),
      true,
      await company.showIn(a.showIn),
    );
    const out: Record<string, unknown>[] = [];
    for (let page = 1; ; page += 1) {
      const r = await fetchPage(page, 500);
      out.push(...r.rows);
      if (out.length >= r.total || r.rows.length === 0) return out;
    }
  };
  const feesChecks = async (tag: string): Promise<void> => {
    const whole = await company.summary(args());
    let parts = D(0);
    for (const o of COMPANY_FEE_OPTIONS) {
      const s = await company.summary(args({ feeKeys: [o.key] }));
      const col = await feeRows({ feeKeys: [o.key] });
      const rows = await rowsOf({ feeKeys: [o.key] });
      parts = parts.add(foot(s));
      check(
        `${tag} ${o.label}: column = card`,
        col.eq(foot(s)),
        `${rows.length} rows, ${col} vs ${foot(s)}`,
      );
      check(
        `${tag} ${o.label}: no row without it`,
        rows.every((r) => r.feesTotal !== null && !D(r.feesTotal).isZero()),
      );
      check(
        `${tag} ${o.label}: withdrawn unchanged`,
        s.withdrawn.base === whole.withdrawn.base,
      );
    }
    check(
      `${tag} all parts = Total Fees`,
      parts.eq(foot(whole)),
      `${parts} vs ${foot(whole)}`,
    );
    const every = await company.summary(
      args({ feeKeys: COMPANY_FEE_OPTIONS.map((o) => o.key) }),
    );
    check(`${tag} picking all = Total Fees`, foot(every).eq(foot(whole)));
    for (const feeKeys of [
      undefined,
      ['order.confirmed'],
      ['order.delivered'],
      ['product.cost'],
    ]) {
      const white = new Map(
        (await rowsOf({ feeKeys }))
          .filter((r) => r.codCounts)
          .map((r) => [r.orderId, D(r.codAmount)]),
      );
      const cod = (await company.summary(args({ feeKeys }))).totals.reduce(
        (x, t) => x.add(t.cod),
        D(0),
      );
      const shown = [...white.values()].reduce((x, v) => x.add(v), D(0));
      check(
        `${tag} white COD = Total Orders (${feeKeys ?? 'no filter'})`,
        shown.eq(cod),
        `${shown} vs ${cod}`,
      );
    }
    for (const a of [
      {},
      { feeKeys: ['order.confirmed'] },
      { feeKeys: ['product.cost', 'leg.delivery'] },
      { status: 'approved' as never },
    ]) {
      const s = await company.summary(args(a));
      const sheet = await sheetOf(a);
      const sum = (k: string) =>
        sheet.reduce((x, r) => x.add(D((r[k] as string) ?? 0)), D(0));
      const name = `${tag} Excel ${JSON.stringify(a)}`;
      check(
        `${name}: COD`,
        sum('codAmount').eq(s.totals.reduce((x, t) => x.add(t.cod), D(0))),
        `${sum('codAmount')}`,
      );
      check(
        `${name}: fees`,
        sum('feesTotal').eq(foot(s)),
        `${sum('feesTotal')} vs ${foot(s)}`,
      );
      check(
        `${name}: fees USD`,
        sum('feesBase').sub(s.fees.base).abs().lte(0.01),
        `${sum('feesBase')} vs ${s.fees.base}`,
      );
      check(
        `${name}: COD USD`,
        sum('codBase').sub(s.orders.base).abs().lte(0.01),
        `${sum('codBase')} vs ${s.orders.base}`,
      );
      if (!('feeKeys' in a))
        check(
          `${name}: withdrawn`,
          sum('withdrawnBase').eq(s.withdrawn.base),
          `${sum('withdrawnBase')} vs ${s.withdrawn.base}`,
        );
      const parts = [
        ...COMPANY_FEE_OPTIONS.map((o) => `fee:${o.key}`),
        'feeOther',
      ].reduce((x, k) => x.add(sum(k)), D(0));
      check(
        `${name}: fee columns = Total Fees`,
        parts.eq(sum('feesTotal')),
        `other ${sum('feeOther')}`,
      );
    }
    check(
      `${tag} column = card, no filter`,
      (await feeRows({})).eq(foot(whole)),
      `${await feeRows({})} vs ${foot(whole)}`,
    );
  };
  await feesChecks('real');
  const two = ['order.upsell', 'order.confirmed'];
  const want2 = await db.$queryRaw<Array<{ n: bigint; s: Prisma.Decimal }>>`
    SELECT COUNT(DISTINCT o.id) AS n, SUM(f.amount) AS s FROM order_fees f JOIN orders o ON o.id = f.order_id AND o.epoch = f.epoch
     WHERE f.fee_key IN (${Prisma.join(two)}) AND o.finance_settled_at IS NOT NULL AND o.deleted_at IS NULL AND f.amount <> 0`;
  const got2 = await company.summary(args({ feeKeys: two }));
  check(
    'two fees together vs plain SQL',
    foot(got2).eq(D(want2[0].s)),
    `${foot(got2)} vs ${want2[0].s}`,
  );
  const approved = await company.summary(args({ status: 'approved' as never }));
  check(
    'approved only = no filter (nothing pending here)',
    approved.fees.base === all.fees.base &&
      approved.orders.base === all.orders.base,
    `${approved.fees.base} vs ${all.fees.base}`,
  );

  console.log('\nE. ticked rows, statement, Dispatching');
  const ticked = (await rowsOf({})).slice(0, 5).map((r) => r.id);
  check(
    'ticked rows: exactly those',
    (await sheetOf({ ids: ticked }))
      .map((r) => r.id)
      .sort()
      .join() === [...ticked].sort().join(),
    ticked.join(),
  );
  const t1 = Date.now();
  const pdf = await files.statement(
    args(),
    true,
    'All time',
    async () => undefined,
  );
  check(
    'statement is a PDF',
    pdf.subarray(0, 4).toString() === '%PDF',
    `${pdf.length} bytes in ${Date.now() - t1} ms`,
  );
  const badges = (ids: bigint[]) => orders.finBadgesFor(ids);
  const t2 = Date.now();
  const dip = await company.dispatched(null, 1n, badges);
  check(
    'Dispatching count = badge',
    dip.count === (await company.dispatchedCount()),
    `${dip.count} orders in ${Date.now() - t2} ms`,
  );
  const mine = await db.order.groupBy({
    by: ['merchantId'],
    where: { status: 'dip', feePayerId: null },
  });
  const agencyDip = await db.order.count({
    where: { status: 'dip', feePayerId: { not: null } },
  });
  let dipCod = D(0);
  let dipFees = D(0);
  for (const m of mine) {
    const w = await wallet.dispatched(viewer, m.merchantId.toString(), badges);
    for (const t of w.totals) {
      dipCod = dipCod.add(t.cod);
      dipFees = dipFees.add(t.fees);
    }
  }
  if (agencyDip === 0) {
    check(
      'Dispatching COD = merchants’',
      dip.totals.reduce((x, t) => x.add(t.cod), D(0)).eq(dipCod),
      `${dipCod}`,
    );
    check(
      'Dispatching fees = merchants’',
      dip.totals.reduce((x, t) => x.add(t.fees), D(0)).eq(dipFees),
      `${dipFees}`,
    );
  } else
    console.log(`  (${agencyDip} agency-billed orders in DIP: not comparable)`);

  console.log('\nF. Set Currency');
  const list = await company.currencies();
  check(
    'every currency offered',
    list.length > 0,
    list.map((c) => `${c.code} ${c.rate}`).join(', '),
  );
  for (const { code, rate } of list.filter((c) =>
    ['USD', 'SAR', 'KWD', 'EGP'].includes(c.code),
  )) {
    const s = await company.summary(args({ showIn: code }));
    const rows = await rowsOf({ showIn: code });
    const sheet = await sheetOf({ showIn: code });
    const sum = (k: string) =>
      sheet.reduce((x, r) => x.add(D((r[k] as string) ?? 0)), D(0));
    const near = (a: Prisma.Decimal, b: string) =>
      a
        .sub(b)
        .abs()
        .lte(D(rate).mul(0.005).mul(Math.sqrt(sheet.length)).add(0.05));
    check(
      `${code}: one currency everywhere`,
      rows.every((r) => r.currencyCode === code) &&
        [s.orders, s.fees, s.withdrawn].every((c) => c.currency === code) &&
        s.totals.length === 1,
    );
    check(
      `${code}: USD value unchanged`,
      s.orders.base === all.orders.base &&
        s.fees.base === all.fees.base &&
        s.withdrawn.base === all.withdrawn.base,
    );
    check(
      `${code}: file = cards`,
      near(sum('codAmount'), s.orders.amount) &&
        near(sum('feesTotal'), s.fees.amount) &&
        near(sum('withdrawn'), s.withdrawn.amount),
      `${sum('codAmount')} / ${sum('feesTotal')} / ${sum('withdrawn')} vs ${s.orders.amount} / ${s.fees.amount} / ${s.withdrawn.amount}`,
    );
    if (code === 'USD')
      check(
        'USD = the cards',
        s.orders.amount === all.orders.base && s.fees.amount === all.fees.base,
      );
  }
  const native = await rowsOf({});
  const sar = new Map((await rowsOf({ showIn: 'SAR' })).map((r) => [r.id, r]));
  check(
    'rows already in SAR untouched',
    native
      .filter((r) => r.currencyCode === 'SAR')
      .every(
        (r) =>
          sar.get(r.id)?.codAmount === r.codAmount &&
          sar.get(r.id)?.feesTotal === r.feesTotal &&
          sar.get(r.id)?.grossSrc === r.grossSrc,
      ),
  );
  const dipSar = await company.dispatched(null, 1n, badges, 'KWD');
  check(
    'Dispatching in KWD: one total',
    dipSar.totals.length === 1 &&
      dipSar.totals[0].currencyCode === 'KWD' &&
      dipSar.count === dip.count,
    dipSar.totals[0]?.cod,
  );

  console.log('\nD. agency-billed order, store fee, withdrawal (rolled back)');
  try {
    await db.$transaction(
      async (tx) => {
        for (const s of [wallet, company])
          (s as unknown as { db: unknown }).db = tx;
        const row = await tx.walletTxn.findFirstOrThrow({
          where: {
            kind: 'order',
            status: 'approved',
            order: {
              is: {
                status: 'delivered',
                payment: 'paid',
                feePayerId: null,
                type: { not: 'drop_shipping' },
                feesTotal: { gt: 0 },
              },
            },
          },
        });
        const o = await tx.order.update({
          where: { id: row.orderId! },
          data: { primaryCostTotal: 10 },
        });
        const agency = (
          await tx.users.findFirstOrThrow({
            where: { id: { notIn: owners.map((x) => x.id) } },
          })
        ).id;
        const before = await company.summary(args());
        await tx.order.update({
          where: { id: o.id },
          data: { feePayerId: agency },
        });
        await tx.walletTxn.create({
          data: {
            userId: agency,
            kind: 'agency_fee',
            orderId: o.id,
            epoch: o.epoch,
            grossBase: o
              .feesTotal!.div(o.exchangeRate)
              .negated()
              .toDecimalPlaces(2),
            grossSrc: o.feesTotal!.negated(),
            currencyCode: o.currencyCode,
            sourceUserId: o.merchantId,
            status: 'approved',
          },
        });
        const after = await company.summary(args());
        check(
          'billing an agency changes no total',
          D(after.fees.base).sub(before.fees.base).abs().lte('0.02') &&
            after.orders.base === before.orders.base,
          `${before.fees.base} → ${after.fees.base}`,
        );
        const pair = await rowsOf({ orderIds: [o.id.toString()] });
        const f = (k: string): string =>
          pair.find((r) => r.kind === k && r.status === 'approved')
            ?.feesTotal ?? 'none';
        check(
          'merchant row keeps the product cost, agency row the rest',
          D(f('order'))
            .add(f('agency_fee'))
            .eq(
              o
                .feesTotal!.add(o.primaryCostTotal)
                .add(o.liftCostTotal)
                .add(o.freeGiftCost),
            ),
          `${f('order')} + ${f('agency_fee')}`,
        );
        const byAgency = await company.summary(
          args({ merchantIds: [agency.toString()] }),
        );
        check(
          'merchant filter = agency shows only its part',
          foot(byAgency).eq(o.feesTotal!),
          foot(byAgency).toString(),
        );
        const one = await company.summary(
          args({
            orderIds: [o.id.toString()],
            feeKeys: ['order.delivered', 'order.fulfilled'],
          }),
        );
        check(
          'COD counted once when only the agency row matches',
          D(one.totals[0]?.cod ?? 0).eq(o.grandTotal),
          one.totals[0]?.cod,
        );

        await tx.walletTxn.create({
          data: {
            userId: row.userId,
            kind: 'store_fee',
            grossBase: -7,
            status: 'approved',
          },
        });
        const sf = await company.summary(args({ feeKeys: ['store.fee'] }));
        check(
          'store fee counts as profit',
          sf.fees.base === '7.00',
          sf.fees.base,
        );
        await tx.walletTxn.create({
          data: {
            userId: row.userId,
            kind: 'compensate',
            grossBase: 50,
            status: 'approved',
          },
        });
        const comp = (
          await rowsOf({ category: WalletCategoryGql.compensate })
        )[0];
        check(
          'compensation: a dash, not counted',
          comp.feesTotal === null &&
            D((await company.summary(args())).fees.base)
              .sub(after.fees.base)
              .eq(7),
        );
        await feesChecks('edge');
        throw ROLLBACK;
      },
      { timeout: 180_000, maxWait: 10_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
  console.log(`\n${passes} passed, ${failures} failed`);
  await app.close();
  process.exit(failures ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
