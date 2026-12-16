import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma, type TraderWalletTxn } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { getOrLoadStamped, nsStamp } from '../cache/stamped';
import { AppException } from '../common/errors/app.exception';
import { paginate, resolveDateWindow } from '../admin/admin.util';
import { DatePreset, SortDir } from '../admin/admin.args';
import { balanceGroups } from './trader-wallet-write.service';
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

/**
 * The order lines that belong to a trader right now: products linked to them,
 * and, when the product has several live traders, only the SKUs set to them.
 * The same rule as `resolveTrader`. Driven by `product_traders` →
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
  WHERE pt.trader_id = ${traderId}
    AND (l.n = 1 OR s.trader_id = ${traderId})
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
    kind: 'ov' | 'list' | 'totals' | 'countries',
    sig: string | number,
    load: () => Promise<T>,
  ): Promise<T> {
    return getOrLoadStamped(
      this.cache,
      traderWalletKey(kind, sig),
      kind === 'ov' ? TRADER_OVERVIEW_TTL : TRADER_LIST_TTL,
      nsStamp(this.cache, TRADER_WALLET_STAMP_NS),
      load,
    );
  }

  // ── Cards ──────────────────────────────────────────────────────────────────

  overview(traderId: number): Promise<TraderWalletOverviewModel> {
    return this.cached('ov', traderId, () => this.loadOverview(traderId));
  }

  private async loadOverview(
    traderId: number,
  ): Promise<TraderWalletOverviewModel> {
    const trader = await this.db.trader.findUnique({
      where: { id: traderId },
      select: { name: true, code: true },
    });
    if (!trader) throw AppException.notFound('That trader does not exist.');

    const [groups, parts] = await Promise.all([
      balanceGroups(this.db, traderId),
      this.stageParts(traderId),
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

  /**
   * Pieces and money per stage, from two disjoint sets of lines:
   *   frozen  lines already credited: what was really credited, whoever the
   *           product is linked to today;
   *   live    every other line of this trader: pieces as they are, money
   *           estimated at today's due amount, and only for orders that can
   *           still be set as paid. An order paid before a due amount existed
   *           counts its pieces and no money.
   * The explicit COLLATE is needed: tables here were created under different
   * default collations, and MySQL refuses to compare those.
   */
  private async stageParts(traderId: number): Promise<StagePart[]> {
    const [frozen, live] = await Promise.all([
      this.db.$queryRaw<
        {
          status: string;
          currency_code: string;
          pieces: Dec;
          src: Dec;
          base: Dec;
        }[]
      >`SELECT o.status, t.currency_code, SUM(t.qty) AS pieces,
               SUM(IF(t.status <> 'rejected' OR t.note = 'refunded', t.gross_src, 0)) AS src,
               SUM(IF(t.status <> 'rejected' OR t.note = 'refunded', t.gross_base, 0)) AS base
          FROM trader_wallet_txn t
          JOIN orders o ON o.id = t.order_id AND o.epoch = t.epoch AND o.deleted_at IS NULL
          LEFT JOIN trader_wallet_txn r ON r.replaces_txn_id = t.id
         WHERE t.trader_id = ${traderId} AND t.kind = 'order' AND r.id IS NULL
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
                ${linesOf(traderId)}
                  AND o.status IN ('wfd', 'dip', 'delivered', 'returned')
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
        src: new D(r.src),
        base: new D(r.base),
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
    a.currencyCode?.toUpperCase() ?? '',
    a.minAmount ?? '',
    a.maxAmount ?? '',
    a.search?.trim() ?? '',
    a.ids ?? [],
    a.datePreset ?? DatePreset.all,
    a.dateFrom ?? '',
    a.dateTo ?? '',
  ]);
}

/** Grid filters → WHERE. The statement and the export read through it too. */
export function traderTxnWhere(
  args: TraderWalletTxnListArgs,
): Prisma.TraderWalletTxnWhereInput {
  const and: Prisma.TraderWalletTxnWhereInput[] = [];
  const idsIn = (raw: readonly string[]): bigint[] =>
    raw
      .map((x) => x.trim().replace(/^#/, ''))
      .filter((x) => /^\d{1,15}$/.test(x))
      .map((x) => BigInt(x));

  // Numbers search orders; anything else searches the notes.
  const term = args.search?.trim();
  if (term) {
    const parts = term.split(/[\s,;]+/);
    const ids = idsIn(parts);
    and.push(
      ids.length === parts.length
        ? { orderId: { in: ids } }
        : { note: { contains: term } },
    );
  }
  if (args.orderIds?.length) {
    and.push({ orderId: { in: idsIn(args.orderIds) } });
  }
  if (args.ids?.length) and.push({ id: { in: idsIn(args.ids) } });
  if (args.countryIds?.length) {
    and.push({ countryId: { in: args.countryIds } });
  }
  if (args.minAmount) and.push({ grossBase: { gte: new D(args.minAmount) } });
  if (args.maxAmount) and.push({ grossBase: { lte: new D(args.maxAmount) } });
  const win = resolveDateWindow(
    args.datePreset ?? DatePreset.all,
    args.dateFrom,
    args.dateTo,
  );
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
