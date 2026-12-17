import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma, type TraderWalletTxn } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { getOrLoadStamped, nsStamp } from '../cache/stamped';
import { AppException } from '../common/errors/app.exception';
import { paginate, resolveDateWindow } from '../admin/admin.util';
import { DatePreset, SortDir } from '../admin/admin.args';
import { toBalanceGroups } from './trader-wallet-write.service';
import { money, walletMoney, type FrozenLine } from './trader-wallet.calc';
import { liveRates } from '../common/db/live-rates';
import { detailsOf, isManualKind, manualLabel } from '../wallet/manual-txn';
import {
  traderWalletKey,
  TRADER_LIST_TTL,
  TRADER_OVERVIEW_TTL,
  TRADER_WALLET_STAMP_NS,
} from './trader-wallet.cache';
import type {
  TraderWalletCountryModel,
  TraderWalletDispatchedModel,
  TraderWalletOverviewModel,
  TraderWalletProductModel,
  TraderWalletStageModel,
  TraderWalletTotalModel,
  TraderWalletTxnDetailModel,
  TraderWalletTxnKindGql,
  TraderWalletTxnListArgs,
  TraderWalletTxnPageModel,
  TraderWalletTxnRowModel,
  TraderWalletTxnStatusGql,
} from './trader-wallet.models';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

const SORT_MAP: Record<
  string,
  (d: 'asc' | 'desc') => Prisma.TraderWalletTxnOrderByWithRelationInput[]
> = {
  date: (d) => [{ createdAt: d }, { id: d }],
  amount: (d) => [{ grossBase: d }, { id: d }],
  status: (d) => [{ status: d }, { id: 'desc' }],
};

const DISPATCHED_ROWS = 500;
/** Options of the product filter. More than any trader supplies. */
const PRODUCT_OPTIONS = 2000;

/**
 * The order lines that belong to a trader right now, by the same rule as
 * `resolveTrader`: the trader saved with the due amount (`ts`, when still on the
 * product), else the product's only live trader, else the SKU's. Driven by `product_traders` →
 * `idx_items_product`, so it reads this trader's lines, never all orders.
 */
const linesOf = (traderId: number): Prisma.Sql => Prisma.sql`
  FROM product_traders pt
  JOIN traders me ON me.id = pt.trader_id AND me.deleted_at IS NULL
  JOIN (SELECT p2.product_id, COUNT(*) AS n
          FROM product_traders mine
          JOIN product_traders p2 ON p2.product_id = mine.product_id
          JOIN traders t2 ON t2.id = p2.trader_id AND t2.deleted_at IS NULL
         WHERE mine.trader_id = ${traderId}
         GROUP BY p2.product_id) l ON l.product_id = pt.product_id
  JOIN order_items oi ON oi.product_id = pt.product_id
  JOIN orders o ON o.id = oi.order_id
  JOIN product_skus s ON s.id = oi.sku_id
  LEFT JOIN trader_due d ON d.product_id = oi.product_id AND d.country_id = s.country_id
  LEFT JOIN product_traders ps ON ps.product_id = d.product_id AND ps.trader_id = d.trader_id
  LEFT JOIN traders ts ON ts.id = ps.trader_id AND ts.deleted_at IS NULL
  WHERE pt.trader_id = ${traderId}
    AND IF(ts.id IS NOT NULL, ts.id = ${traderId}, l.n = 1 OR s.trader_id = ${traderId})
    AND o.deleted_at IS NULL`;

type Stage = 'dispatching' | 'delivered' | 'returned';

interface StagePart {
  stage: Stage;
  pieces: number;
  /** Null when these lines earn nothing. */
  currencyCode: string | null;
  src: Dec;
  base: Dec;
}

const stageOf = (status: string): Stage =>
  status === 'delivered' || status === 'returned' ? status : 'dispatching';

/** "Type" names a transaction; on the pieces it means the matching stage. */
const STAGE_OF_TYPE: Partial<Record<TraderWalletTxnKindGql, Stage>> = {
  order: 'delivered',
  refund: 'returned',
};

const sum = (xs: readonly Dec[]): Dec =>
  xs.reduce((a, x) => a.add(x), new D(0));

/** Trader wallet, READ side (140). Cache policy: see trader-wallet.cache.ts. */
@Injectable()
export class TraderWalletService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  private cached<T>(
    kind: 'ov' | 'list' | 'totals' | 'countries' | 'products',
    sig: string | number,
    load: () => Promise<T>,
    ttl = TRADER_LIST_TTL,
  ): Promise<T> {
    return getOrLoadStamped(
      this.cache,
      traderWalletKey(kind, sig),
      ttl,
      nsStamp(this.cache, TRADER_WALLET_STAMP_NS),
      load,
    );
  }

  // ── Cards ──────────────────────────────────────────────────────────────────

  /** The cards, narrowed by the same filters as the grid. */
  overview(args: TraderWalletTxnListArgs): Promise<TraderWalletOverviewModel> {
    const sig = signature(args);
    const plain =
      sig === signature({ traderId: args.traderId } as TraderWalletTxnListArgs);
    return this.cached(
      'ov',
      sig,
      () => this.loadOverview(args),
      plain ? TRADER_OVERVIEW_TTL : TRADER_LIST_TTL,
    );
  }

  private async loadOverview(
    args: TraderWalletTxnListArgs,
  ): Promise<TraderWalletOverviewModel> {
    const { traderId } = args;
    const trader = await this.db.trader.findUnique({
      where: { id: traderId },
      select: { name: true, code: true },
    });
    if (!trader) throw AppException.notFound('That trader does not exist.');

    const [groups, parts] = await Promise.all([
      this.moneyGroups(args),
      this.stageParts(args),
    ]);
    const seen = new Set(
      parts.flatMap((p) => (p.currencyCode ? [p.currencyCode] : [])),
    );
    const m = walletMoney(groups, seen.size === 1 ? [...seen][0] : 'USD');

    const stage = (key: Stage): TraderWalletStageModel => {
      const mine = parts.filter((p) => p.stage === key);
      const earning = mine.filter((p) => p.currencyCode !== null);
      const local = earning.every((p) => p.currencyCode === m.currencyCode);
      const base = sum(earning.map((p) => p.base));
      return {
        pieces: mine.reduce((a, p) => a + p.pieces, 0),
        base: base.toFixed(2),
        src: (local ? sum(earning.map((p) => p.src)) : base).toFixed(2),
        currencyCode: local ? m.currencyCode : 'USD',
      };
    };

    return {
      traderId,
      traderName: trader.name,
      traderCode: trader.code,
      currencyCode: m.currencyCode,
      dueSrc: m.due.src.toFixed(2),
      dueBase: m.due.base.toFixed(2),
      withdrawnSrc: m.withdrawn.src.toFixed(2),
      withdrawnBase: m.withdrawn.base.toFixed(2),
      availableSrc: m.available.src.toFixed(2),
      availableBase: m.available.base.toFixed(2),
      dispatching: stage('dispatching'),
      delivered: stage('delivered'),
      returned: stage('returned'),
    };
  }

  /** Approved money matching the filters, per kind and currency. */
  private async moneyGroups(args: TraderWalletTxnListArgs) {
    const rows = await this.db.$queryRaw<
      { kind: string; cur: string; base: Dec; src: Dec }[]
    >`SELECT t.kind, t.currency_code AS cur,
             SUM(${share('gross_base', args)}) AS base,
             SUM(${share('gross_src', args)}) AS src
        FROM trader_wallet_txn t
       WHERE ${txnFilter(args)} AND t.status = 'approved'
         ${args.kind ? Prisma.sql`AND t.kind = ${args.kind}` : Prisma.empty}
       GROUP BY t.kind, t.currency_code`;
    return toBalanceGroups(
      rows.map((r) => ({
        kind: r.kind,
        currencyCode: r.cur,
        base: money(new D(r.base)),
        src: money(new D(r.src)),
      })),
    );
  }

  /**
   * Pieces and money per stage, from two disjoint sets of lines:
   *   frozen  lines already credited: what was really credited, whoever the
   *           product is linked to today;
   *   live    every other line of this trader: pieces as they are, money
   *           estimated at today's due amount, and only for orders that can
   *           still be set as paid. An order paid before a due amount existed
   *           counts its pieces and no money. Delivered and returned lines
   *           count only from the moment migration 140 ran on this database:
   *           older ones are history from before traders had a wallet.
   * Filters: "Type" picks the stage (delivered orders / refunded orders, the
   * other types have no pieces). Live lines have no transaction yet, so a
   * filter on the transaction itself (status, note, amount) leaves them out.
   * The date is the stage's own date.
   * The explicit COLLATE is needed: tables here were created under different
   * default collations, and MySQL refuses to compare those.
   */
  private async stageParts(
    args: TraderWalletTxnListArgs,
  ): Promise<StagePart[]> {
    const { traderId } = args;
    const only = args.kind ? (STAGE_OF_TYPE[args.kind] ?? 'none') : null;
    if (only === 'none') return [];
    const stage = only ? Prisma.sql`AND o.status = ${only}` : Prisma.empty;
    const [frozen, live] = await Promise.all([
      this.db.$queryRaw<
        {
          status: string;
          currency_code: string;
          pieces: Dec;
          src: Dec;
          base: Dec;
        }[]
      >`SELECT o.status, t.currency_code, SUM(${share('qty', args)}) AS pieces,
               SUM(IF(t.status <> 'rejected' OR t.note = 'refunded', ${share('gross_src', args)}, 0)) AS src,
               SUM(IF(t.status <> 'rejected' OR t.note = 'refunded', ${share('gross_base', args)}, 0)) AS base
          FROM trader_wallet_txn t
          JOIN orders o ON o.id = t.order_id AND o.epoch = t.epoch AND o.deleted_at IS NULL
          LEFT JOIN trader_wallet_txn r ON r.replaces_txn_id = t.id
         WHERE ${txnFilter(args, Prisma.sql`IF(o.status = 'returned', COALESCE(o.returned_at, t.created_at), t.created_at)`)}
           AND t.kind = 'order' AND r.id IS NULL ${stage}
         GROUP BY o.status, t.currency_code`,
      this.db.$queryRaw<
        {
          status: string;
          currency_code: string | null;
          pieces: Dec;
          own_src: Dec | null;
          own_base: Dec | null;
          other_src: Dec | null;
        }[]
      >`SELECT x.status, x.cur AS currency_code, SUM(x.qty) AS pieces,
               SUM(IF(x.own, x.src, 0)) AS own_src,
               SUM(IF(x.own, x.src / x.rate, 0)) AS own_base,
               SUM(IF(x.own, 0, x.src)) AS other_src
          FROM (SELECT o.status, oi.qty, o.exchange_rate AS rate,
                       IF(o.payment = 'unpaid' AND o.finance_managed = 1, d.currency_code, NULL) AS cur,
                       IF(o.payment = 'unpaid' AND o.finance_managed = 1, oi.qty * d.amount, 0) AS src,
                       (d.currency_code COLLATE utf8mb4_unicode_ci = o.currency_code AND o.exchange_rate > 0) AS own
                ${linesOf(traderId)} ${stage} AND ${liveFilter(args)}
                  AND (o.status IN ('wfd', 'dip')
                    OR (o.status IN ('delivered', 'returned')
                      AND IF(o.status = 'returned', o.returned_at, o.delivered_at) >=
                          (SELECT m.applied_at FROM _catalog_migrations m
                            WHERE m.name = '140_trader_wallet.sql')))
                  AND NOT EXISTS (
                    SELECT 1 FROM trader_wallet_txn t
                     WHERE t.order_id = o.id AND t.epoch = o.epoch AND t.kind = 'order'
                       AND JSON_CONTAINS(t.\`lines\`, JSON_OBJECT('itemId', CAST(oi.id AS CHAR))))) x
         GROUP BY x.status, x.cur`,
    ]);
    const rates = await liveRates(
      this.db,
      live.flatMap((r) => (r.currency_code ? [r.currency_code] : [])),
    );
    return [
      ...frozen.map((r) => ({
        stage: stageOf(r.status),
        pieces: Number(r.pieces),
        currencyCode: r.currency_code,
        src: money(new D(r.src)),
        base: money(new D(r.base)),
      })),
      ...live.map((r) => {
        const rate = r.currency_code ? rates.get(r.currency_code) : undefined;
        const other = new D(r.other_src ?? 0);
        return {
          stage: stageOf(r.status),
          pieces: Number(r.pieces),
          currencyCode: r.currency_code,
          src: new D(r.own_src ?? 0).add(other),
          base: money(
            new D(r.own_base ?? 0).add(rate ? other.div(rate) : new D(0)),
          ),
        };
      }),
    ];
  }

  /**
   * The "Dispatching" pop-up: this trader's orders in WFD or DIP. Not cached:
   * the membership moves with every status change and it opens on a click.
   */
  async dispatched(traderId: number): Promise<TraderWalletDispatchedModel> {
    const [rows, totals] = await Promise.all([
      this.db.$queryRaw<
        {
          id: bigint;
          status: string;
          country_id: number;
          qty: Dec;
          amount: Dec | null;
          cur: string | null;
        }[]
      >`SELECT o.id, o.status, o.country_id, SUM(oi.qty) AS qty,
               SUM(oi.qty * d.amount) AS amount, d.currency_code AS cur
          ${linesOf(traderId)} AND o.status IN ('wfd', 'dip')
         GROUP BY o.id, o.status, o.country_id, d.currency_code
         ORDER BY o.id DESC
         LIMIT ${DISPATCHED_ROWS}`,
      this.db.$queryRaw<
        { cur: string | null; count: bigint; qty: Dec; amount: Dec | null }[]
      >`SELECT d.currency_code AS cur, COUNT(DISTINCT o.id) AS count, SUM(oi.qty) AS qty,
               SUM(oi.qty * d.amount) AS amount
          ${linesOf(traderId)} AND o.status IN ('wfd', 'dip')
         GROUP BY d.currency_code
         ORDER BY d.currency_code`,
    ]);
    const countries = await this.db.country.findMany({
      where: {
        id: { in: [...new Set(rows.map((r) => Number(r.country_id)))] },
      },
      select: { id: true, code: true },
    });
    const code = new Map(countries.map((c) => [c.id, c.code]));
    const fixed = (v: Dec | null): string | null =>
      v === null ? null : new D(v).toFixed(2);
    return {
      rows: rows.map((r) => ({
        orderId: r.id.toString(),
        status: r.status,
        countryCode: code.get(Number(r.country_id)) ?? '',
        qty: Number(r.qty),
        amount: fixed(r.amount),
        currencyCode: r.cur,
      })),
      totals: totals.map((t) => ({
        currencyCode: t.cur,
        count: Number(t.count),
        qty: Number(t.qty),
        amount: fixed(t.amount),
      })),
    };
  }

  // ── Grid ───────────────────────────────────────────────────────────────────

  async list(args: TraderWalletTxnListArgs): Promise<TraderWalletTxnPageModel> {
    const where = traderTxnWhere(args);
    const dir = args.dir === SortDir.asc ? 'asc' : 'desc';
    const orderBy = (SORT_MAP[args.sort ?? ''] ?? SORT_MAP.date)(dir);
    const sig = [
      signature(args),
      args.page,
      args.perPage,
      args.sort ?? '',
      dir,
    ].join('|');
    const page = await this.cached('list', sig, async () => {
      const total = await this.db.traderWalletTxn.count({ where });
      const { skip, take, info } = paginate(args, total);
      const rows = await this.db.traderWalletTxn.findMany({
        where,
        orderBy,
        skip,
        take,
      });
      return { rows: await this.toRows(rows), pageInfo: info };
    });
    // Dates come back from Redis as ISO strings.
    return {
      pageInfo: page.pageInfo,
      rows: page.rows.map((r) => ({
        ...r,
        createdAt: new Date(r.createdAt),
        decidedAt: r.decidedAt ? new Date(r.decidedAt) : null,
      })),
    };
  }

  /** Footer totals: approved rows over the whole filtered set, per currency. */
  totals(args: TraderWalletTxnListArgs): Promise<TraderWalletTotalModel[]> {
    return this.cached('totals', signature(args), async () => {
      const rows = await this.db.traderWalletTxn.groupBy({
        by: ['currencyCode'],
        where: { AND: [traderTxnWhere(args), { status: 'approved' }] },
        _sum: { qty: true, grossSrc: true, grossBase: true },
        _count: { _all: true },
        orderBy: { currencyCode: 'asc' },
      });
      return rows.map((r) => ({
        currencyCode: r.currencyCode,
        count: r._count._all,
        qty: r._sum.qty ?? 0,
        amount: (r._sum.grossSrc ?? new D(0)).toFixed(2),
        amountBase: (r._sum.grossBase ?? new D(0)).toFixed(2),
      }));
    });
  }

  /** Countries this wallet has rows in: the country filter's options. */
  countries(traderId: number): Promise<TraderWalletCountryModel[]> {
    return this.cached('countries', traderId, async () => {
      const ids = await this.db.traderWalletTxn.groupBy({
        by: ['countryId'],
        where: { traderId, countryId: { not: null } },
      });
      return this.db.country.findMany({
        where: { id: { in: ids.map((r) => r.countryId as number) } },
        select: { id: true, code: true, nameEn: true, nameAr: true },
        orderBy: { nameEn: 'asc' },
      });
    });
  }

  /** The products linked to this trader: the product filter's options. */
  products(traderId: number): Promise<TraderWalletProductModel[]> {
    return this.cached('products', traderId, async () => {
      const links = await this.db.productTrader.findMany({
        where: { traderId, product: { deletedAt: null } },
        select: {
          product: { select: { id: true, titleEn: true, titleAr: true } },
        },
        orderBy: { productId: 'desc' },
        take: PRODUCT_OPTIONS,
      });
      return links.map((l) => l.product);
    });
  }

  // ── One transaction ────────────────────────────────────────────────────────

  async detail(id: string): Promise<TraderWalletTxnDetailModel> {
    const txn = /^\d{1,19}$/.test(id)
      ? await this.db.traderWalletTxn.findUnique({ where: { id: BigInt(id) } })
      : null;
    if (!txn) {
      throw AppException.notFound('That transaction no longer exists.');
    }
    const frozen = (txn.lines ?? []) as unknown as FrozenLine[];
    const userIds = [txn.createdBy, txn.decidedBy].filter(
      (x): x is bigint => x !== null,
    );
    const [row, trader, replacedBy, order, before, products, skus, people] =
      await Promise.all([
        this.toRows([txn]).then((r) => r[0]),
        this.db.trader.findUnique({
          where: { id: txn.traderId },
          select: { name: true, code: true },
        }),
        this.db.traderWalletTxn.findUnique({
          where: { replacesTxnId: txn.id },
          select: { id: true },
        }),
        txn.orderId === null
          ? null
          : this.db.order.findUnique({
              where: { id: txn.orderId },
              select: { payment: true, epoch: true },
            }),
        this.db.traderWalletTxn.groupBy({
          by: ['currencyCode'],
          where: {
            traderId: txn.traderId,
            status: 'approved',
            id: { lt: txn.id },
          },
          _sum: { grossBase: true, grossSrc: true },
        }),
        this.db.product.findMany({
          where: { id: { in: frozen.map((l) => l.productId) } },
          select: { id: true, titleEn: true },
        }),
        this.db.productSku.findMany({
          where: { id: { in: frozen.map((l) => BigInt(l.skuId)) } },
          select: { id: true, skuList: { select: { code: true } } },
        }),
        this.db.users.findMany({
          where: { id: { in: userIds } },
          select: { id: true, username: true },
        }),
      ]);

    const title = new Map(products.map((p) => [p.id, p.titleEn]));
    const code = new Map(skus.map((s) => [s.id.toString(), s.skuList.code]));
    const person = (uid: bigint | null): string | null => {
      if (uid === null) return null;
      const u = people.find((x) => x.id === uid);
      return u ? `#${uid} ${u.username}` : `#${uid}`;
    };
    const counts = txn.status === 'approved';
    const held = before
      .map((g) => ({
        cur: g.currencyCode,
        base: g._sum.grossBase ?? new D(0),
        src: g._sum.grossSrc ?? new D(0),
      }))
      .filter((g) => !g.base.isZero() || !g.src.isZero());
    const beforeBase = sum(held.map((g) => g.base));
    const beforeSrc = sum(held.map((g) => g.src));
    const single = held.every((g) => g.cur === txn.currencyCode);
    const reviewable =
      txn.kind === 'order' &&
      replacedBy === null &&
      order !== null &&
      order.payment === 'paid' &&
      order.epoch === txn.epoch;

    return {
      row,
      traderName: trader?.name ?? `#${txn.traderId}`,
      traderCode: trader?.code ?? '',
      lines: frozen.map((l) => ({
        productId: l.productId,
        skuId: l.skuId,
        title: title.get(l.productId) ?? null,
        skuCode: code.get(l.skuId) ?? null,
        kind: l.kind,
        qty: l.qty,
        unit: l.unit,
        total: l.total,
      })),
      createdByLabel: person(txn.createdBy),
      decidedByLabel: person(txn.decidedBy),
      balanceBeforeBase: beforeBase.toFixed(2),
      balanceAfterBase: (counts
        ? beforeBase.add(txn.grossBase)
        : beforeBase
      ).toFixed(2),
      balanceBeforeSrc: single ? beforeSrc.toFixed(2) : null,
      balanceAfterSrc: single
        ? (counts ? beforeSrc.add(txn.grossSrc) : beforeSrc).toFixed(2)
        : null,
      balanceCurrency: single ? txn.currencyCode : null,
      replacesTxnId: txn.replacesTxnId?.toString() ?? null,
      replacedByTxnId: replacedBy?.id.toString() ?? null,
      canReview: txn.kind === 'withdrawal' || reviewable,
      canCorrect: reviewable && txn.status !== 'rejected',
    };
  }

  // ── Shared ─────────────────────────────────────────────────────────────────

  private async toRows(
    rows: readonly TraderWalletTxn[],
  ): Promise<TraderWalletTxnRowModel[]> {
    const orderIds = rows.flatMap((r) => (r.orderId ? [r.orderId] : []));
    const countryIds = rows.flatMap((r) => (r.countryId ? [r.countryId] : []));
    const [orders, countries] = await Promise.all([
      this.db.order.findMany({
        where: { id: { in: orderIds } },
        select: { id: true, status: true },
      }),
      this.db.country.findMany({
        where: { id: { in: countryIds } },
        select: { id: true, code: true, nameEn: true },
      }),
    ]);
    const status = new Map(orders.map((o) => [o.id, o.status]));
    const country = new Map(countries.map((c) => [c.id, c]));
    return rows.map((r) => ({
      id: r.id.toString(),
      kind: r.kind as TraderWalletTxnKindGql,
      label: traderTxnLabel(r),
      status: r.status as TraderWalletTxnStatusGql,
      traderId: r.traderId,
      orderId: r.orderId?.toString() ?? null,
      orderStatus: r.orderId ? (status.get(r.orderId) ?? null) : null,
      countryCode: r.countryId
        ? (country.get(r.countryId)?.code ?? null)
        : null,
      countryName: r.countryId
        ? (country.get(r.countryId)?.nameEn ?? null)
        : null,
      qty: r.qty,
      grossBase: r.grossBase.toFixed(2),
      grossSrc: r.grossSrc.toFixed(2),
      currencyCode: r.currencyCode,
      exchangeRate: r.exchangeRate.toFixed(6),
      note: r.note,
      proofUrl: r.proofPath,
      details: detailsOf(r.details),
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
    }));
  }
}

export function traderTxnLabel(r: {
  kind: string;
  orderId: bigint | null;
}): string {
  if (r.kind === 'withdrawal') return 'Withdrawal';
  if (isManualKind(r.kind)) return manualLabel(r.kind);
  return r.kind === 'refund'
    ? `Refund of order #${r.orderId}`
    : `Due of order #${r.orderId}`;
}

/** Every filter that narrows the grid, in a fixed order (cache signature). */
function signature(a: TraderWalletTxnListArgs): string {
  return JSON.stringify([
    a.traderId,
    a.status ?? '',
    a.kind ?? '',
    a.orderIds ?? [],
    a.countryIds ?? [],
    a.productIds ?? [],
    a.currencyCode?.toUpperCase() ?? '',
    a.minAmount ?? '',
    a.maxAmount ?? '',
    a.search?.trim() ?? '',
    a.ids ?? [],
    a.datePreset ?? DatePreset.all,
    a.dateFrom ?? '',
    a.dateTo ?? '',
    // "Today" is another filter tomorrow: the day it stands for is in the key.
    windowOf(a).gte?.getTime() ?? 0,
  ]);
}

const windowOf = (a: TraderWalletTxnListArgs) =>
  resolveDateWindow(a.datePreset ?? DatePreset.all, a.dateFrom, a.dateTo);

const idsIn = (raw: readonly string[]): bigint[] =>
  raw
    .map((x) => x.trim().replace(/^#/, ''))
    .filter((x) => /^\d{1,15}$/.test(x))
    .map((x) => BigInt(x));

/** Numbers search orders; anything else searches the notes. */
function searchOf(a: TraderWalletTxnListArgs): {
  orderIds?: bigint[];
  note?: string;
} {
  const term = a.search?.trim();
  if (!term) return {};
  const parts = term.split(/[\s,;]+/);
  const ids = idsIn(parts);
  return ids.length === parts.length ? { orderIds: ids } : { note: term };
}

const inList = (
  col: Prisma.Sql,
  ids: readonly (number | bigint)[],
): Prisma.Sql =>
  ids.length
    ? Prisma.sql`${col} IN (${Prisma.join([...ids])})`
    : Prisma.sql`FALSE`;

function inWindow(col: Prisma.Sql, a: TraderWalletTxnListArgs): Prisma.Sql[] {
  const win = windowOf(a);
  return [
    ...(win.gte ? [Prisma.sql`${col} >= ${win.gte}`] : []),
    ...(win.lt ? [Prisma.sql`${col} < ${win.lt}`] : []),
  ];
}

/**
 * `traderTxnWhere` in SQL, for the cards (alias `t`). The two must accept the
 * same rows; scripts/trader-wallet-e2e.ts compares them filter by filter.
 * "Type" is left to the caller, because it means a stage for the pieces.
 */
function txnFilter(
  a: TraderWalletTxnListArgs,
  date: Prisma.Sql = Prisma.sql`t.created_at`,
): Prisma.Sql {
  const order = Prisma.sql`t.order_id`;
  const { orderIds, note } = searchOf(a);
  const and = [Prisma.sql`t.trader_id = ${a.traderId}`, ...inWindow(date, a)];
  if (orderIds) and.push(inList(order, orderIds));
  if (note) and.push(Prisma.sql`t.note LIKE ${`%${note}%`}`);
  if (a.status) and.push(Prisma.sql`t.status = ${a.status}`);
  if (a.orderIds?.length) and.push(inList(order, idsIn(a.orderIds)));
  if (a.ids?.length) and.push(inList(Prisma.sql`t.id`, idsIn(a.ids)));
  if (a.countryIds?.length) {
    and.push(inList(Prisma.sql`t.country_id`, a.countryIds));
  }
  if (a.productIds?.length) {
    const has = a.productIds.map(
      (id) =>
        Prisma.sql`JSON_CONTAINS(JSON_EXTRACT(t.\`lines\`, '$[*].productId'), ${String(id)})`,
    );
    and.push(Prisma.sql`(${Prisma.join(has, ' OR ')})`);
  }
  if (a.currencyCode) {
    and.push(Prisma.sql`t.currency_code = ${a.currencyCode.toUpperCase()}`);
  }
  if (a.minAmount) {
    and.push(Prisma.sql`t.gross_base >= ${new D(a.minAmount)}`);
  }
  if (a.maxAmount) {
    and.push(Prisma.sql`t.gross_base <= ${new D(a.maxAmount)}`);
  }
  return Prisma.join(and, ' AND ');
}

/** The same filters for an order line that has no transaction yet. */
function liveFilter(a: TraderWalletTxnListArgs): Prisma.Sql {
  const { orderIds, note } = searchOf(a);
  if (
    note ||
    a.status ||
    a.ids?.length ||
    a.currencyCode ||
    a.minAmount ||
    a.maxAmount
  ) {
    return Prisma.sql`FALSE`;
  }
  const order = Prisma.sql`o.id`;
  const and = [
    Prisma.sql`TRUE`,
    ...inWindow(
      Prisma.sql`COALESCE(CASE o.status WHEN 'returned' THEN o.returned_at WHEN 'delivered' THEN o.delivered_at WHEN 'dip' THEN o.dip_at ELSE o.wfd_at END, o.created_at)`,
      a,
    ),
  ];
  if (orderIds) and.push(inList(order, orderIds));
  if (a.orderIds?.length) and.push(inList(order, idsIn(a.orderIds)));
  if (a.countryIds?.length) {
    and.push(inList(Prisma.sql`o.country_id`, a.countryIds));
  }
  if (a.productIds?.length) {
    and.push(inList(Prisma.sql`oi.product_id`, a.productIds));
  }
  return Prisma.join(and, ' AND ');
}

/**
 * A transaction covers a whole order. Filtered by product, the cards count only
 * the chosen products' part of it: their pieces, and their share of the money
 * (a share, because a correction changes the amount and not the lines).
 */
function share(
  col: 'qty' | 'gross_src' | 'gross_base',
  a: TraderWalletTxnListArgs,
): Prisma.Sql {
  const whole = Prisma.raw(`t.${col}`);
  if (!a.productIds?.length) return whole;
  const of = (value: Prisma.Sql): Prisma.Sql =>
    Prisma.sql`(SELECT SUM(${value}) FROM JSON_TABLE(t.\`lines\`, '$[*]' COLUMNS (pid INT PATH '$.productId', qty INT PATH '$.qty', total DECIMAL(14,2) PATH '$.total')) j)`;
  const mine = inList(Prisma.sql`j.pid`, a.productIds);
  return col === 'qty'
    ? of(Prisma.sql`IF(${mine}, j.qty, 0)`)
    : Prisma.sql`${whole} * ${of(Prisma.sql`IF(${mine}, j.total, 0)`)} / ${of(Prisma.sql`j.total`)}`;
}

/** Grid filters → WHERE. The statement and the export read through it too. */
export function traderTxnWhere(
  args: TraderWalletTxnListArgs,
): Prisma.TraderWalletTxnWhereInput {
  const and: Prisma.TraderWalletTxnWhereInput[] = [];
  const { orderIds, note } = searchOf(args);
  if (orderIds) and.push({ orderId: { in: orderIds } });
  if (note) and.push({ note: { contains: note } });
  if (args.orderIds?.length) {
    and.push({ orderId: { in: idsIn(args.orderIds) } });
  }
  if (args.ids?.length) and.push({ id: { in: idsIn(args.ids) } });
  if (args.countryIds?.length) {
    and.push({ countryId: { in: args.countryIds } });
  }
  if (args.productIds?.length) {
    and.push({
      OR: args.productIds.map((id) => ({
        lines: { path: '$[*].productId', array_contains: id },
      })),
    });
  }
  if (args.minAmount) and.push({ grossBase: { gte: new D(args.minAmount) } });
  if (args.maxAmount) and.push({ grossBase: { lte: new D(args.maxAmount) } });
  const win = windowOf(args);
  if (win.gte) and.push({ createdAt: { gte: win.gte } });
  if (win.lt) and.push({ createdAt: { lt: win.lt } });

  return {
    traderId: args.traderId,
    ...(args.status ? { status: args.status } : {}),
    ...(args.kind ? { kind: args.kind } : {}),
    ...(args.currencyCode
      ? { currencyCode: args.currencyCode.toUpperCase() }
      : {}),
    ...(and.length ? { AND: and } : {}),
  };
}
