import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { AuthzService } from '../authz/authz.service';
import { merchantRef } from '../common/merchant-ref';
import { paginate, resolveDateWindow } from '../admin/admin.util';
import { DatePreset, SortDir } from '../admin/admin.args';
import {
  walletListKey,
  walletOverviewKey,
  WALLET_LIST_NS,
  WALLET_LIST_TTL,
  WALLET_OVERVIEW_TTL,
  WALLET_LIFETIME_TTL,
  walletLifetimeKey,
  walletFeesNs,
  walletListStableKey,
  WALLET_STAMP_NS,
} from './wallet.cache';
import { getOrLoadStamped, nsStamp } from '../cache/stamped';
import { INVOICES_LIST_NS } from '../invoices/invoices.cache';
import {
  WalletCategoryGql,
  WalletDocTypeGql,
  WalletTxnKindGql,
  WalletTxnStatusGql,
  type WalletTxnBreakdownModel,
  type WalletTxnListArgs,
  type WalletTxnPaymentModel,
  type WalletTxnBalanceModel,
  type WalletTxnCorrectionDraftModel,
} from './wallet.models';
import { buildOrderDraft } from './wallet-correction.calc';
import { bankLabel } from '../invoices/bank-fields';
import { paymentEditDeadline } from '../invoices/payment-edit';
import { liveRates } from '../common/db/live-rates';
import { detailsOf, isManualKind, manualLabel } from './manual-txn';
import { afterHold, type BalanceView, type PayoutRate } from './wallet-hold';

/** The slice of a withdrawal / invoice payment the GRID needs per row. */
interface RowPayment {
  direction: string;
  note: string | null;
  proofPath: string | null;
}

const D = Prisma.Decimal;
const ZERO = new D(0);
/** Orders priced per round trip for the Dispatching popup. */
const DISPATCHED_BATCH = 500;

/** Whitelisted sort keys → Prisma orderBy. A raw column never reaches orderBy. */
const SORT_MAP: Record<
  string,
  (d: 'asc' | 'desc') => Prisma.WalletTxnOrderByWithRelationInput[]
> = {
  date: (d) => [{ createdAt: d }, { id: d }],
  amount: (d) => [{ grossBase: d }, { id: d }],
  status: (d) => [{ status: d }, { id: 'desc' }],
};

/**
 * The figure the wallet calls "Fees" on every surface (grid, footer, export, the
 * Total Fees card): the order's fees PLUS, on a settled delivered order whose
 * money we hold (drop-shipping, or a fee profile with Payment ON), the product
 * cost — what we keep out of the COD. Commission is then COD − Fees. A profile
 * that does not deduct the product cost (117) stored it as 0. The detail drawer / print still show each part separately.
 */
type CostParts = {
  type: string;
  status: string;
  financeManaged: boolean;
  financeSettledAt: Date | null;
  primaryCostTotal: Prisma.Decimal;
  liftCostTotal: Prisma.Decimal;
  freeGiftCost: Prisma.Decimal;
  companyLiftNet: Prisma.Decimal | null;
};
const isSettledDelivery = (o: CostParts): boolean =>
  (o.type === 'drop_shipping' || o.financeManaged) &&
  o.status === 'delivered' &&
  o.financeSettledAt !== null;
/** Product cost: primary + lift (up/cross-sell) + free-gift cost. The export's "Product Cost". */
const productCostOf = (o: CostParts): Prisma.Decimal =>
  isSettledDelivery(o) ? o.primaryCostTotal.add(o.liftCostTotal).add(o.freeGiftCost) : ZERO;
/** Our half of the lift profit on orders settled under the removed 50/50 split (0 since). */
const companyShareOf = (o: CostParts): Prisma.Decimal =>
  isSettledDelivery(o) ? (o.companyLiftNet ?? ZERO) : ZERO;
const costOf = (o: CostParts): Prisma.Decimal => productCostOf(o).add(companyShareOf(o));

export interface WalletViewer {
  id: bigint;
  canViewAll: boolean;
  /** 127 — an ACTIVE agency's merchant set (members + itself); may target a member's wallet read-only. */
  agencyIds?: bigint[] | null;
}

/**
 * Wallet — the READ side (031).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHE POLICY (doctrine §5.1)
 * ─────────────────────────────────────────────────────────────────────────────
 *   overview   `wallet:ov:u{id}` — the three cards. TTL 60s, `del`-invalidated
 *              by the accountant mutation. Loader is two cheap queries: one PK
 *              row from `wallet_rollup` (cards 1 & 2) and one bounded SUM over
 *              the owner's open orders (card 3). Never sums `wallet_txn`.
 *   list       `wallet:list:v{n}:{sig}` — a page of the grid. TTL 30s (cold
 *              safety net), signature in the key (scope + every filter),
 *              never the raw viewer id. Freshness comes from `v{n}`: every
 *              accountant status change / admin delete bumps the
 *              `wallet-list` namespace via `invalidateLists()`, so the very
 *              next read misses instead of riding out the 30s.
 *   detail     not cached — a drawer click, low volume, and it must reflect an
 *              approve/reject the instant the operator makes it.
 *
 * SCOPE: a caller without `wallet.viewAll` is pinned to their own id on every
 * path here — the resolver passes `canViewAll`, and it is the ONLY thing that
 * widens the query beyond `userId = viewer.id`.
 */
@Injectable()
export class WalletService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
  ) {}

  // ── Overview: the three cards ─────────────────────────────────────────────

  async overview(viewer: WalletViewer, forUserId?: string | null) {
    const userId = this.resolveTarget(viewer, forUserId);
    // Versioned by the wallet-list namespace. The per-user `del` alone could not
    // cover an ORDER settling/reversing (it moves wallet rows for the merchant,
    // the agents and the operation inside the order's own transaction, and the
    // set of touched users is not known to the caller). One bump on any wallet
    // write now orphans every card at once; the `del`s elsewhere stay harmless.
    return getOrLoadStamped(
      this.cache,
      walletOverviewKey(userId),
      WALLET_OVERVIEW_TTL,
      nsStamp(this.cache, WALLET_STAMP_NS),
      async () => {
        const rollup = await this.db.walletRollup.findUnique({ where: { userId } });
        const [cod, lifetime] = await Promise.all([
          // Total Orders / Unpaid Orders: Σ COD (grand_total) of delivered
          // orders, split by `payment`. Base = grand_total / exchange_rate.
          this.db.order.groupBy({
            by: ['currencyCode', 'exchangeRate', 'payment'],
            where: {
              merchantId: userId,
              deletedAt: null,
              financeManaged: true,
              status: 'delivered',
            },
            _sum: { grandTotal: true },
          }),
          this.lifetime(userId, rollup?.ver ?? 0n),
        ]);
        const { withdrawals, fees } = lifetime;

        const codView = (payment: 'paid' | 'unpaid') => {
          let base = ZERO;
          let local = ZERO;
          const codes = new Set<string>();
          for (const g of cod) {
            if (g.payment !== payment) continue;
            const amt = g._sum.grandTotal ?? ZERO;
            codes.add(g.currencyCode);
            local = local.add(amt);
            base = base.add(
              g.exchangeRate.isZero() ? ZERO : amt.div(g.exchangeRate),
            );
          }
          return codes.size === 1
            ? { base, amount: local.toFixed(2), currency: [...codes][0] }
            : { base, amount: base.toFixed(2), currency: 'USD' };
        };
        const totalOrders = codView('paid');
        const unpaidOrders = codView('unpaid');

        const pendingBase = rollup?.pendingBase ?? ZERO;
        const pendingView = await this.localViewOfTxns(
          userId,
          'pending',
          pendingBase,
        );
        // Available Balance = the STORED balance, the same figure a withdrawal
        // is checked against. Never derive it from the other cards: a paid
        // invoice, a rejected or edited payout and a wallet reset all move the
        // balance without moving Total Orders or Total Fees.
        const { balance, available, holdNote } = await this.availableView(
          userId,
          rollup?.withdrawnBase ?? ZERO,
        );
        const isInvoice = balance.base.isNegative();
        // Currency of the debt — resolved ONLY when there is one, so the
        // common positive-balance load pays nothing. Duplicates
        // InvoicesService.resolveCurrencies deliberately: importing that here
        // would make WalletModule depend on InvoicesModule, which depends back
        // on WalletModule for the payout hook.
        const inv = isInvoice
          ? await this.resolveInvoiceView(userId, balance.base)
          : { amount: '0.00', currency: 'USD' };

        const estimatedView = totalOrders;
        const unpaidView = unpaidOrders;
        const unpaidBase = unpaidOrders.base;

        return {
          pendingLocal: pendingView.amount,
          pendingCurrency: pendingView.currency,
          withdrawnLocal: available.src.toFixed(2),
          withdrawnCurrency: balance.currency,
          holdLocal: available.holdSrc?.toFixed(2) ?? null,
          holdNote,
          balanceLocal: balance.src.toFixed(2),
          estimatedLocal: estimatedView.amount,
          estimatedCurrency: estimatedView.currency,
          unpaidBase: unpaidBase.toFixed(2),
          unpaidLocal: unpaidView.amount,
          unpaidCurrency: unpaidView.currency,
          totalWithdrawnBase: withdrawals.base.toFixed(2),
          totalWithdrawnLocal: withdrawals.local.amount,
          totalWithdrawnCurrency: withdrawals.local.currency,
          feesBase: fees.base.toFixed(2),
          feesLocal: fees.local.amount,
          feesCurrency: fees.local.currency,
          pendingBase: pendingBase.toFixed(2),
          withdrawnBase: available.base.toFixed(2),
          // Total Orders card (paid delivered COD) — field kept as estimated*.
          estimatedBase: totalOrders.base.toFixed(2),
          baseCurrency: 'USD',
          // The user→country link lives in the auth DB; wiring the display
          // currency is a follow-up. Null ⇒ the client shows USD.
          displayCurrencyCode: null as string | null,
          isInvoice,
          invoiceAmount: inv.amount,
          invoiceCurrency: inv.currency,
        };
      },
    );
  }

  // ── Transaction grid ────────────────────────────────────────────────────────

  async list(viewer: WalletViewer, args: WalletTxnListArgs) {
    const userId = this.resolveTarget(viewer, args.userId);
    const where = this.buildWhere(userId, args);

    const dir: 'asc' | 'desc' = args.dir === SortDir.asc ? 'asc' : 'desc';
    const orderBy = (SORT_MAP[args.sort ?? ''] ?? SORT_MAP.date)(dir);

    const sig = [
      userId,
      args.page,
      args.perPage,
      args.sort ?? 'date',
      dir,
      args.status ?? '',
      args.kind ?? '',
      args.docType ?? '',
      args.category ?? '',
      args.orderRef ?? '',
      (args.orderIds ?? []).join(','),
      (args.countryIds ?? []).join(','),
      args.currencyCode ?? '',
      args.minAmount ?? '',
      args.maxAmount ?? '',
      args.search ?? '',
      args.datePreset ?? 'all',
      args.dateFrom ?? '',
      args.dateTo ?? '',
    ].join('|');

    const page = await getOrLoadStamped(
      this.cache,
      walletListStableKey('t1', sig),
      WALLET_LIST_TTL,
      nsStamp(this.cache, WALLET_STAMP_NS),
      async () => {
        const total = await this.db.walletTxn.count({ where });
        const { skip, take, info } = paginate(args, total);

        const rows = await this.db.walletTxn.findMany({
          where,
          orderBy,
          skip,
          take,
        });

        const [money, pays] = await Promise.all([
          this.orderMoneyFor(rows),
          this.paymentsFor(rows),
        ]);
        return {
          rows: rows.map((r) => this.toRow(r, null, money, pays)),
          pageInfo: info,
        };
      },
    );
    return WalletService.hydratePage(page);
  }

  /**
   * Footer totals over the WHOLE filtered set (approved rows only — pending and
   * rejected never count), grouped by currency.
   *
   * Commission comes from `wallet_txn` itself (`idx_wtxn_*` on the wallet's
   * user). COD and fees live on `orders`, so they are summed there over the
   * orders that have a matching approved row — an order counts once, even if a
   * re-opened order has rows in two epochs. Pinning `merchantId` (the wallet
   * owner of an order row) keeps that a merchant-index range, not an orders
   * scan, for the normal one-wallet view.
   *
   * Cache: same version namespace as the grid, keyed WITHOUT page/sort so
   * paging never recomputes it; 30s like the grid.
   */
  async totals(
    viewer: WalletViewer,
    args: WalletTxnListArgs,
  ): Promise<
    {
      currencyCode: string;
      count: number;
      cod: string;
      fees: string;
      commission: string;
      commissionBase: string;
    }[]
  > {
    const userId = this.resolveTarget(viewer, args.userId);
    const where: Prisma.WalletTxnWhereInput = {
      ...this.buildWhere(userId, args),
      status: 'approved',
    };
    const sig = [
      'totals',
      userId,
      args.kind ?? '',
      args.docType ?? '',
      args.category ?? '',
      args.orderRef ?? '',
      (args.orderIds ?? []).join(','),
      (args.countryIds ?? []).join(','),
      args.currencyCode ?? '',
      args.minAmount ?? '',
      args.maxAmount ?? '',
      args.search ?? '',
      args.status ?? '',
      args.datePreset ?? 'all',
      args.dateFrom ?? '',
      args.dateTo ?? '',
    ].join('|');

    return getOrLoadStamped(
      this.cache,
      walletListStableKey('t2', sig),
      WALLET_LIST_TTL,
      nsStamp(this.cache, WALLET_STAMP_NS),
      async () => {
        const orderWhere: Prisma.OrderWhereInput = {
          ...(userId === null ? {} : { merchantId: userId }),
          walletTxns: { some: { ...where, kind: 'order' } },
        };
        const [txn, orders, costOrders, codOrders] = await Promise.all([
          this.db.walletTxn.groupBy({
            by: ['currencyCode'],
            where,
            _sum: { grossBase: true, grossSrc: true },
            _count: { _all: true },
          }),
          this.db.order.groupBy({
            by: ['currencyCode'],
            where: orderWhere,
            _sum: { feesTotal: true, deliveryFee: true, callcenterFee: true, rtoFee: true },
          }),
          // Product cost of settled delivered orders (see costOf).
          this.db.order.groupBy({
            by: ['currencyCode'],
            where: {
              ...orderWhere,
              OR: [{ type: 'drop_shipping' }, { financeManaged: true }],
              status: 'delivered',
              financeSettledAt: { not: null },
            },
            _sum: { primaryCostTotal: true, liftCostTotal: true, freeGiftCost: true, companyLiftNet: true },
          }),
          // COD = the "Total Orders" card's definition: delivered + paid
          // Payment-ON orders only. Returned / open orders never count.
          this.db.order.groupBy({
            by: ['currencyCode'],
            where: {
              ...orderWhere,
              status: 'delivered',
              financeManaged: true,
              payment: 'paid',
            },
            _sum: { grandTotal: true },
          }),
        ]);
        const costBy = new Map(
          costOrders.map((o) => [
            o.currencyCode,
            (o._sum.primaryCostTotal ?? ZERO)
              .add(o._sum.liftCostTotal ?? ZERO)
              .add(o._sum.freeGiftCost ?? ZERO)
              .add(o._sum.companyLiftNet ?? ZERO),
          ]),
        );
        const codBy = new Map(
          codOrders.map((o) => [o.currencyCode, o._sum.grandTotal ?? ZERO]),
        );
        const byCur = new Map(
          orders.map((o) => [
            o.currencyCode,
            {
              cod: codBy.get(o.currencyCode) ?? ZERO,
              // Drop-shipping operation fees live beside fees_total, not in it.
              fees: (o._sum.feesTotal ?? ZERO)
                .add(o._sum.deliveryFee ?? ZERO)
                .add(o._sum.callcenterFee ?? ZERO)
                .add(o._sum.rtoFee ?? ZERO)
                .add(costBy.get(o.currencyCode) ?? ZERO),
            },
          ]),
        );
        return txn
          .map((t) => {
            const cur = t.currencyCode ?? 'USD';
            const o = byCur.get(cur);
            return {
              currencyCode: cur,
              count: t._count._all,
              cod: (o?.cod ?? ZERO).toFixed(2),
              fees: (o?.fees ?? ZERO).toFixed(2),
              commission: (t._sum.grossSrc ?? t._sum.grossBase ?? ZERO).toFixed(
                2,
              ),
              commissionBase: (t._sum.grossBase ?? ZERO).toFixed(2),
            };
          })
          .sort((a, b) => a.currencyCode.localeCompare(b.currencyCode));
      },
    );
  }

  // ── Admin feed: every user's transactions ──────────────────────────────────

  /**
   * The `/transactions` page (admin only, `wallet.viewAll`). Same grid shape as
   * {@link list}, but NOT scoped to one wallet — `args.userId`, when given, is a
   * plain filter, not the security boundary it is on the self-service path.
   *
   * `userLabel` is resolved once per page with a single `IN` query on `users`
   * (25 ids), not a per-row lookup and not a DataLoader — the page is already
   * bounded, so the batch is one round trip.
   *
   * Cache: `wallet:list:admin|{sig}` — 30s, same tier as the self grid. A
   * delete or a status change is visible within the TTL; the feed is a staff
   * console, not a balance.
   */
  async adminList(
    args: WalletTxnListArgs,
    viewerId?: bigint | null,
    /** 127 — restrict to an agency's merchant set (ANDed with any `userId` filter). */
    agency?: { ids: bigint[]; token: string } | null,
  ) {
    const filterUserId = args.userId ? BigInt(args.userId) : null;
    const built = this.buildWhere(filterUserId, args);
    const where: Prisma.WalletTxnWhereInput = agency
      ? { AND: [built, { userId: { in: agency.ids } }] }
      : built;

    const dir: 'asc' | 'desc' = args.dir === SortDir.asc ? 'asc' : 'desc';
    const orderBy = (SORT_MAP[args.sort ?? ''] ?? SORT_MAP.date)(dir);

    // `users.viewPii` decides whether each counterparty label carries a
    // username; it MUST be in the cache signature so a PII holder and a plain
    // `wallet.viewAll` operator never share a cached page (see `users.list`).
    const canViewPii =
      viewerId == null
        ? false
        : await this.authz.hasAll(viewerId, ['users.viewPii']);

    const sig = [
      'admin',
      agency ? agency.token : 'all',
      canViewPii ? 'pii' : 'nopii',
      filterUserId ?? 'all',
      args.page,
      args.perPage,
      args.sort ?? 'date',
      dir,
      args.status ?? '',
      args.kind ?? '',
      args.docType ?? '',
      args.category ?? '',
      args.orderRef ?? '',
      (args.orderIds ?? []).join(','),
      (args.countryIds ?? []).join(','),
      args.currencyCode ?? '',
      args.minAmount ?? '',
      args.maxAmount ?? '',
      args.search ?? '',
      args.datePreset ?? 'all',
      args.dateFrom ?? '',
      args.dateTo ?? '',
    ].join('|');

    const page = await getOrLoadStamped(
      this.cache,
      walletListStableKey('t3', sig),
      WALLET_LIST_TTL,
      nsStamp(this.cache, WALLET_STAMP_NS),
      async () => {
        const total = await this.db.walletTxn.count({ where });
        const { skip, take, info } = paginate(args, total);

        const rows = await this.db.walletTxn.findMany({
          where,
          orderBy,
          skip,
          take,
        });

        const ids = [...new Set(rows.map((r) => r.userId))];
        const users = ids.length
          ? await this.db.users.findMany({
              where: { id: { in: ids } },
              select: { id: true, username: true },
            })
          : [];
        const label = new Map(
          users.map((u) => [
            u.id.toString(),
            merchantRef(u.id, u.username, canViewPii),
          ]),
        );

        const [money, pays] = await Promise.all([
          this.orderMoneyFor(rows),
          this.paymentsFor(rows),
        ]);
        return {
          rows: rows.map((r) =>
            this.toRow(r, label.get(r.userId.toString()) ?? null, money, pays),
          ),
          pageInfo: info,
        };
      },
    );
    return WalletService.hydratePage(page);
  }

  // ── Detail drawer ───────────────────────────────────────────────────────────

  async detail(viewer: WalletViewer, txnId: string) {
    let id: bigint;
    try {
      id = BigInt(txnId);
    } catch {
      throw AppException.validation('Bad transaction id.');
    }

    const row = await this.db.walletTxn.findUnique({
      where: { id },
    });
    if (!row) throw AppException.notFound('That transaction no longer exists.');
    if (
      !viewer.canViewAll &&
      row.userId !== viewer.id &&
      !(viewer.agencyIds?.some((i) => i === row.userId) ?? false)
    ) {
      // Same answer as "not found" — an id-guessing caller learns nothing.
      throw AppException.notFound('That transaction no longer exists.');
    }

    const base = {
      row: this.toRow(row, null, new Map(), await this.paymentsFor([row])),
      orderStatus: null as string | null,
      orderType: null as string | null,
      countryId: null as number | null,
      fees: [] as {
        feeKey: string;
        label: string;
        amount: string;
      }[],
      costLines: [] as {
        productId: number;
        kind: string;
        qty: number;
        unitCost: string;
        lineCost: string;
      }[],
      ledger: [] as {
        account: string;
        reason: string;
        amount: string;
        baseAmount: string;
      }[],
      breakdown: null as WalletTxnBreakdownModel | null,
      payment: null as WalletTxnPaymentModel | null,
      balance: null as unknown as WalletTxnBalanceModel,
      // 109 - admin correction trail.
      revision: row.revision,
      replacesTxnId: row.replacesTxnId?.toString() ?? null,
      replacedByTxnId: null as string | null,
      correctionDraft: null as WalletTxnCorrectionDraftModel | null,
    };
    base.balance = await this.balanceAround(row);
    if (row.status === 'rejected') {
      // Unique index on replaces_txn_id: a point lookup.
      const next = await this.db.walletTxn.findUnique({
        where: { replacesTxnId: row.id },
        select: { id: true },
      });
      base.replacedByTxnId = next?.id.toString() ?? null;
    }

    if (row.kind === 'payout') {
      base.payment = await this.paymentDetail(viewer, row.id);
    }

    if (row.kind !== 'order' || row.orderId == null || row.epoch == null) {
      if (row.kind === 'refund') base.orderStatus = 'refunded';
      if (
        viewer.canViewAll &&
        row.status !== 'rejected' &&
        (row.kind === 'refund' || row.kind === 'commission')
      ) {
        base.correctionDraft = {
          mode: 'amount',
          amountSrc: (row.grossSrc ?? row.grossBase).toFixed(2),
          primaryTotal: null,
          primaryCostTotal: null,
          deliveryLegFee: null,
          callcenterFee: null,
          rtoFee: null,
          primaryOther: null,
          liftTotal: null,
          liftCostTotal: null,
          freeGiftCost: null,
          liftOther: null,
          costLines: [],
          fees: [],
        };
      }
      return base;
    }

    const [order, fees, items, ledger] = await Promise.all([
      this.db.order.findUnique({
        where: { id: row.orderId },
        select: {
          status: true,
          epoch: true,
          payment: true,
          type: true,
          countryId: true,
          exchangeRate: true,
          primaryTotal: true,
          primaryCostTotal: true,
          liftTotal: true,
          liftCostTotal: true,
          freeGiftCost: true,
          deliveryFee: true,
          callcenterFee: true,
          rtoFee: true,
          marketerPrimaryNet: true,
          marketerLiftNet: true,
          companyLiftNet: true,
          feesTotal: true,
        },
      }),
      this.db.orderFee.findMany({
        where: { orderId: row.orderId, epoch: row.epoch },
        orderBy: { createdAt: 'asc' },
      }),
      this.db.orderItem.findMany({
        where: { orderId: row.orderId },
        select: { productId: true, kind: true, qty: true, unitCost: true },
        orderBy: [{ kind: 'asc' }, { id: 'asc' }],
      }),
      this.db.orderLedger.findMany({
        where: { orderId: row.orderId, epoch: row.epoch, userId: row.userId },
        orderBy: [{ account: 'asc' }, { id: 'asc' }],
      }),
    ]);

    base.orderStatus =
      order?.payment === 'refunded' ? 'delivered' : (order?.status ?? null);
    base.orderType = order?.type ?? null;
    base.countryId = order?.countryId ?? null;

    base.fees = fees.map((f) => ({
      feeKey: f.feeKey,
      label: f.label,
      amount: f.amount.toFixed(2),
    }));

    base.costLines = items.map((it) => ({
      productId: it.productId,
      kind: it.kind,
      qty: it.qty,
      unitCost: it.unitCost.toFixed(2),
      lineCost: it.unitCost.mul(new D(it.qty)).toFixed(2),
    }));

    base.ledger = ledger.map((l) => ({
      account: l.account,
      reason: l.reason,
      amount: l.amount.toFixed(2),
      baseAmount: l.baseAmount.toFixed(2),
    }));

    // A transaction from an EARLIER epoch (the order was Reset and settled again
    // since) must not be painted with the order's CURRENT snapshot — the
    // columns below hold only the latest settlement. Its own truth is the
    // ledger of ITS epoch, which Reset never rewrites (it appends `reverse`
    // rows), so the figures and the status are rebuilt from the `settle` rows.
    const oldEpoch = order != null && order.epoch !== row.epoch;
    const settleRows = ledger.filter(
      (l) => l.reason === 'settle' && l.userId === row.userId,
    );
    const sumAcct = (account: string): Prisma.Decimal =>
      settleRows
        .filter((l) => l.account === account)
        .reduce((s, l) => s.add(l.amount), ZERO);

    if (order && oldEpoch) {
      const primaryNet = sumAcct('marketer_primary');
      const liftNet = sumAcct('marketer_lift');
      // Merchant-side `fees` rows are negative; owed amount is their negation.
      const feesOwed = sumAcct('fees').negated();
      const returnedShape = primaryNet.isZero() && feesOwed.gt(0);
      // The ledger stores only the NET, so the operation legs (delivery +
      // call-center) that were deducted inside it are recovered from settle()'s
      // own identity: net = total − cost − delivery − callcenter − rto. Only for
      // a delivered drop-shipping settlement (the only shape that deducts them
      // inside the net); never negative; best-effort if the lines were edited
      // after a Reset, since the cost used is the order's current one.
      const opLegs =
        order.type === 'drop_shipping' && primaryNet.gt(0)
          ? D.max(
              ZERO,
              order.primaryTotal.sub(order.primaryCostTotal).sub(primaryNet),
            )
          : ZERO;
      // The status this settlement recorded, not the order's status today.
      if (primaryNet.gt(0)) base.orderStatus = 'delivered';
      else if (returnedShape) base.orderStatus = 'returned';
      base.breakdown = {
        primaryTotal: order.primaryTotal.toFixed(2),
        primaryCostTotal: order.primaryCostTotal.toFixed(2),
        deliveryFee: opLegs.toFixed(2),
        callcenterFee: '0.00',
        deliveryLegFee: opLegs.toFixed(2),
        // A returned settlement is its fee rows only (the RTO leg plus any
        // accrued fees); a delivered one carries them inside the net.
        rtoFee: returnedShape ? feesOwed.toFixed(2) : '0.00',
        primaryNet: primaryNet.toFixed(2),
        liftTotal: order.liftTotal.toFixed(2),
        liftCostTotal: order.liftCostTotal.toFixed(2),
        liftProfit: order.liftTotal.sub(order.liftCostTotal).toFixed(2),
        marketerLiftNet: liftNet.toFixed(2),
        liftFeesTotal: '0.00',
        liftNetAfterFees: liftNet.toFixed(2),
        companyLiftNet: '0.00',
        freeGiftCost: order.freeGiftCost.toFixed(2),
        feesTotal: returnedShape ? '0.00' : feesOwed.toFixed(2),
        // What THIS settlement moved in his wallet: the sum of its own rows.
        payout: settleRows
          .filter((l) => l.userId === row.userId)
          .reduce((s, l) => s.add(l.amount), ZERO)
          .toFixed(2),
        exchangeRate: order.exchangeRate.toFixed(6),
      };
    } else if (order) {
      const primaryNet = order.marketerPrimaryNet ?? ZERO;
      const liftNet = order.marketerLiftNet ?? ZERO;
      const feesTotal = order.feesTotal ?? ZERO;
      // The fee profile's per-unit up-sell / cross-sell lines, read straight
      // from the accrued fee rows — never a number invented here.
      const liftFees = fees
        .filter((f) => f.feeKey === 'order.upsell' || f.feeKey === 'order.crosssell')
        .reduce((s, f) => s.add(f.amount), ZERO);
      base.breakdown = {
        primaryTotal: order.primaryTotal.toFixed(2),
        primaryCostTotal: order.primaryCostTotal.toFixed(2),
        // Delivery + the call-center leg that rides with it on a delivered
        // drop-shipping order — the two are deducted together in primaryNet
        // (order-money.ts), so the drawer/print must show them together or the
        // lines stop adding up to the net.
        deliveryFee: order.deliveryFee.add(order.callcenterFee).toFixed(2),
        callcenterFee: order.callcenterFee.toFixed(2),
        deliveryLegFee: order.deliveryFee.toFixed(2),
        rtoFee: order.rtoFee.toFixed(2),
        primaryNet: primaryNet.toFixed(2),
        liftTotal: order.liftTotal.toFixed(2),
        liftCostTotal: order.liftCostTotal.toFixed(2),
        liftProfit: order.liftTotal.sub(order.liftCostTotal).toFixed(2),
        marketerLiftNet: liftNet.toFixed(2),
        liftFeesTotal: liftFees.toFixed(2),
        liftNetAfterFees: liftNet.sub(liftFees).toFixed(2),
        companyLiftNet: (order.companyLiftNet ?? ZERO).toFixed(2),
        freeGiftCost: order.freeGiftCost.toFixed(2),
        feesTotal: feesTotal.toFixed(2),
        // What actually landed in this wallet = his profit minus the fees
        // charged to him. Equals row.grossSrc by construction.
        payout: primaryNet.add(liftNet).sub(feesTotal).toFixed(2),
        exchangeRate: order.exchangeRate.toFixed(6),
      };
    }

    // 109 - a CORRECTED row renders the admin's numbers, not a re-derivation
    // from the order (which was deliberately left untouched).
    const snap = row.correction as {
      mode?: string;
      breakdown?: WalletTxnBreakdownModel;
      costLines?: typeof base.costLines;
      fees?: typeof base.fees;
    } | null;
    if (snap?.mode === 'order' && snap.breakdown) {
      base.breakdown = snap.breakdown;
      base.costLines = snap.costLines ?? [];
      base.fees = snap.fees ?? [];
    }

    if (viewer.canViewAll && row.status !== 'rejected' && base.breakdown) {
      const d = buildOrderDraft({
        breakdown: base.breakdown,
        costLines: base.costLines,
        fees: base.fees,
        targetPayout: row.grossSrc?.toFixed(2) ?? null,
      });
      base.correctionDraft = { mode: 'order', amountSrc: null, ...d };
    }

    return base;
  }

  /**
   * The available balance before / after ONE transaction, and what it changed.
   *
   * 1. The journal (078) — exact: the transaction's most recent journal row
   *    carries the balance after it and its own change. Every movement since
   *    078 is there (settle, reset, approve / hold / reject, withdrawal,
   *    invoice payment).
   * 2. A transaction older than the journal: anchored on the journal's
   *    "balance brought forward" row (the true balance at 078) and walked back
   *    over the approved rows between this one and it. Exact for every row
   *    that still exists — the 30-day purge removes only OLD order rows, never
   *    anything newer than a row being viewed.
   * Local figures use the row's own rate (src / base); a USD row has none.
   */
  private async balanceAround(
    row: Prisma.WalletTxnGetPayload<Record<string, never>>,
  ): Promise<WalletTxnBalanceModel> {
    let after: Prisma.Decimal;
    let change: Prisma.Decimal;

    const journaled = await this.db.walletJournal.findFirst({
      where: { walletTxnId: row.id },
      orderBy: { id: 'desc' },
    });
    if (journaled) {
      after = journaled.balanceAfterBase;
      change = journaled.deltaBase;
    } else {
      const anchor = await this.db.walletJournal.findFirst({
        where: { userId: row.userId, event: 'opening' },
        // Time order, not id: walks THIS wallet's rows on idx_wj_user_time (the
        // brought-forward line is its first). Ordering by id would scan the
        // primary key across every wallet's rows.
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      const later = await this.db.walletTxn.aggregate({
        where: {
          userId: row.userId,
          status: 'approved',
          OR: [
            { createdAt: { gt: row.createdAt } },
            { createdAt: row.createdAt, id: { gt: row.id } },
          ],
          // Only the rows between this one and the anchor: everything after
          // the anchor is already inside the anchor's successors.
          ...(anchor ? { AND: [{ createdAt: { lt: anchor.createdAt } }] } : {}),
        },
        _sum: { grossBase: true },
      });
      const base = anchor
        ? anchor.balanceAfterBase
        : ((
            await this.db.walletRollup.findUnique({
              where: { userId: row.userId },
            })
          )?.withdrawnBase ?? ZERO);
      after = base.sub(later._sum.grossBase ?? ZERO);
      change = row.status === 'approved' ? row.grossBase : ZERO;
    }
    const before = after.sub(change);

    const usd = row.currencyCode && row.currencyCode !== 'USD';
    const rate =
      usd && row.grossSrc && !row.grossBase.isZero()
        ? row.grossSrc.div(row.grossBase)
        : null;
    const local = (v: Prisma.Decimal): string | null =>
      rate ? v.mul(rate).toFixed(2) : null;

    return {
      beforeBase: before.toFixed(2),
      afterBase: after.toFixed(2),
      changeBase: change.toFixed(2),
      beforeSrc: local(before),
      afterSrc: local(after),
      changeSrc: local(change),
      currencyCode: rate ? (row.currencyCode ?? null) : null,
    };
  }

  /**
   * Everything the drawer shows for a withdrawal / invoice payment row: amounts
   * in both currencies, the balance around it (snapshotted at the moment it
   * moved — 077), when it was requested and decided, by whom, the note and the
   * proof. One lookup on the unique `wallet_txn_id`; cold path (a drawer open).
   */
  private async paymentDetail(
    viewer: WalletViewer,
    txnId: bigint,
  ): Promise<WalletTxnPaymentModel | null> {
    const p = await this.db.walletInvoicePayment.findUnique({
      where: { walletTxnId: txnId },
    });
    if (!p) return null;

    let decidedByLabel: string | null = null;
    if (p.decidedBy != null) {
      const canViewPii =
        viewer.canViewAll &&
        (await this.authz.hasAll(viewer.id, ['users.viewPii']));
      const u = await this.db.users.findUnique({
        where: { id: p.decidedBy },
        select: { id: true, username: true },
      });
      decidedByLabel = u ? merchantRef(u.id, u.username, canViewPii) : null;
    }

    const since = p.decidedAt ?? p.createdAt;
    const live = p.status === 'approved';
    const deadline = live ? paymentEditDeadline(since) : null;
    const canEdit =
      live &&
      viewer.canViewAll &&
      deadline != null &&
      Date.now() <= deadline.getTime() &&
      (await this.authz.hasAll(viewer.id, ['wallet.invoices.settle']));

    return {
      paymentId: p.id.toString(),
      bankAccountId: p.bankAccountId?.toString() ?? null,
      bankLabel: p.bankNameSnap
        ? bankLabel(p.bankNameSnap, p.fieldsSnap)
        : null,
      canEdit,
      editableUntil: deadline,
      direction: p.direction,
      source: p.source,
      note: p.note ?? null,
      proofUrl: p.proofPath ?? null,
      currencyCode: p.currencyCode,
      amountSrc: p.amountSrc.toFixed(2),
      amountBase: p.amountBase.toFixed(2),
      requestedAt: p.createdAt,
      decidedAt: p.decidedAt ?? null,
      decidedByLabel,
    };
  }

  /**
   * The "Invoice" card's positive amount + currency, for a wallet already known
   * to be in debt (`withdrawnBase < 0`). Owner's rule: one local currency
   * across the settled rows ⇒ that currency; otherwise USD.
   */
  private async resolveInvoiceView(
    userId: bigint,
    withdrawnBase: Prisma.Decimal,
  ): Promise<{ amount: string; currency: string }> {
    const { currency, blendedRate } = await this.payoutRate(userId);
    return {
      amount: withdrawnBase.negated().mul(blendedRate).toFixed(2),
      currency,
    };
  }

  /** The one-wallet twin of `InvoicesService.resolveCurrencies`. */
  private async payoutRate(userId: bigint): Promise<PayoutRate> {
    const groups = await this.db.walletTxn.groupBy({
      by: ['currencyCode'],
      where: { userId, status: 'approved', currencyCode: { not: null } },
      _sum: { grossBase: true, grossSrc: true },
    });
    const only = groups[0];
    const currency = only?.currencyCode;
    if (groups.length !== 1 || !currency) {
      return { currency: 'USD', blendedRate: new D(1) };
    }
    const base = only._sum.grossBase ?? ZERO;
    const src = only._sum.grossSrc ?? ZERO;
    return {
      currency,
      blendedRate:
        base.isZero() || src.isZero() ? new D(1) : src.div(base).abs(),
    };
  }

  /** The stored balance as the card shows it, BEFORE any hold. */
  async balanceView(userId: bigint, base?: Prisma.Decimal): Promise<BalanceView> {
    const stored =
      base ??
      (await this.db.walletRollup.findUnique({ where: { userId } }))
        ?.withdrawnBase ??
      ZERO;
    const local = await this.localViewOfTxns(userId, 'approved', stored);
    return {
      base: stored,
      src: new D(local.amount),
      currency: local.currency,
    };
  }

  /** The balance and what is left of it after the hold (143). */
  private async availableView(
    userId: bigint,
    base?: Prisma.Decimal,
  ): Promise<{
    balance: BalanceView;
    available: ReturnType<typeof afterHold>;
    holdNote: string | null;
  }> {
    const [balance, hold] = await Promise.all([
      this.balanceView(userId, base),
      this.db.walletHold.findUnique({ where: { userId } }),
    ]);
    const payout = hold
      ? await this.payoutRate(userId)
      : { currency: 'USD', blendedRate: new D(1) };
    return {
      balance,
      available: afterHold(balance, hold, payout),
      holdNote: hold?.note ?? null,
    };
  }

  /**
   * What makes a full wallet export end on the Available card, to the cent:
   *
   *   hold    the closing "Hold" line (143), null without one;
   *   reset   the last wallet reset's figures restated so it cancels what came
   *           before it. Its stored row is always in USD, which a "Due COD"
   *           column in local money cannot add up.
   *
   * Null when the filters show only part of the wallet: that total is not a
   * balance. No cache: one export at a time, a few indexed reads.
   */
  async exportClosing(
    viewer: WalletViewer,
    args: WalletTxnListArgs,
  ): Promise<{
    hold: {
      grossSrc: string;
      grossBase: string;
      currencyCode: string;
      setAt: Date;
    } | null;
    reset: { id: string; grossSrc: string | null; grossBase: string } | null;
  } | null> {
    const userId = this.resolveTarget(viewer, args.userId);
    const { status, ...rest } = args;
    if (status && status !== WalletTxnStatusGql.approved) return null;
    const filters = this.buildWhere(userId, rest as WalletTxnListArgs);
    if (Object.keys(filters).some((k) => k !== 'userId')) return null;

    const [{ balance, available }, hold, lastReset] = await Promise.all([
      this.availableView(userId),
      this.db.walletHold.findUnique({ where: { userId } }),
      this.db.walletTxn.findFirst({
        where: { userId, kind: 'adjustment', status: 'approved' },
        orderBy: { id: 'desc' },
        select: { id: true },
      }),
    ]);

    let reset: { id: string; grossSrc: string | null; grossBase: string } | null =
      null;
    if (lastReset) {
      const others = await this.db.walletTxn.groupBy({
        by: ['currencyCode'],
        where: { userId, status: 'approved', id: { not: lastReset.id } },
        _sum: { grossBase: true, grossSrc: true },
      });
      const sum = (key: 'grossBase' | 'grossSrc'): Prisma.Decimal =>
        others.reduce((s, g) => s.add(g._sum[key] ?? ZERO), ZERO);
      // Several currencies in one column never add up to a balance; leave it.
      const mixed =
        balance.currency === 'USD' &&
        !balance.base.isZero() &&
        others.length > 1;
      reset = {
        id: lastReset.id.toString(),
        grossSrc: mixed ? null : balance.src.sub(sum('grossSrc')).toFixed(2),
        grossBase: balance.base.sub(sum('grossBase')).toFixed(2),
      };
    }

    const held = balance.base.sub(available.base);
    return {
      hold:
        hold && held.gt(0)
          ? {
              grossSrc: available.src.sub(balance.src).toFixed(2),
              grossBase: held.negated().toFixed(2),
              currencyCode: balance.currency,
              setAt: hold.updatedAt,
            }
          : null,
      reset,
    };
  }

  /**
   * Local-currency display of a settled-money card. Same rule and blended rate
   * as `InvoicesService.resolveCurrencies` (what the withdraw dialog uses):
   * exactly ONE currency among the user's rows in `status` ⇒ that currency, else
   * USD. The USD row a wallet reset writes is not a currency he trades in, so it
   * is left out. Display only — the USD figure is never derived from this.
   */
  private async localViewOfTxns(
    userId: bigint,
    status: 'pending' | 'approved',
    base: Prisma.Decimal,
  ): Promise<{ amount: string; currency: string }> {
    const usd = { amount: base.toFixed(2), currency: 'USD' };
    if (base.isZero()) return usd;
    // The approved balance starts again at a reset, so only rows after the last
    // one may set the rate: cancelled history (any rate) must not move it.
    const since = status === 'approved' ? await this.sinceReset(userId) : {};
    const groups = await this.db.walletTxn.groupBy({
      by: ['currencyCode'],
      where: {
        userId,
        status,
        kind: { not: 'adjustment' },
        currencyCode: { not: null },
        ...since,
      },
      _sum: { grossBase: true, grossSrc: true },
    });
    const only = groups[0];
    if (groups.length !== 1 || !only?.currencyCode) return usd;
    const b = only._sum.grossBase ?? ZERO;
    const s = only._sum.grossSrc ?? ZERO;
    // One side netting to zero gives no rate; 1:1 would be an invented one.
    if (b.isZero() || s.isZero()) return usd;
    const rate = s.div(b).abs();
    return { amount: base.mul(rate).toFixed(2), currency: only.currencyCode };
  }

  /**
   * Filter for "written after this wallet's last reset". A reset leaves its own
   * `adjustment` row; one that only had held money to clear leaves just the
   * order rows it rejected. Empty for a wallet that was never reset.
   */
  private async sinceReset(
    userId: bigint,
  ): Promise<Prisma.WalletTxnWhereInput> {
    const [zeroed, held] = await Promise.all([
      this.db.walletTxn.findFirst({
        where: { userId, kind: 'adjustment' },
        orderBy: { id: 'desc' },
        select: { id: true },
      }),
      this.db.walletTxn.findFirst({
        where: {
          userId,
          kind: 'order',
          status: 'rejected',
          note: 'reset',
          decidedBy: { not: null },
        },
        orderBy: { decidedAt: 'desc' },
        select: { decidedAt: true },
      }),
    ]);
    return {
      ...(zeroed ? { id: { gt: zeroed.id } } : {}),
      ...(held?.decidedAt ? { createdAt: { gt: held.decidedAt } } : {}),
    };
  }

  /**
   * Total Withdrawn + Total Fees, cached per owner against his own rollup
   * version (see `walletLifetimeKey`). Plain strings in the cached document so
   * it survives the JSON round-trip through Redis.
   */
  private async lifetime(
    userId: bigint,
    ver: bigint,
  ): Promise<{
    withdrawals: { base: Prisma.Decimal; local: { amount: string; currency: string } };
    fees: { base: Prisma.Decimal; local: { amount: string; currency: string } };
  }> {
    const doc = await getOrLoadStamped(
      this.cache,
      walletLifetimeKey(userId),
      WALLET_LIFETIME_TTL,
      // The owner's balance version AND his fees signal: either moving rebuilds.
      async () => {
        const [fees] = await this.cache.mgetStrings([`ver:${walletFeesNs(userId)}`]);
        return `${ver}.${fees ?? '0'}`;
      },
      async () => {
        const [w, f] = await Promise.all([
          this.totalWithdrawn(userId),
          this.totalFees(userId),
        ]);
        return {
          w: { base: w.base.toFixed(2), local: w.local },
          f: { base: f.base.toFixed(2), local: f.local },
        };
      },
    );
    return {
      withdrawals: { base: new D(doc.w.base), local: doc.w.local },
      fees: { base: new D(doc.f.base), local: doc.f.local },
    };
  }

  /**
   * Total Withdrawn: everything this owner has ever drawn out, USD + local.
   *
   * Source is `wallet_txn kind='payout'` with a NEGATIVE gross (the cash-out
   * mirror written by `applyWithdrawal`, 052) — payouts are exempt from the
   * 30-day sweep, so unlike order rows this is the permanent record, and the
   * set is tiny (one row per withdrawal). Invoice payments (positive payouts)
   * are money the merchant paid IN and are deliberately not counted.
   * Local money only when every withdrawal shares one currency.
   */
  private async totalWithdrawn(userId: bigint): Promise<{
    base: Prisma.Decimal;
    local: { amount: string; currency: string };
  }> {
    const groups = await this.db.walletTxn.groupBy({
      by: ['currencyCode'],
      // `approved` only: an EDITED withdrawal leaves its old row `rejected`, and
      // a rejected row never moved the balance, so it must not count here either.
      where: { userId, kind: 'payout', status: 'approved', grossBase: { lt: 0 } },
      _sum: { grossBase: true, grossSrc: true },
    });
    const base = groups
      .reduce((s, g) => s.add(g._sum.grossBase ?? ZERO), ZERO)
      .negated();
    const only = groups[0];
    const local =
      groups.length === 1 && only?.currencyCode && !base.isZero()
        ? {
            amount: (only._sum.grossSrc ?? ZERO).negated().toFixed(2),
            currency: only.currencyCode,
          }
        : { amount: base.toFixed(2), currency: 'USD' };
    return { base, local };
  }

  /**
   * Total Fees: every fee ever charged to this owner, across all of his orders,
   * NET of resets (a reset posts a compensating row, so a reversed fee nets out).
   *
   * `order_ledger` is the permanent record — never purged — and
   * `idx_ledger_user_account` (081) turns the SUM into an index-only range over
   * just his fee rows. The join to `orders` is only for the currency, so local
   * money can headline when the owner works in one currency. Stored negative on
   * the ledger (he owes them); shown positive.
   */
  private async totalFees(userId: bigint): Promise<{
    base: Prisma.Decimal;
    local: { amount: string; currency: string };
  }> {
    const rows = await this.db.$queryRaw<
      Array<{
        currency_code: string;
        amount: Prisma.Decimal | null;
        base_amount: Prisma.Decimal | null;
      }>
    >`SELECT o.currency_code AS currency_code,
             SUM(l.amount) AS amount,
             SUM(l.base_amount) AS base_amount
        FROM order_ledger l
        JOIN orders o ON o.id = l.order_id
       WHERE l.user_id = ${userId} AND l.account = 'fees'
       GROUP BY o.currency_code`;
    // 130 — when an agency PAYS an order's fees (fee_payer_id), the delivery + call-center
    // legs are NOT this merchant's fees: they sit in the PAYER's own ledger row (counted above).
    // A DELIVERED order whose money we hold carries its product cost, and a
    // drop-shipping one also its delivery + call-center fees (and, on old 50/50-split orders, our lift share) INSIDE the commission (no `fees` ledger row — RTO is the only one that gets
    // a row), so the ledger sum above misses them. Add them from the order's
    // snapshot; a reset order has them zeroed and finance_settled_at cleared, so
    // it nets out the same way the ledger does.
    const ops = await this.db.$queryRaw<
      Array<{ currency_code: string; amount: Prisma.Decimal | null; base_amount: Prisma.Decimal | null }>
    >`SELECT currency_code,
             SUM(IF(fee_payer_id IS NULL AND type = 'drop_shipping', delivery_fee + callcenter_fee, 0) + primary_cost_total + lift_cost_total + free_gift_cost + COALESCE(company_lift_net, 0)) AS amount,
             SUM(ROUND((IF(fee_payer_id IS NULL AND type = 'drop_shipping', delivery_fee + callcenter_fee, 0) + primary_cost_total + lift_cost_total + free_gift_cost + COALESCE(company_lift_net, 0)) / exchange_rate, 2)) AS base_amount
        FROM orders
       WHERE merchant_id = ${userId} AND deleted_at IS NULL
         AND IF(type = 'drop_shipping', fee_profile_id IS NULL, finance_managed = 1)
         AND status = 'delivered' AND finance_settled_at IS NOT NULL
         AND exchange_rate > 0
       GROUP BY currency_code`;
    const byCur = new Map<string, { amount: Prisma.Decimal; base: Prisma.Decimal }>();
    // 105: store fees are plain wallet rows (no order), always USD.
    const storeFees = await this.db.walletTxn.aggregate({
      where: { userId, kind: 'store_fee', status: 'approved' },
      _sum: { grossBase: true },
    });
    const sf = (storeFees._sum.grossBase ?? ZERO).negated();
    if (!sf.isZero()) byCur.set('USD', { amount: sf, base: sf });
    for (const r of rows) {
      const prev = byCur.get(r.currency_code) ?? { amount: ZERO, base: ZERO };
      byCur.set(r.currency_code, { amount: prev.amount.add(new D(r.amount ?? 0).negated()), base: prev.base.add(new D(r.base_amount ?? 0).negated()) });
    }
    for (const r of ops) {
      const cur = byCur.get(r.currency_code) ?? { amount: ZERO, base: ZERO };
      byCur.set(r.currency_code, {
        amount: cur.amount.add(new D(r.amount ?? 0)),
        base: cur.base.add(new D(r.base_amount ?? 0)),
      });
    }
    const base = [...byCur.values()].reduce((s, v) => s.add(v.base), ZERO);
    const only = byCur.size === 1 ? [...byCur.entries()][0] : null;
    const local =
      only && !base.isZero()
        ? { amount: only[1].amount.toFixed(2), currency: only[0] }
        : { amount: base.toFixed(2), currency: 'USD' };
    return { base, local };
  }

  /**
   * Badge on the "Dispatching" button. Cache policy: none — a single COUNT on
   * the (merchant_id, status) index, and the set moves on every status change.
   */
  async dispatchedCount(
    viewer: WalletViewer,
    forUserId?: string | null,
  ): Promise<number> {
    return this.db.order.count({
      where: { merchantId: this.resolveTarget(viewer, forUserId), status: 'dip' },
    });
  }

  /**
   * The "Dispatching" popup: every order of this wallet in DIP, with COD (final
   * price) and the Fees delivery WILL charge. Nothing is booked before delivery,
   * so the figure comes from `badgesFor` (OrdersService.finBadgesFor — the
   * Orders list's estimate): its amount is COD − fees − product cost, or the
   * fees themselves when the profile has Payment off.
   *
   * Cache policy: the list is not cached (DIP membership moves on every status
   * change); the per-order estimate is, inside finBadgesFor.
   */
  async dispatched(
    viewer: WalletViewer,
    forUserId: string | null,
    badgesFor: (
      ids: bigint[],
    ) => Promise<Map<string, { kind: string; amount: string } | null>>,
  ): Promise<{
    rows: { orderId: string; currencyCode: string; cod: string; fees: string }[];
    totals: { currencyCode: string; count: number; cod: string; fees: string }[];
  }> {
    const orders = await this.db.order.findMany({
      where: { merchantId: this.resolveTarget(viewer, forUserId), status: 'dip' },
      orderBy: { id: 'desc' },
      select: { id: true, currencyCode: true, grandTotal: true, finalTotal: true },
    });
    const rows: { orderId: string; currencyCode: string; cod: string; fees: string }[] = [];
    const sums = new Map<string, { count: number; cod: Prisma.Decimal; fees: Prisma.Decimal }>();
    // Batched so one large wallet never becomes one huge IN (...) read.
    for (let i = 0; i < orders.length; i += DISPATCHED_BATCH) {
      const batch = orders.slice(i, i + DISPATCHED_BATCH);
      const badges = await badgesFor(batch.map((o) => o.id));
      for (const o of batch) {
        const cod = o.finalTotal ?? o.grandTotal;
        const badge = badges.get(o.id.toString());
        const fees = !badge
          ? ZERO
          : badge.kind === 'fees'
            ? new D(badge.amount)
            : cod.sub(badge.amount);
        rows.push({
          orderId: o.id.toString(),
          currencyCode: o.currencyCode,
          cod: cod.toFixed(2),
          fees: fees.toFixed(2),
        });
        const t = sums.get(o.currencyCode) ?? { count: 0, cod: ZERO, fees: ZERO };
        sums.set(o.currencyCode, {
          count: t.count + 1,
          cod: t.cod.add(cod),
          fees: t.fees.add(fees),
        });
      }
    }
    return {
      rows,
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

  /**
   * Countries that have at least one wallet row — options for the "Source"
   * filter. Scoped like every other read (self unless `wallet.viewAll`), cached
   * under the wallet-list version so a settlement refreshes it.
   */
  async countries(
    viewer: WalletViewer,
    forUserId?: string | null,
  ): Promise<{ id: number; code: string; nameEn: string; nameAr: string }[]> {
    const scoped = !viewer.canViewAll
      ? this.resolveTarget(viewer, forUserId)
      : forUserId
        ? this.resolveTarget(viewer, forUserId)
        : null;
    return getOrLoadStamped(
      this.cache,
      `wallet:countries2:${scoped ?? 'all'}`,
      WALLET_LIST_TTL,
      nsStamp(this.cache, WALLET_STAMP_NS),
      async () => {
        const rows =
          scoped === null
            ? await this.db.$queryRaw<
                { id: number; code: string; name_en: string; name_ar: string }[]
              >`SELECT DISTINCT c.id, c.code, c.name_en, c.name_ar
                 FROM wallet_txn t
                 JOIN orders o ON o.id = t.order_id
                 JOIN countries c ON c.id = o.country_id
                 ORDER BY c.name_en`
            : await this.db.$queryRaw<
                { id: number; code: string; name_en: string; name_ar: string }[]
              >`SELECT DISTINCT c.id, c.code, c.name_en, c.name_ar
                 FROM wallet_txn t
                 JOIN orders o ON o.id = t.order_id
                 JOIN countries c ON c.id = o.country_id
                 WHERE t.user_id = ${scoped}
                 ORDER BY c.name_en`;
        return rows.map((r) => ({
          id: Number(r.id),
          code: r.code,
          nameEn: r.name_en,
          nameAr: r.name_ar,
        }));
      },
    );
  }

  /**
   * Currencies with a usable exchange rate (141). Not cached: one small read when
   * a form opens, and the rate beside it must be today's.
   */
  async currencies(): Promise<{ code: string; rate: string }[]> {
    return [...(await liveRates(this.db))]
      .map(([code, rate]) => ({ code, rate: rate.toFixed(6) }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  // ── Cache invalidation (called by the write service after commit) ───────────

  async invalidateOverview(userId: bigint | string): Promise<void> {
    await this.cache.del(walletOverviewKey(userId));
  }

  /**
   * Broad by nature — one status change or delete can change which rows a
   * page shows and in what order, on both the self grid and the admin feed.
   * Versioned namespace, never a wildcard scan (doctrine §5.1). Called by
   * {@link WalletWriteService} right after its transaction commits.
   */
  async invalidateLists(): Promise<void> {
    await this.cache.bumpVersion(WALLET_LIST_NS);
    // `/wallets` (invoices) reads `wallet_rollup`, which every wallet write
    // moves. `deleteWalletTxn` used to refresh only the wallet grid and left the
    // Invoices table showing the deleted transaction's balance.
    await this.cache.bumpVersion(INVOICES_LIST_NS);
  }

  // ── internals ──────────────────────────────────────────────────────────────

  /**
   * The withdrawal / invoice payment behind each payout row on this page — one
   * `wallet_txn_id IN (…)` lookup on the unique link column, bounded by
   * `perPage`, run inside the cached loader. Keyed by txn id.
   */
  private async paymentsFor(
    rows: readonly { id: bigint; kind: string }[],
  ): Promise<Map<string, RowPayment>> {
    const ids = rows.filter((r) => r.kind === 'payout').map((r) => r.id);
    if (ids.length === 0) return new Map();
    const pays = await this.db.walletInvoicePayment.findMany({
      where: { walletTxnId: { in: ids } },
      select: {
        walletTxnId: true,
        direction: true,
        note: true,
        proofPath: true,
      },
    });
    return new Map(
      pays.map((p) => [
        String(p.walletTxnId),
        { direction: p.direction, note: p.note, proofPath: p.proofPath },
      ]),
    );
  }

  /**
   * Export only: the fees behind each row, by fee key — one `order_id IN (…)`
   * lookup on the uq_fees_event index, bounded by the export chunk (500). Only
   * the row's own epoch counts, matching what `getTxn` shows in its drawer.
   * Key = `${orderId}:${epoch}`. Cold path (an export), so no cache.
   */
  async feesByRow(
    rows: readonly { orderId: string | null; epoch: number | null }[],
  ): Promise<{
    fees: Map<string, Map<string, Prisma.Decimal>>;
    orders: Map<
      string,
      { cost: Prisma.Decimal; company: Prisma.Decimal; delivery: Prisma.Decimal; rto: Prisma.Decimal }
    >;
  }> {
    const ids = [
      ...new Set(
        rows.map((r) => r.orderId).filter((x): x is string => x != null),
      ),
    ].map((x) => BigInt(x));
    const out = new Map<string, Map<string, Prisma.Decimal>>();
    const orders = new Map<
      string,
      { cost: Prisma.Decimal; company: Prisma.Decimal; delivery: Prisma.Decimal; rto: Prisma.Decimal }
    >();
    if (ids.length === 0) return { fees: out, orders };
    const [fees, ords] = await Promise.all([
      this.db.orderFee.findMany({
        where: { orderId: { in: ids } },
        select: { orderId: true, epoch: true, feeKey: true, amount: true },
      }),
      this.db.order.findMany({
        where: { id: { in: ids } },
        select: {
          id: true,
          type: true,
          status: true,
          financeManaged: true,
          financeSettledAt: true,
          primaryCostTotal: true,
          liftCostTotal: true,
          freeGiftCost: true,
          companyLiftNet: true,
          deliveryFee: true,
          callcenterFee: true,
          rtoFee: true,
        },
      }),
    ]);
    for (const o of ords) {
      orders.set(o.id.toString(), {
        cost: productCostOf(o),
        company: companyShareOf(o),
        delivery: o.deliveryFee.add(o.callcenterFee),
        rto: o.rtoFee,
      });
    }
    for (const f of fees) {
      const k = `${f.orderId}:${f.epoch}`;
      const m = out.get(k) ?? new Map<string, Prisma.Decimal>();
      m.set(f.feeKey, (m.get(f.feeKey) ?? ZERO).add(f.amount));
      out.set(k, m);
    }
    return { fees: out, orders };
  }

  /**
   * Export only: the products of each row's order in one value, first line first:
   * "x2 Lamp / x1 Bag". Lines of the same product add up. One `order_id IN (…)` lookup on idx_items_order, bounded by the
   * export chunk. An archived product keeps its name. Cold path, so no cache.
   */
  async productsByOrder(
    rows: readonly { orderId: string | null }[],
  ): Promise<Map<string, string>> {
    const ids = [
      ...new Set(
        rows.map((r) => r.orderId).filter((x): x is string => x != null),
      ),
    ].map((x) => BigInt(x));
    if (ids.length === 0) return new Map();
    const items = await this.db.orderItem.findMany({
      where: { orderId: { in: ids } },
      orderBy: { id: 'asc' },
      select: {
        orderId: true,
        qty: true,
        sku: {
          select: { products: { select: { titleEn: true, titleAr: true } } },
        },
      },
    });
    const byOrder = new Map<string, Map<string, number>>();
    for (const i of items) {
      const name = i.sku?.products.titleEn || i.sku?.products.titleAr;
      if (!name) continue;
      const k = i.orderId.toString();
      const qtys = byOrder.get(k) ?? new Map<string, number>();
      byOrder.set(k, qtys.set(name, (qtys.get(name) ?? 0) + i.qty));
    }
    return new Map(
      [...byOrder].map(([k, qtys]) => [
        k,
        [...qtys].map(([name, qty]) => `x${qty} ${name}`).join(' / '),
      ]),
    );
  }

  /**
   * COD / primary total / fees for the orders on ONE page of rows — a single
   * `id IN (…)` primary-key lookup bounded by `perPage`, run inside the cached
   * loader so a cache hit costs nothing extra. Order currency, 2dp strings.
   */
  private async orderMoneyFor(
    rows: readonly { orderId: bigint | null }[],
  ): Promise<
    Map<
      string,
      {
        cod: string;
        primary: string;
        fees: string;
        reference: string | null;
        status: string;
        codCounts: boolean;
        refunded: boolean;
      }
    >
  > {
    const ids = [
      ...new Set(
        rows.map((r) => r.orderId).filter((x): x is bigint => x != null),
      ),
    ];
    if (ids.length === 0) return new Map();
    const orders = await this.db.order.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        grandTotal: true,
        primaryTotal: true,
        feesTotal: true,
        // Drop-shipping carries no fee profile: its operation fees (delivery +
        // call-center on a delivered order, RTO on a returned one) live in these
        // snapshot columns, NOT in orders.fees_total (= SUM(order_fees)). Reading
        // fees_total alone showed 0.00 for every drop-shipping order.
        deliveryFee: true,
        callcenterFee: true,
        rtoFee: true,
        type: true,
        financeSettledAt: true,
        primaryCostTotal: true,
        liftCostTotal: true,
        freeGiftCost: true,
        companyLiftNet: true,
        reference: true,
        status: true,
        financeManaged: true,
        payment: true,
      },
    });
    return new Map(
      orders.map((o) => [
        o.id.toString(),
        {
          cod: o.grandTotal.toFixed(2),
          primary: o.primaryTotal.toFixed(2),
          fees: (o.feesTotal ?? ZERO)
            .add(o.deliveryFee)
            .add(o.callcenterFee)
            .add(o.rtoFee)
            .add(costOf(o))
            .toFixed(2),
          reference: o.reference ?? null,
          status: o.status as string,
          refunded: o.payment === 'refunded',
          codCounts:
            o.status === 'delivered' && o.financeManaged && o.payment === 'paid',
        },
      ]),
    );
  }

  /**
   * One `wallet_txn` row → the wire shape. The Prisma enum literals and the
   * GraphQL enums carry identical string values (031 / wallet.models.ts); the
   * cast is the assertion that they still agree.
   */
  private toRow(
    r: Prisma.WalletTxnGetPayload<Record<string, never>>,
    userLabel: string | null = null,
    money: ReadonlyMap<
      string,
      {
        cod: string;
        primary: string;
        fees: string;
        reference: string | null;
        status: string;
        codCounts: boolean;
        refunded: boolean;
      }
    > = new Map(),
    pays: ReadonlyMap<string, RowPayment> = new Map(),
  ) {
    // 099: a commission row points at ANOTHER user's order. The affiliate must not
    // learn its COD / fees / status, so the order money map is never read for it.
    const m =
      r.orderId != null && r.kind !== 'commission'
        ? money.get(r.orderId.toString())
        : undefined;
    const pay = pays.get(r.id.toString());
    // The sign IS the document type — see WalletDocTypeGql. A settlement that
    // netted to zero cannot exist (`ck_wtxn_gross`), so there is no third case.
    const docType = r.grossBase.isNegative()
      ? WalletDocTypeGql.invoice
      : WalletDocTypeGql.payout;

    return {
      id: r.id.toString(),
      kind: r.kind as unknown as WalletTxnKindGql,
      docType,
      label: WalletService.labelFor(
        r.kind,
        docType,
        r.orderId?.toString() ?? null,
        pay?.direction ?? null,
        m?.status ?? null,
        r.sourceUserId?.toString() ?? null,
      ),
      status: r.status as unknown as WalletTxnStatusGql,
      userId: r.userId.toString(),
      userLabel,
      orderId: r.orderId?.toString() ?? null,
      epoch: r.epoch ?? null,
      grossBase: r.grossBase.toFixed(2),
      grossSrc: r.grossSrc?.toFixed(2) ?? null,
      currencyCode: r.currencyCode ?? null,
      // The REFUND row reads "Refunded" (COD slashed). The payout it cancelled
      // keeps reading as the delivered payout it was — now Rejected.
      orderStatus:
        r.kind === 'refund'
          ? 'refunded'
          : m?.refunded && r.kind === 'order'
            ? 'delivered'
            : (m?.status ?? null),
      codAmount: m?.cod ?? null,
      primaryTotal: m?.primary ?? null,
      feesTotal:
        r.kind === 'store_fee' || r.kind === 'agency_fee'
          ? r.grossBase.negated().toFixed(2)
          : (m?.fees ?? null),
      // Export-only: the integration's own order number (NULL for in-house
      // orders). Not a GraphQL field — the sheet reads it straight off the row.
      orderReference: m?.reference ?? null,
      // Export-only: whether this order's COD is part of the Total Orders card.
      codCounts: m?.codCounts ?? false,
      proofUrl: pay?.proofPath ?? r.proofPath ?? null,
      details: detailsOf(r.details),
      // A row a payment produced carries what the PERSON typed on the request,
      // never the system string ("Withdrawal (admin)") the ledger stamps itself.
      note: pay ? (pay.note ?? null) : (r.note ?? null),
      createdAt: r.createdAt,
      decidedAt: r.decidedAt ?? null,
    };
  }

  /**
   * Re-class the Date fields on a grid page AFTER the cache has handed it back.
   * A cache MISS stores `toRow`'s output as JSON, so a HIT returns `createdAt` /
   * `decidedAt` as ISO strings — and the `DateTime` scalar only serialises
   * `instanceof Date` (it throws for `createdAt`, which is non-nullable). Runs
   * on both hit and miss so the wire shape is identical either way; on a miss
   * `new Date(aDate)` is a cheap no-op copy.
   */
  private static hydratePage<
    T extends { rows: { createdAt: unknown; decidedAt: unknown }[] },
  >(page: T): T {
    for (const r of page.rows) {
      r.createdAt = new Date(r.createdAt as string | Date);
      r.decidedAt =
        r.decidedAt == null ? null : new Date(r.decidedAt as string | Date);
    }
    return page;
  }

  /**
   * The grid's one-line description of a transaction.
   *
   * Built HERE, not in the browser, so the table, the drawer and the exported
   * spreadsheet cannot word the same row three different ways.
   */
  private static labelFor(
    kind: string,
    docType: WalletDocTypeGql,
    orderId: string | null,
    paymentDirection: string | null = null,
    orderStatus: string | null = null,
    sourceUserId: string | null = null,
  ): string {
    if (kind === 'store_fee') return 'Store fee';
    if (isManualKind(kind)) return manualLabel(kind);
    if (kind === 'agency_fee') {
      return `Fees of order #${orderId ?? '—'} (merchant #${sourceUserId ?? '—'})`;
    }
    if (kind === 'commission') {
      return `Affiliate commission — order #${orderId ?? '—'} (merchant #${sourceUserId ?? '—'})`;
    }
    if (paymentDirection === 'withdrawal') return 'Withdrawn Request';
    if (paymentDirection === 'invoice') return 'Invoice Payment';
    // 094: the mirror of a refunded order's payout.
    if (kind === 'refund') return `Refunded order #${orderId ?? '—'}`;
    if (kind !== 'order') {
      return kind.charAt(0).toUpperCase() + kind.slice(1);
    }
    // A returned order is a LOSS (fees only), not an earning — say so in the
    // label so nobody reads the row as a normal invoice/payout. The sign guard
    // matters since 094: a REFUNDED order is `returned` too, but its original
    // row is still the +payout it always was (the refund is its own row).
    if (orderStatus === 'returned' && docType === WalletDocTypeGql.invoice) {
      return `Returned order #${orderId ?? '—'} (fees)`;
    }
    const verb = docType === WalletDocTypeGql.invoice ? 'Invoice' : 'Payout';
    return `${verb} of order #${orderId ?? '—'}`;
  }

  /** The WHERE behind each category — mirrors `labelFor` exactly. */
  private static categoryWhere(
    c: WalletCategoryGql,
  ): Prisma.WalletTxnWhereInput {
    const noPayment = { invoicePayment: { is: null } };
    switch (c) {
      case WalletCategoryGql.delivered:
        // A refunded order is `returned` now, but its original payout (positive)
        // is still a delivered-order row — see `labelFor`.
        return {
          kind: 'order',
          OR: [
            { order: { is: { status: 'delivered' } } },
            { grossBase: { gt: 0 }, order: { is: { status: 'returned' } } },
          ],
        };
      case WalletCategoryGql.returned:
        return {
          kind: 'order',
          grossBase: { lt: 0 },
          order: { is: { status: 'returned' } },
        };
      case WalletCategoryGql.refunded:
        return { kind: 'refund' };
      case WalletCategoryGql.other_order:
        return {
          kind: 'order',
          order: { is: { status: { notIn: ['delivered', 'returned'] } } },
        };
      case WalletCategoryGql.withdrawal:
        return { invoicePayment: { is: { direction: 'withdrawal' } } };
      case WalletCategoryGql.invoice_payment:
        return { invoicePayment: { is: { direction: 'invoice' } } };
      case WalletCategoryGql.adjustment:
        return { kind: 'adjustment', ...noPayment };
      case WalletCategoryGql.payout:
        return { kind: 'payout', ...noPayment };
      case WalletCategoryGql.compensate:
      case WalletCategoryGql.deduct:
        return { kind: c };
    }
  }

  /** A typed Label word → its category, so search "returned" just works. */
  private static categoryFromText(t: string): WalletCategoryGql | null {
    const s = t.toLowerCase();
    if (s.startsWith('withdraw')) return WalletCategoryGql.withdrawal;
    if (s.startsWith('refund')) return WalletCategoryGql.refunded;
    if (s.startsWith('return')) return WalletCategoryGql.returned;
    if (s.startsWith('deliver')) return WalletCategoryGql.delivered;
    if (s.startsWith('invoice pay')) return WalletCategoryGql.invoice_payment;
    if (s.startsWith('adjust')) return WalletCategoryGql.adjustment;
    if (s.startsWith('compens')) return WalletCategoryGql.compensate;
    if (s.startsWith('deduct')) return WalletCategoryGql.deduct;
    return null;
  }

  /**
   * The scope gate. A caller may target another user's wallet ONLY with
   * `wallet.viewAll`; everyone else is their own id, whatever they passed.
   */
  private resolveTarget(
    viewer: WalletViewer,
    forUserId?: string | null,
  ): bigint {
    if (!forUserId) return viewer.id;
    let want: bigint;
    try {
      want = BigInt(forUserId);
    } catch {
      throw AppException.validation('Bad user id.');
    }
    if (viewer.canViewAll) return want;
    if (want === viewer.id) return want;
    // 127 — an agency may open one of ITS merchants' wallets; anyone else is "mine".
    if (viewer.agencyIds) {
      if (viewer.agencyIds.some((i) => i === want)) return want;
      throw AppException.notFound('That wallet no longer exists.');
    }
    return viewer.id;
  }

  private buildWhere(
    userId: bigint | null,
    args: WalletTxnListArgs,
  ): Prisma.WalletTxnWhereInput {
    // `null` = the admin feed, every user's rows. A concrete id = one wallet
    // (self-service, or staff viewing one merchant via `?userId=`).
    const w: Prisma.WalletTxnWhereInput = userId === null ? {} : { userId };

    if (args.status) w.status = args.status;
    if (args.kind) w.kind = args.kind;
    if (args.currencyCode) w.currencyCode = args.currencyCode.toUpperCase();

    // Numeric term → order id (every grid identifies an order by its ID).
    // Text term → a Label word ("returned", "withdraw"…) selects that
    // category; anything else is matched against the row's note. Scoped by
    // `idx_wtxn_list` first, so the LIKE only runs over one wallet's rows.
    const and: Prisma.WalletTxnWhereInput[] = [];
    let category = args.category;
    const ref = args.orderRef?.trim();
    if (ref) {
      w.orderId = /^\d{1,15}$/.test(ref) ? BigInt(ref) : BigInt(0);
    }
    const term = args.search?.trim();
    if (term) {
      // One id or a pasted list ("34658 34657, #34656") → those orders.
      const ids = term.split(/[\s,;]+/).map((x) => x.replace(/^#/, ''));
      if (ids.every((x) => /^\d{1,15}$/.test(x))) {
        and.push({ orderId: { in: ids.map((x) => BigInt(x)) } });
      } else {
        const hit = WalletService.categoryFromText(term);
        if (hit && (!category || category === hit)) category = hit;
        else if (hit) and.push({ id: BigInt(0) }); // contradicts the filter
        else and.push({ note: { contains: term } });
      }
    }
    if (category) and.push(WalletService.categoryWhere(category));

    // Pasted order ids. Tokens that are not plain numbers are dropped; if
    // nothing usable is left the filter still applies and matches nothing.
    if (args.orderIds?.length) {
      const ids = args.orderIds
        .map((x) => x.trim())
        .filter((x) => /^\d{1,15}$/.test(x))
        .map((x) => BigInt(x));
      w.orderId = { in: ids.length ? ids : [BigInt(0)] };
    }
    if (args.countryIds?.length) {
      and.push({ order: { is: { countryId: { in: args.countryIds } } } });
    }
    // Ticked rows (export of a selection). Same filters still apply on top.
    if (args.ids?.length) {
      const ids = args.ids.filter((x) => /^\d{1,20}$/.test(x)).map((x) => BigInt(x));
      and.push({ id: { in: ids.length ? ids : [BigInt(0)] } });
    }
    if (and.length) w.AND = and;

    // One predicate on `gross_base` carries both the amount range and the
    // document type, because payout/invoice IS the sign of that column. Prisma
    // ANDs the keys together, so `{ gte: 10, gt: 0 }` is just the tighter of
    // the two — no branching needed to combine them.
    const amount: Prisma.DecimalFilter = {};
    if (args.minAmount) amount.gte = new D(args.minAmount);
    if (args.maxAmount) amount.lte = new D(args.maxAmount);
    if (args.docType === WalletDocTypeGql.payout) amount.gt = new D(0);
    if (args.docType === WalletDocTypeGql.invoice) amount.lt = new D(0);
    if (Object.keys(amount).length > 0) w.grossBase = amount;

    const win = resolveDateWindow(
      args.datePreset ?? DatePreset.all,
      args.dateFrom ?? undefined,
      args.dateTo ?? undefined,
    );
    if (win.gte || win.lt) {
      w.createdAt = {
        ...(win.gte ? { gte: win.gte } : {}),
        ...(win.lt ? { lt: win.lt } : {}),
      };
    }

    return w;
  }
}
