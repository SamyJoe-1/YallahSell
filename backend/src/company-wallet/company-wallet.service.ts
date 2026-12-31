import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { getOrLoadStamped, nsStamp } from '../cache/stamped';
import type { OrdersService } from '../orders/orders.service';
import {
  projectDeliveredFeeLines,
  sumFeeLines,
} from '../orders/fee-projection';
import { AuthzService } from '../authz/authz.service';
import { DatePreset, SortDir } from '../admin/admin.args';
import { paginate, resolveDateWindow } from '../admin/admin.util';
import { merchantRef } from '../common/merchant-ref';
import { WalletService } from '../wallet/wallet.service';
import {
  walletListStableKey,
  WALLET_LIST_TTL,
  WALLET_STAMP_NS,
} from '../wallet/wallet.cache';
import { WalletCategoryGql, WalletDocTypeGql } from '../wallet/wallet.models';
import {
  COD_COUNTS,
  COMPANY_FEE_OPTIONS,
  merchantFees,
  payerFees,
  rowCodCounts,
  rowFees,
  STORE_FEE_KEY,
  type FeeSelection,
} from './company-wallet.fees';
import type {
  CompanyWalletArgs,
  CompanyWalletCardModel,
  CompanyWalletDispatchedModel,
  CompanyWalletSummaryModel,
} from './company-wallet.models';

const D = Prisma.Decimal;
const ZERO = new D(0);
const sql = Prisma.sql;
type Num = Prisma.Decimal | string | number | null;

/** The Set Currency pick with today's rate (units per 1 USD). */
export interface ShowIn {
  code: string;
  rate: Prisma.Decimal;
}

/** Orders priced per read, and rows listed, in the Dispatching pop-up. */
const DISPATCHED_BATCH = 500;
const DISPATCHED_ROWS = 500;

/**
 * Yallahsell Wallet: every merchant's wallet transactions seen from the
 * company's side, where the fees are the money.
 *
 * READ ONLY. It owns no table and writes nothing; it reads the rows the merchant
 * wallets already have. Labels, COD and row shape come from `WalletService`'s
 * own helpers (bracket access, they are private there on purpose), so both
 * pages word and price a row the same way.
 *
 * CACHE: keys `wallet:tco*2:*` (inside the registry's `wallet:t*` group), TTL
 * 6h, freshness = the wallet-list stamp. Every wallet write already bumps it, so
 * the cards are added up once per wallet movement, not once per visit.
 */
@Injectable()
export class CompanyWalletService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly wallet: WalletService,
  ) {}

  // ── Table ──────────────────────────────────────────────────────────────────

  async list(args: CompanyWalletArgs, viewerId: bigint) {
    // The label carries a username only for `users.viewPii`: part of the key.
    const [pii, show] = await Promise.all([
      this.canSeeNames(viewerId),
      this.showIn(args.showIn),
    ]);
    const { sort, dir } = sortOf(args);
    const key = walletListStableKey(
      'tcol',
      [
        pii ? 'pii' : 'nopii',
        args.page,
        args.perPage,
        sort,
        dir,
        this.signature(args, show),
      ].join('|'),
    );
    const page = await this.cached(key, async () => {
      const p = await this.loadPage(args, pii);
      return { ...p, rows: p.rows.map((r) => inCurrency(r, show)) };
    });
    return WalletService['hydratePage'](page);
  }

  /** The picked currency, or null for the original ones. */
  async showIn(code?: string | null): Promise<ShowIn | null> {
    if (!code) return null;
    const hit = (await this.currencies()).find((c) => c.code === code);
    return hit ? { code, rate: new D(hit.rate) } : null;
  }

  /** Cached like the other reference data; every rate change bumps the catalog. */
  currencies(): Promise<{ code: string; rate: string }[]> {
    return getOrLoadStamped(
      this.cache,
      'wallet:tcur',
      WALLET_LIST_TTL,
      nsStamp(this.cache, ['catalog']),
      () => this.wallet.currencies(),
    );
  }

  canSeeNames(viewerId: bigint): Promise<boolean> {
    return this.authz.hasAll(viewerId, ['users.viewPii']);
  }

  /** One page straight from the database. The files read it uncached. */
  async loadPage(args: CompanyWalletArgs, pii: boolean) {
    const { sort, dir } = sortOf(args);
    const sel = selectionOf(args);
    const from = sql`FROM wallet_txn t LEFT JOIN orders o ON o.id = t.order_id
      WHERE ${and([...this.rowConds(args), ...merchantCond(args, sql`t.user_id`)])}
      ${sel === null ? Prisma.empty : sql`AND ${rowFees(sel)} <> 0`}`;
    const [{ n }] = await this.db.$queryRaw<
      Array<{ n: bigint | number }>
    >`SELECT COUNT(*) AS n ${from}`;
    const { skip, take, info } = paginate(args, Number(n));

    const d = dir === 'asc' ? sql`ASC` : sql`DESC`;
    const orderBy =
      sort === 'status'
        ? sql`t.status ${d}, t.id DESC`
        : sql`t.created_at ${d}, t.id ${d}`;
    const hits = await this.db.$queryRaw<
      Array<{ id: bigint | number; fees: Num; counted: Num; rate: Num }>
    >`
      SELECT t.id AS id, ${rowFees(sel)} AS fees, ${rowCodCounts(sel)} AS counted, o.exchange_rate AS rate ${from}
      ORDER BY ${orderBy} LIMIT ${take} OFFSET ${skip}`;

    const found = await this.db.walletTxn.findMany({
      where: { id: { in: hits.map((h) => BigInt(h.id)) } },
    });
    const byId = new Map(found.map((r) => [r.id.toString(), r]));
    const users = await this.db.users.findMany({
      where: { id: { in: [...new Set(found.map((r) => r.userId))] } },
      select: { id: true, username: true },
    });
    const label = new Map(
      users.map((u) => [u.id.toString(), merchantRef(u.id, u.username, pii)]),
    );
    const [money, pays] = await Promise.all([
      this.wallet['orderMoneyFor'](found),
      this.wallet['paymentsFor'](found),
    ]);
    return {
      // A row deleted between the two reads is simply not on the page.
      rows: hits.flatMap((h) => {
        const r = byId.get(h.id.toString());
        if (!r) return [];
        const row = this.wallet['toRow'](
          r,
          label.get(r.userId.toString()) ?? null,
          money,
          pays,
        );
        return [
          {
            ...row,
            feesTotal: h.fees === null ? null : new D(h.fees).toFixed(2),
            // Not on the wire: the Excel total needs it.
            codCounts: Number(h.counted) === 1,
            // The order's own frozen rate; none on a row without an order (USD).
            rate: h.rate === null ? null : new D(h.rate).toFixed(6),
          },
        ];
      }),
      pageInfo: info,
    };
  }

  // ── Files ──────────────────────────────────────────────────────────────────

  /**
   * The one row per order (and side of it) that carries the order's COD and fees
   * in the Excel file. An order can leave several rows; its money counts once,
   * exactly like the cards. The approved row wins.
   */
  async moneyRows(args: CompanyWalletArgs): Promise<Set<string>> {
    const hits = await this.db.$queryRaw<Array<{ id: bigint | number }>>`
      SELECT COALESCE(MAX(IF(t.status = 'approved', t.id, NULL)), MAX(t.id)) AS id
        FROM wallet_txn t JOIN orders o ON o.id = t.order_id
       WHERE ${and([...this.rowConds(args), ...merchantCond(args, sql`t.user_id`)])}
         AND ((t.kind IN ('order', 'refund') AND t.user_id = o.merchant_id)
           OR (t.kind = 'agency_fee' AND t.user_id = o.fee_payer_id))
       GROUP BY t.order_id, t.kind = 'agency_fee'`;
    return new Set(hits.map((h) => h.id.toString()));
  }

  /** Each fee of the given rows on its own, by option key, and the USD rate. */
  async feeParts(
    ids: string[],
    keys: readonly string[],
  ): Promise<Map<string, { rate: Num; fees: Map<string, Prisma.Decimal> }>> {
    if (ids.length === 0) return new Map();
    const cols = keys.map(
      (k, i) => sql`${rowFees([k])} AS ${Prisma.raw(`f${i}`)}`,
    );
    const rows = await this.db.$queryRaw<Array<Record<string, Num | bigint>>>`
      SELECT t.id AS id, o.exchange_rate AS rate, ${Prisma.join(cols)}
        FROM wallet_txn t LEFT JOIN orders o ON o.id = t.order_id
       WHERE t.id IN (${Prisma.join(ids.map((x) => BigInt(x)))})`;
    return new Map(
      rows.map((r) => [
        String(r.id),
        {
          rate: r.rate as Num,
          fees: new Map(
            keys.map((k, i) => [k, new D((r[`f${i}`] as Num) ?? 0)]),
          ),
        },
      ]),
    );
  }

  /** The fee columns a file shows: the picked fees, or every one. */
  feeColumns(args: CompanyWalletArgs) {
    const sel = selectionOf(args);
    return COMPANY_FEE_OPTIONS.filter((f) => sel?.includes(f.key) ?? true);
  }

  // ── Dispatching ────────────────────────────────────────────────────────────

  /** Badge on the button. No cache, as on the merchant wallet: one COUNT. */
  dispatchedCount(merchantIds?: string[] | null): Promise<number> {
    return this.db.order.count({ where: dispatchedWhere(merchantIds) });
  }

  /**
   * Every merchant's orders in DIP, with the COD and the fees delivery will
   * bring. The figure is the merchant pop-up's own (`finBadgesFor`, cached per
   * order there), so both pop-ups price an order the same. An agency-billed
   * order is the one difference: its fees are not the merchant's, but they are
   * ours, so they are added back here.
   *
   * No cache of its own: DIP membership moves on every status change.
   */
  async dispatched(
    merchantIds: string[] | null | undefined,
    viewerId: bigint,
    badgesFor: OrdersService['finBadgesFor'],
    showIn?: string | null,
  ): Promise<CompanyWalletDispatchedModel> {
    const [pii, show] = await Promise.all([
      this.canSeeNames(viewerId),
      this.showIn(showIn),
    ]);
    const rows: Array<{
      orderId: string;
      merchantId: bigint;
      currencyCode: string;
      cod: string;
      fees: string;
    }> = [];
    const sums = new Map<
      string,
      { count: number; cod: Prisma.Decimal; fees: Prisma.Decimal }
    >();
    let count = 0;
    let before: bigint | undefined;
    for (;;) {
      const batch = await this.db.order.findMany({
        where: {
          ...dispatchedWhere(merchantIds),
          ...(before !== undefined && { id: { lt: before } }),
        },
        orderBy: { id: 'desc' },
        take: DISPATCHED_BATCH,
        select: {
          id: true,
          merchantId: true,
          feePayerId: true,
          currencyCode: true,
          exchangeRate: true,
          grandTotal: true,
          finalTotal: true,
        },
      });
      const [badges, agency] = await Promise.all([
        badgesFor(batch.map((o) => o.id)),
        this.agencyFees(
          batch.filter((o) => o.feePayerId !== null).map((o) => o.id),
        ),
      ]);
      for (const o of batch) {
        const id = o.id.toString();
        const price = o.finalTotal ?? o.grandTotal;
        const badge = badges.get(id);
        const own = !badge
          ? ZERO
          : badge.kind === 'fees'
            ? new D(badge.amount)
            : price.sub(badge.amount);
        const f = factorOf(
          { currencyCode: o.currencyCode, rate: o.exchangeRate.toString() },
          show,
        );
        const cur = show?.code ?? o.currencyCode;
        const cod = price.mul(f);
        const fees = own.add(agency.get(id) ?? ZERO).mul(f);
        const t = sums.get(cur) ?? {
          count: 0,
          cod: ZERO,
          fees: ZERO,
        };
        sums.set(cur, {
          count: t.count + 1,
          cod: t.cod.add(cod),
          fees: t.fees.add(fees),
        });
        count += 1;
        if (rows.length < DISPATCHED_ROWS)
          rows.push({
            orderId: id,
            merchantId: o.merchantId,
            currencyCode: cur,
            cod: cod.toFixed(2),
            fees: fees.toFixed(2),
          });
      }
      if (batch.length < DISPATCHED_BATCH) break;
      before = batch[batch.length - 1].id;
    }
    const users = await this.db.users.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.merchantId))] } },
      select: { id: true, username: true },
    });
    const label = new Map(
      users.map((u) => [u.id, merchantRef(u.id, u.username, pii)]),
    );
    return {
      count,
      rows: rows.map(({ merchantId, ...r }) => ({
        ...r,
        merchantLabel: label.get(merchantId) ?? `#${merchantId}`,
      })),
      totals: [...sums]
        .map(([currencyCode, t]) => ({
          currencyCode,
          count: t.count,
          cod: t.cod.toFixed(2),
          fees: t.fees.toFixed(2),
        }))
        .sort((x, y) => x.currencyCode.localeCompare(y.currencyCode)),
    };
  }

  /** What delivery will charge the AGENCY of these orders, by order id. */
  private async agencyFees(
    ids: bigint[],
  ): Promise<Map<string, Prisma.Decimal>> {
    if (ids.length === 0) return new Map();
    const [orders, fees] = await Promise.all([
      this.db.order.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          epoch: true,
          feeFree: true,
          feeProfileId: true,
          items: { select: { kind: true, qty: true } },
        },
      }),
      this.db.orderFee.findMany({
        where: { orderId: { in: ids } },
        select: { orderId: true, epoch: true, feeKey: true, amount: true },
      }),
    ]);
    const profileIds = orders.flatMap((o) => o.feeProfileId ?? []);
    const profiles = await this.db.profileFee.findMany({
      where: { id: { in: [...new Set(profileIds)] } },
      select: { id: true, details: true },
    });
    const details = new Map(profiles.map((p) => [p.id, p.details]));
    return new Map(
      orders
        .filter((o) => !o.feeFree)
        .map((o) => {
          const qty = (kind: string): number =>
            o.items.reduce((n, i) => n + (i.kind === kind ? i.qty : 0), 0);
          return [
            o.id.toString(),
            sumFeeLines(
              projectDeliveredFeeLines({
                details: (details.get(o.feeProfileId ?? -1) ?? null) as Record<
                  string,
                  Record<string, string>
                > | null,
                accrued: new Map(
                  fees
                    .filter((f) => f.orderId === o.id && f.epoch === o.epoch)
                    .map((f) => [f.feeKey, f.amount]),
                ),
                upsellQty: qty('up_sell'),
                crosssellQty: qty('cross_sell'),
              }),
            ),
          ];
        }),
    );
  }

  // ── Cards + footer ─────────────────────────────────────────────────────────

  async summary(args: CompanyWalletArgs): Promise<CompanyWalletSummaryModel> {
    const show = await this.showIn(args.showIn);
    return this.cached(
      walletListStableKey('tcos', this.signature(args, show)),
      () => this.loadSummary(args, show),
    );
  }

  /**
   * Total Orders and Total Fees are added up on `orders`, once per order, with
   * the merchant cards' own definitions: with no filter they are the sum of all
   * merchants' cards, even for an order that left no wallet row (its net was
   * zero) or whose row staff deleted. A filter about the TRANSACTION (date,
   * status, type...) keeps only orders with a matching row, so cards and table
   * always cover the same orders.
   */
  private async loadSummary(
    args: CompanyWalletArgs,
    show: ShowIn | null,
  ): Promise<CompanyWalletSummaryModel> {
    const sel = selectionOf(args);
    const conds = this.rowConds(args);
    const country = countryCond(args);
    const txnFilter = conds.length > country.length;
    const withRow = (owner: Prisma.Sql, kinds: string[]): Prisma.Sql[] =>
      txnFilter
        ? [
            sql`EXISTS (SELECT 1 FROM wallet_txn t WHERE t.order_id = o.id AND t.user_id = ${owner}
                  AND t.kind IN (${Prisma.join(kinds)}) AND ${and(conds)})`,
          ]
        : [];

    const cod = sql`IF(${COD_COUNTS}, o.grand_total, 0)`;
    const live = sql`o.deleted_at IS NULL AND (o.finance_settled_at IS NOT NULL OR (o.status = 'delivered' AND o.payment = 'paid'))`;
    // The agency's half brings the COD only when the merchant's half is filtered
    // out for having none of the picked fees. Never both, so COD counts once.
    const payerCod =
      sel === null ? sql`0` : sql`IF(${merchantFees(sel)} = 0, ${cod}, 0)`;

    const [orders, payouts, storeFees] = await Promise.all([
      this.db.$queryRaw<
        Array<{
          cur: string;
          cod: Num;
          codBase: Num;
          fees: Num;
          feesBase: Num;
          feesExact: Num;
        }>
      >`
        SELECT x.cur AS cur, SUM(x.cod) AS cod, SUM(x.cod / x.rate) AS codBase,
               SUM(x.fees) AS fees, SUM(ROUND(x.fees / x.rate, 2)) AS feesBase,
               SUM(x.fees / x.rate) AS feesExact
          FROM (
            SELECT o.currency_code AS cur, NULLIF(o.exchange_rate, 0) AS rate, ${cod} AS cod, ${merchantFees(sel)} AS fees
              FROM orders o
             WHERE ${and([live, ...country, ...merchantCond(args, sql`o.merchant_id`), ...withRow(sql`o.merchant_id`, ['order', 'refund'])])}
            UNION ALL
            SELECT o.currency_code, NULLIF(o.exchange_rate, 0), ${payerCod}, ${payerFees(sel)}
              FROM orders o
             WHERE ${and([live, sql`o.fee_payer_id IS NOT NULL`, ...country, ...merchantCond(args, sql`o.fee_payer_id`), ...withRow(sql`o.fee_payer_id`, ['agency_fee'])])}
          ) x
         ${sel === null ? Prisma.empty : sql`WHERE x.fees <> 0`}
         GROUP BY x.cur`,
      // Ignores the Fees filter on purpose (owner): a withdrawal carries no fee.
      this.sumTxns(args, conds, sql`t.kind = 'payout' AND t.gross_base < 0`),
      sel === null || sel.includes(STORE_FEE_KEY)
        ? this.sumTxns(args, conds, sql`t.kind = 'store_fee'`)
        : Promise.resolve([]),
    ]);

    let codBy = new Map<string, Money>();
    let feesBy = new Map<string, Money>();
    for (const r of orders) {
      add(codBy, r.cur, r.cod, r.codBase);
      add(feesBy, r.cur, r.fees, r.feesBase, r.feesExact);
    }
    for (const s of storeFees) add(feesBy, 'USD', s.base, s.base);
    let outBy = new Map<string, Money>();
    for (const p of payouts)
      add(outBy, p.cur ?? 'USD', p.cur ? (p.src ?? p.base) : p.base, p.base);

    if (show) {
      codBy = collapse(codBy, show);
      feesBy = collapse(feesBy, show);
      outBy = collapse(outBy, show);
    }
    const codes = [...new Set([...codBy.keys(), ...feesBy.keys()])].sort();
    return {
      orders: card(codBy),
      fees: card(feesBy),
      withdrawn: card(outBy),
      totals: codes.map((c) => ({
        currencyCode: c,
        cod: (codBy.get(c)?.amount ?? ZERO).toFixed(2),
        fees: (feesBy.get(c)?.amount ?? ZERO).toFixed(2),
      })),
    };
  }

  /** Approved rows of one kind, per currency, as positive money. */
  private sumTxns(
    args: CompanyWalletArgs,
    conds: Prisma.Sql[],
    kind: Prisma.Sql,
  ): Promise<Array<{ cur: string | null; src: Num; base: Num }>> {
    return this.db.$queryRaw`
      SELECT t.currency_code AS cur, -SUM(t.gross_src) AS src, -SUM(t.gross_base) AS base
        FROM wallet_txn t LEFT JOIN orders o ON o.id = t.order_id
       WHERE ${and([kind, sql`t.status = 'approved'`, ...conds, ...merchantCond(args, sql`t.user_id`)])}
       GROUP BY t.currency_code`;
  }

  // ── Filters ────────────────────────────────────────────────────────────────

  /**
   * The merchant wallet's filters on (`t` wallet_txn, `o` its order), the same
   * rules as `WalletService.buildWhere`. SQL because the Fees filter compares an
   * order's fee rows with the order's own epoch, which Prisma cannot express.
   * `scripts/company-wallet-check.ts` compares the two, filter by filter.
   */
  private rowConds(args: CompanyWalletArgs): Prisma.Sql[] {
    const c: Prisma.Sql[] = [...countryCond(args)];
    if (args.status) c.push(sql`t.status = ${args.status}`);
    if (args.docType) {
      c.push(
        args.docType === WalletDocTypeGql.payout
          ? sql`t.gross_base > 0`
          : sql`t.gross_base < 0`,
      );
    }

    let category = args.category;
    const term = args.search?.trim();
    if (term) {
      const ids = term.split(/[\s,;]+/).map((x) => x.replace(/^#/, ''));
      if (ids.every((x) => /^\d{1,15}$/.test(x))) {
        c.push(sql`t.order_id IN (${Prisma.join(ids.map((x) => BigInt(x)))})`);
      } else {
        const hit = WalletService['categoryFromText'](term);
        if (hit && (!category || category === hit)) category = hit;
        else if (hit) c.push(sql`FALSE`);
        else c.push(sql`t.note LIKE ${`%${term.replace(/[\\%_]/g, '\\$&')}%`}`);
      }
    }
    if (category) c.push(categorySql(category));

    if (args.orderIds?.length) {
      const ids = args.orderIds
        .map((x) => x.trim())
        .filter((x) => /^\d{1,15}$/.test(x));
      c.push(
        ids.length
          ? sql`t.order_id IN (${Prisma.join(ids.map((x) => BigInt(x)))})`
          : sql`FALSE`,
      );
    }

    if (args.ids?.length) {
      const ids = args.ids.filter((x) => /^\d{1,18}$/.test(x));
      c.push(
        ids.length
          ? sql`t.id IN (${Prisma.join(ids.map((x) => BigInt(x)))})`
          : sql`FALSE`,
      );
    }

    const win = resolveDateWindow(
      args.datePreset ?? DatePreset.all,
      args.dateFrom,
      args.dateTo,
    );
    if (win.gte) c.push(sql`t.created_at >= ${win.gte}`);
    if (win.lt) c.push(sql`t.created_at < ${win.lt}`);
    return c;
  }

  /** Every filter that changes the result; the resolved day keeps "today" honest. */
  private signature(args: CompanyWalletArgs, show: ShowIn | null): string {
    const win = resolveDateWindow(
      args.datePreset ?? DatePreset.all,
      args.dateFrom,
      args.dateTo,
    );
    return JSON.stringify([
      args.status ?? '',
      args.docType ?? '',
      args.category ?? '',
      args.search?.trim() ?? '',
      args.orderIds ?? [],
      args.ids ?? [],
      [...(args.countryIds ?? [])].sort((a, b) => a - b),
      [...(args.merchantIds ?? [])].sort(),
      selectionOf(args) ?? [],
      win.gte ?? '',
      win.lt ?? '',
      show ? [show.code, show.rate.toString()] : '',
    ]);
  }

  private cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    return getOrLoadStamped(
      this.cache,
      key,
      WALLET_LIST_TTL,
      nsStamp(this.cache, WALLET_STAMP_NS),
      load,
    );
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

interface Money {
  amount: Prisma.Decimal;
  /** USD, as the cards print it. */
  base: Prisma.Decimal;
  /** USD before any rounding: what a conversion starts from. */
  exact: Prisma.Decimal;
}

function add(
  m: Map<string, Money>,
  cur: string,
  amount: Num,
  base: Num,
  exact: Num = base,
): void {
  const a = new D(amount ?? 0);
  if (a.isZero()) return;
  const prev = m.get(cur) ?? { amount: ZERO, base: ZERO, exact: ZERO };
  m.set(cur, {
    amount: prev.amount.add(a),
    base: prev.base.add(new D(base ?? 0)),
    exact: prev.exact.add(new D(exact ?? 0)),
  });
}

/** Every currency's money as one figure in the picked currency. */
function collapse(m: Map<string, Money>, show: ShowIn): Map<string, Money> {
  const one = { amount: ZERO, base: ZERO, exact: ZERO };
  for (const [cur, v] of m) {
    // USD is the cards' own figure, so picking it changes no card.
    const shown =
      cur === show.code
        ? v.amount
        : show.code === 'USD'
          ? v.base
          : v.exact.mul(show.rate);
    one.amount = one.amount.add(shown);
    one.base = one.base.add(v.base);
  }
  return new Map([[show.code, one]]);
}

/** What one amount of this row is multiplied by to read in the picked currency. */
export function factorOf(
  row: { currencyCode: string | null; rate: string | null },
  show: ShowIn | null,
): Prisma.Decimal {
  if (!show || row.currencyCode === show.code) return new D(1);
  const rate = new D(row.rate ?? 1);
  return rate.isZero() ? ZERO : show.rate.div(rate);
}

/** One table row with its amounts in the picked currency. */
export function inCurrency<
  R extends {
    currencyCode: string | null;
    rate: string | null;
    codAmount: string | null;
    primaryTotal?: string | null;
    feesTotal: string | null;
    grossSrc: string | null;
    grossBase: string;
  },
>(row: R, show: ShowIn | null): R {
  if (!show) return row;
  const f = factorOf(row, show);
  const to = (v: string | null | undefined): string | null =>
    v == null ? null : new D(v).mul(f).toFixed(2);
  return {
    ...row,
    currencyCode: show.code,
    codAmount: to(row.codAmount),
    primaryTotal: to(row.primaryTotal),
    feesTotal: to(row.feesTotal),
    grossSrc:
      row.currencyCode === show.code
        ? row.grossSrc
        : new D(row.grossBase).mul(show.rate).toFixed(2),
  };
}

function card(m: Map<string, Money>): CompanyWalletCardModel {
  const base = [...m.values()].reduce((s, v) => s.add(v.base), ZERO).toFixed(2);
  const [only] = m.size === 1 ? [...m.entries()] : [];
  return only
    ? { base, amount: only[1].amount.toFixed(2), currency: only[0] }
    : { base, amount: base, currency: 'USD' };
}

function selectionOf(args: CompanyWalletArgs): FeeSelection {
  return args.feeKeys?.length ? [...new Set(args.feeKeys)].sort() : null;
}

function sortOf(args: CompanyWalletArgs): {
  sort: 'date' | 'status';
  dir: 'asc' | 'desc';
} {
  return {
    sort: args.sort === 'status' ? 'status' : 'date',
    dir: args.dir === SortDir.asc ? 'asc' : 'desc',
  };
}

const dispatchedWhere = (
  merchantIds?: string[] | null,
): Prisma.OrderWhereInput => ({
  status: 'dip',
  ...(merchantIds?.length && {
    merchantId: { in: merchantIds.map((x) => BigInt(x)) },
  }),
});

const and = (conds: Prisma.Sql[]): Prisma.Sql =>
  conds.length
    ? Prisma.join(
        conds.map((c) => sql`(${c})`),
        ' AND ',
      )
    : sql`TRUE`;

const merchantCond = (
  args: CompanyWalletArgs,
  column: Prisma.Sql,
): Prisma.Sql[] =>
  args.merchantIds?.length
    ? [
        sql`${column} IN (${Prisma.join(args.merchantIds.map((x) => BigInt(x)))})`,
      ]
    : [];

const countryCond = (args: CompanyWalletArgs): Prisma.Sql[] =>
  args.countryIds?.length
    ? [sql`o.country_id IN (${Prisma.join(args.countryIds)})`]
    : [];

/** `WalletService.categoryWhere`, in SQL. */
function categorySql(c: WalletCategoryGql): Prisma.Sql {
  const payment = (dir?: string): Prisma.Sql =>
    sql`EXISTS (SELECT 1 FROM wallet_invoice_payment p WHERE p.wallet_txn_id = t.id ${
      dir ? sql`AND p.direction = ${dir}` : Prisma.empty
    })`;
  switch (c) {
    case WalletCategoryGql.delivered:
      return sql`t.kind = 'order' AND (o.status = 'delivered' OR (t.gross_base > 0 AND o.status = 'returned'))`;
    case WalletCategoryGql.returned:
      return sql`t.kind = 'order' AND t.gross_base < 0 AND o.status = 'returned'`;
    case WalletCategoryGql.other_order:
      return sql`t.kind = 'order' AND o.status NOT IN ('delivered', 'returned')`;
    case WalletCategoryGql.refunded:
      return sql`t.kind = 'refund'`;
    case WalletCategoryGql.withdrawal:
      return payment('withdrawal');
    case WalletCategoryGql.invoice_payment:
      return payment('invoice');
    case WalletCategoryGql.adjustment:
    case WalletCategoryGql.payout:
      return sql`t.kind = ${c} AND NOT ${payment()}`;
    case WalletCategoryGql.compensate:
    case WalletCategoryGql.deduct:
      return sql`t.kind = ${c}`;
  }
}
