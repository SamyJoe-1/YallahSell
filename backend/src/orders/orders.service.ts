/**
 * Order reads: the queue, one order, and the reason picklist.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE QUEUE QUERY IS THE ONE THAT MUST NEVER DEGRADE
 * ─────────────────────────────────────────────────────────────────────────────
 * At 10k–100k orders/day this table passes ten million rows inside a year, and
 * the call centre reads it constantly. Three rules hold it flat:
 *
 *   1. KEYSET PAGINATION, NEVER `OFFSET`. `OFFSET 200000` makes MySQL walk and
 *      discard 200k rows; the seek predicate `(createdAt, id) < (?, ?)` starts
 *      the scan at the right leaf. Same `Cursor` helper the catalog uses.
 *
 *   2. NO JOINS ON THE LIST PATH. Country, merchant and agent are ids. Country
 *      resolves from the permanently-cached country table; merchant and agent
 *      are soft references to `users` resolved by the batched DataLoader in the
 *      resolver layer — the same pattern as every other user reference in the
 *      catalog client. A three-way join per page is what this avoids.
 *
 *   3. THE FILTER SHAPE MATCHES `idx_orders_queue`
 *      (deleted_at, status, created_at, id). `deletedAt: null` leads, so
 *      archived orders never enter the range rather than being filtered after
 *      it.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SCOPE
 * ─────────────────────────────────────────────────────────────────────────────
 * An order belongs to a merchant. `orders.viewAll` is the staff grant; without
 * it a caller sees only rows where `merchantId` is his own. The decision lives
 * in `scopeFor` alone — one place — for the reason spelled out on
 * IntegrationsResolver: a permission key that means "mine" for one role and
 * "everyone's" for another is how a support agent ends up reading somebody's
 * customer list.
 */

import { entityFeedKey } from '../activity/activity.types';
import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { merchantRef } from '../common/merchant-ref';
import { intId, searchWhere } from '../common/search-query';
import { absoluteMediaUrl } from '../common/public-urls';
import { traderItemsWhere, traderNames } from '../trader-wallet/trader-orders';
import { TRADER_WALLET_NS } from '../trader-wallet/trader-wallet.cache';
import { numericIds, paginate, resolveDateWindow } from '../admin/admin.util';
import { displayOrderId, splitDecoratedId } from './order-prefix';
import { DatePreset, SortDir } from '../admin/admin.args';
import {
  ORDER_AGENTS_KEY,
  ORDER_AGENTS_TTL,
  ORDER_COUNTS_NS,
  ORDER_COUNTS_TTL,
  ORDER_COUNTRIES_TTL,
  orderCountriesKey,
  ORDER_FILTER_OPT_TTL,
  ORDER_LIST_NS,
  ORDER_LIST_TTL,
  ORDER_TTL,
  ORDER_ACTIVITY_TTL,
  ORDER_DOC_DEP_NS,
  orderCacheKey,
  orderFinKey,
  ORDER_FIN_TTL,
  ORDER_FIN_NS,
  orderCountsStableKey,
  orderListStableKey,
  orderMoneyFallbackKey,
  getOrLoadStamped,
  nsStamp,
  ORDER_MONEY_NS,
  ORDER_MONEY_TTL,
  orderMoneyKey,
  orderFilterOptKey,
  REASONS_KEY,
  REASONS_TTL,
} from './orders.cache';
import {
  ORDER_STATUSES,
  itemsEditable,
  nextStatuses,
  nextDispatchStages,
  canGoBackToPending,
  DISPATCH_STAGE_LABEL_KEY,
  type DispatchStage,
  type OrderExcludeKey,
  type OrderStatus,
  type OrderType,
  mergeOrderTypes,
} from './order-status';
import {
  machineType,
  phasesOf,
  profileLegs,
  type DropPhases,
} from './drop-phases';
import { applyFinalPrice, rollUp, settle, type LineInput } from './order-money';
import { foldMoneySummary, foldRollup } from './order-money-summary';
import {
  OrderMoneyRollupService,
  isLocalMidnight,
  localDay,
  type RollupScope,
} from './order-money-rollup.service';
import { projectDeliveredFeeLines, sumFeeLines } from './fee-projection';
import {
  LIFT_FEE_KEYS,
  liftRatesOf,
  pickDropProfileId,
  projectLiftFeeLines,
  sumLiftFeeLines,
  type LiftFeeRates,
} from './lift-fees';
import { SellPriceService } from '../pricing/sell-price.service';

/**
 * Whitelisted sort keys → Prisma orderBy. A raw column name never reaches
 * `orderBy`; an unknown key falls back to `createdAt`. `id` is the tiebreaker on
 * every key so a page boundary is stable when two rows share the sort value.
 */
const SORT_MAP: Record<
  string,
  (dir: 'asc' | 'desc') => Prisma.OrderOrderByWithRelationInput[]
> = {
  id: (d) => [{ id: d }],
  createdAt: (d) => [{ createdAt: d }, { id: d }],
  // Same query shape as `grandTotal` / `calls` below: an unindexed column on the
  // set `idx_orders_queue` has already narrowed by (deleted_at, status). No
  // dedicated `(deleted_at, status, updated_at, id)` index — `updated_at` is
  // rewritten on every order UPDATE, so indexing it taxes the hottest write on
  // the table, and the queue's defence at scale is the status narrowing + the
  // 30s list cache, not a per-sort-column index.
  updatedAt: (d) => [{ updatedAt: d }, { id: d }],
  grandTotal: (d) => [{ grandTotal: d }, { id: d }],
  status: (d) => [{ status: d }, { id: d }],
  calls: (d) => [{ callAttempts: d }, { id: d }],
};

/**
 * Role keys whose holders may be assigned as an order's operator. These are the
 * order-handling roles seeded in `backend/prisma/roles.mjs`:
 *   - `agent`      — "Own orders only", the role that exists to carry orders.
 *   - `supervisor` — "Full control of Orders"; may also hold work directly.
 *
 * "Who may own an order" is a business rule, so it lives here as a literal and
 * is kept in step by hand with the "Operations" department in the frontend's
 * `USER_GROUPS`. An order handed to a finance clerk, a marketer or a merchant
 * is a misfiled order, so those roles are deliberately absent.
 */
const OPERATOR_ROLE_KEYS = ['agent', 'supervisor'] as const;

/**
 * `detail()` caches the RAW Prisma row as JSON (`main.ts` patches
 * `BigInt.prototype.toJSON` so the id columns don't make `JSON.stringify`
 * throw). That means every BigInt, Decimal and Date on the document survives
 * a cache MISS as its real class but comes back from a cache HIT as a plain
 * string — `Prisma.Decimal.mul` doesn't exist on a string, the `DateTime`
 * scalar returns null for one, and `doc.merchantId !== viewer.id` is a BigInt
 * compared to a string, which is `true` even for the merchant's own order.
 * Rehydrate every such field unconditionally so miss and hit produce the
 * identical runtime shape — cheap, and it makes the cache transparent to
 * everything downstream instead of every caller having to know about it.
 */
/** 080: delivered, Payment ON, cash not confirmed yet — nothing has settled. */
function isUnpaid(o: {
  status: string;
  financeManaged: boolean;
  payment: string;
}): boolean {
  return (
    o.status === 'delivered' && o.financeManaged && o.payment === 'unpaid'
  );
}

function hydrateOrderDoc<
  T extends {
    id: unknown;
    merchantId: unknown;
    agentId: unknown;
    primaryTotal: unknown;
    deliveryFee: unknown;
    rtoFee: unknown;
    callcenterFee: unknown;
    feesTotal: unknown;
    createdAt: unknown;
    confirmedAt: unknown;
    stockAppliedAt: unknown;
    financeSettledAt: unknown;
    finalTotal: unknown;
    clientLat: unknown;
    clientLng: unknown;
    items: readonly Record<string, unknown>[];
    contacts: readonly Record<string, unknown>[];
    fees: readonly Record<string, unknown>[];
  },
>(doc: T): T {
  const big = (v: unknown): bigint | null =>
    v == null ? null : BigInt(v as string | number | bigint);
  const dec = (v: unknown): Prisma.Decimal | null =>
    v == null ? null : new Prisma.Decimal(v as string | number);
  const date = (v: unknown): Date | null =>
    v == null ? null : new Date(v as string | Date);

  return {
    ...doc,
    merchantId: big(doc.merchantId),
    agentId: big(doc.agentId),
    primaryTotal: dec(doc.primaryTotal),
    deliveryFee: dec(doc.deliveryFee),
    rtoFee: dec(doc.rtoFee),
    callcenterFee: dec(doc.callcenterFee),
    feesTotal: dec(doc.feesTotal),
    finalTotal: dec(doc.finalTotal),
    // Coordinates stay Decimal all the way to the wire, where they become
    // strings. Parsing them to a JS number here would throw away exactly the
    // precision DECIMAL(10,8) was chosen for.
    clientLat: dec(doc.clientLat),
    clientLng: dec(doc.clientLng),
    createdAt: date(doc.createdAt),
    confirmedAt: date(doc.confirmedAt),
    stockAppliedAt: date(doc.stockAppliedAt),
    financeSettledAt: date(doc.financeSettledAt),
    items: doc.items.map((i) => ({
      ...i,
      unitCost: dec(i.unitCost),
      unitPrice: dec(i.unitPrice),
      lineTotal: dec(i.lineTotal),
    })),
    contacts: doc.contacts.map((c) => ({
      ...c,
      createdAt: date(c.createdAt),
      // A cache HIT hands these back as the ISO strings they were stored as,
      // and the DateTime scalar only serialises `instanceof Date`. Hit and miss
      // must produce the same wire shape or the field silently nulls out.
      occurredAt: date(c.occurredAt ?? c.createdAt),
    })),
    fees: doc.fees.map((f) => ({ ...f, amount: dec(f.amount) })),
  };
}

/** Which timestamp the date window targets. Mirrors OrderDateFieldGql. */
export type OrderDateField =
  | 'created'
  | 'updated'
  | 'confirmed'
  | 'assigned'
  | 'delivered'
  | 'cancelled'
  | 'calls';

/** Date field → the Prisma column it filters. `calls` is not a column: see `dateClause`. */
const DATE_COLUMN: Record<
  Exclude<OrderDateField, 'calls'>,
  keyof Prisma.OrderWhereInput
> = {
  created: 'createdAt',
  updated: 'updatedAt',
  confirmed: 'confirmedAt',
  assigned: 'assignedAt',
  delivered: 'deliveredAt',
  cancelled: 'cancelledAt',
};

/**
 * The ✓ on the queue, as a WHERE: exactly the rows for which `list` derives a
 * non-null `finishedAt`. Keep the two in step (`orders.finished-filter.spec.ts`
 * compares them).
 */
const FINISHED_WHERE: Prisma.OrderWhereInput[] = [
  { type: 'call_center', status: 'confirmed', confirmedAt: { not: null } },
  {
    type: 'call_center',
    status: 'cancelled',
    OR: [{ cancelledAt: { not: null } }, { closedAt: { not: null } }],
  },
  {
    type: { not: 'call_center' },
    status: 'returned',
    returnedAt: { not: null },
  },
  {
    type: { not: 'call_center' },
    status: 'delivered',
    AND: [
      { OR: [{ financeManaged: false }, { payment: { not: 'unpaid' } }] },
      {
        OR: [
          { deliveredAt: { not: null } },
          { payment: 'paid', paidAt: { not: null } },
        ],
      },
    ],
  },
];
/** `true` = carries the ✓, `false` = does not (no column it reads can make the NOT null). */
const finishedClause = (yes: boolean): Prisma.OrderWhereInput =>
  yes ? { OR: FINISHED_WHERE } : { NOT: { OR: FINISHED_WHERE } };
/** Every status `FINISHED_WHERE` can match, so the status index still narrows. */
const FINISHED_STATUSES: OrderStatus[] = [
  'confirmed',
  'cancelled',
  'returned',
  'delivered',
];

/** `exclude` name → the filter fields it covers. */
const EXCLUDABLE = {
  search: ['search'],
  status: ['status', 'statuses', 'finished'],
  finished: ['finishedOnly'],
  type: ['type', 'types'],
  country: ['countryId'],
  city: ['cityId'],
  merchant: ['merchantId', 'merchantIds'],
  agent: ['agentId', 'unassigned'],
  cancelReason: ['cancelReasonId'],
  product: ['productIds'],
  sku: ['skuIds'],
  trader: ['traderId'],
  callCount: ['callCount'],
  payment: ['payment'],
} as const satisfies Record<OrderExcludeKey, ReadonlyArray<keyof OrderListFilter>>;

/** Nullable `orders` columns a filter above can compare against. */
const NULLABLE_FILTER_COLUMNS = [
  'reference',
  'agentId',
  'clientCityId',
  'cancelReasonId',
  'feeProfileId',
  'dropProfileId',
] as const;

export interface OrderListFilter {
  /** These filters EXCLUDE what they match, each on its own. Absent = normal. */
  exclude?: OrderExcludeKey[] | null;
  status?: OrderStatus | null;
  /**
   * Coarse multi-status view (Processing = processing + no_answer, Shipping =
   * wfd + dip). Wins over `status` when both are set. Empty/absent = no status
   * constraint.
   */
  statuses?: OrderStatus[] | null;
  /**
   * `true` = orders carrying the ✓ (`FINISHED_WHERE`), `false` = orders without
   * it, absent = no constraint. Not a status: picked beside real
   * statuses it ADDS to them, like one more option of the same multi-select.
   */
  finished?: boolean | null;
  /** Same ✓ and true / false, but ANDed with the statuses (a status card + Finished / Not Finished). */
  finishedOnly?: boolean | null;
  type?: OrderType | null;
  types?: OrderType[] | null;
  countryId?: number | null;
  cityId?: string | null;
  merchantId?: string | null;
  /** Orders of ANY of these merchants; unioned with `merchantId`. Bounded upstream. */
  merchantIds?: string[] | null;
  agentId?: string | null;
  /** "Unassigned" view — `agent_id IS NULL`. Wins over `agentId`. */
  unassigned?: boolean | null;
  cancelReasonId?: number | null;
  /** Cancellation reason TEXT, substring match (public API `reason`). */
  cancelReasonLike?: string | null;
  /** Order `extra_json` key + the value looked for in it (public API `extraSearch`). */
  extraKey?: string | null;
  extraValue?: string | null;
  /** Orders whose lines include ANY of these products. Bounded upstream. */
  productIds?: number[] | null;
  /** Orders whose lines include ANY of these SKUs. Bounded upstream. */
  skuIds?: string[] | null;
  /** Orders holding a line of this trader. Permission-checked upstream. */
  traderId?: number | null;
  /** `"0"`..`"8"` exact call_attempts, `"9plus"` = ≥ 9. */
  callCount?: string | null;
  /**
   * 080/094: `unpaid` / `paid` / `refunded`. `unpaid` is the delivered
   * Payment-ON queue awaiting "Set as paid"; `paid` and `refunded` are the
   * column itself (only a delivered order can be paid, only a paid one refunded).
   */
  payment?: 'paid' | 'unpaid' | 'refunded' | string | null;
  /** Free-text: order id / client name / (digits ⇒ national-phone prefix). */
  search?: string | null;
  /**
   * Checked-rows selection (from the queue table → Export). Narrows to exactly
   * these order ids; every other filter + the viewer scope still apply on top.
   * Empty/absent ⇒ export the whole filtered queue.
   */
  ids?: string[] | null;

  // ── Shared admin-list controls (see AdminListArgs) ──
  page?: number | null;
  perPage?: number | null;
  sort?: string | null;
  dir?: SortDir | 'asc' | 'desc' | null;
  /** Only WFD orders whose LATEST WFD → DIP attempt failed (Failed Shipping). */
  failedShipping?: boolean | null;
  /** Leave out `hidden` orders (151). Sent by the Merchants Orders pages only. */
  skipHidden?: boolean | null;
  /** Which timestamp `datePreset` / `dateFrom` / `dateTo` filter on. */
  dateField?: OrderDateField | null;
  datePreset?: DatePreset | null;
  dateFrom?: string | null;
  dateTo?: string | null;
}

/**
 * In-house ("YallahSell Merchants") partition of the staff queue. Set by the
 * resolver ONLY for list-shaped reads of a `viewAll` caller who is not himself
 * one of those accounts — see `OrdersResolver.queueViewer`.
 *   exclude  the normal queue: orders of these merchants are left out.
 *   only     Cold Orders: nothing but these merchants' orders.
 */
export interface ColdScope {
  mode: 'only' | 'exclude';
  ids: bigint[];
}

export interface ShipFailure {
  m: string;
  at: string;
  s: string;
}

export interface Viewer {
  id: bigint;
  canViewAll: boolean;
  /**
   * Agency scope (127): when set the viewer sees exactly orders whose merchant
   * is in `ids` (its merchants + itself). `token` is the cache-key fragment
   * (`cacheToken(scope)`) — it MUST be in every key that keys staff as 'all'.
   */
  agency?: { ids: bigint[]; token: string } | null;
  /** Absent/null = no in-house partition (by-id reads, non-staff viewers). */
  cold?: ColdScope | null;
}

@Injectable()
export class OrdersService {
  private readonly log = new Logger(OrdersService.name);
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly sellPrices: SellPriceService,
    private readonly rollup: OrderMoneyRollupService,
  ) {}

  /**
   * The visibility predicate. One place, keyed off `viewAll` alone.
   */
  private scopeFor(viewer: Viewer): Prisma.OrderWhereInput {
    if (viewer.canViewAll) return {};
    if (viewer.agency) return { merchantId: { in: viewer.agency.ids } };
    // Without `orders.viewAll` a caller sees only orders CONNECTED TO THEM:
    // their own as a merchant, and those handed to them as the operator
    // (`agent_id`). A merchant has no `agent_id` rows and an agent has no
    // `merchant_id` rows, so this predicate resolves to the right
    // single-column index scan for each — without this service having to know
    // which kind of user is asking. This is also what makes the "My Orders"
    // view and the per-status views collapse to "…of mine" for an agent: the
    // scope already restricts the set, the view filter just narrows status.
    return { OR: [{ merchantId: viewer.id }, { agentId: viewer.id }] };
  }

  /** Throws NotFound unless the order exists and is inside the viewer's scope. */
  async assertVisible(viewer: Viewer, id: bigint): Promise<void> {
    const hit = await this.db.order.findFirst({
      where: { id, deletedAt: null, ...this.scopeFor(viewer) },
      select: { id: true },
    });
    if (!hit) throw AppException.notFound('Order not found');
  }

  /**
   * The in-house partition, as one predicate on `merchant_id`. Kept apart from
   * `scopeFor` (and returned as an element for an `AND` list) because the
   * Marketer filter also writes `merchantId` — a spread would let a picked
   * merchant silently override the partition and leak across it.
   */
  /** `merchantId` ∪ `merchantIds`, numeric-only, deduped and sorted (stable cache key). */
  private static merchantSet(f: OrderListFilter): bigint[] {
    const raw = [...(f.merchantIds ?? []), ...(f.merchantId ? [f.merchantId] : [])];
    return [...new Set(raw.filter((s) => /^\d+$/.test(s)))]
      .map((s) => BigInt(s))
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }

  private static coldClause(viewer: Viewer): Prisma.OrderWhereInput | null {
    const c = viewer.cold;
    if (!c) return null;
    // A non-`viewAll` agent is only ever handed `only` (Cold Orders); the
    // `scopeFor` "mine" predicate still ANDs with it. Never `exclude`.
    if (!viewer.canViewAll && c.mode !== 'only') return null;
    if (c.mode === 'only') return { merchantId: { in: c.ids } };
    return c.ids.length ? { merchantId: { notIn: c.ids } } : null;
  }

  /**
   * `whereFor` with the `f.exclude` filters negated. The rest of the filter (and
   * the viewer's scope) is built as usual; each excluded one is built ALONE by
   * the same code, under a scope-less viewer, and added as its own `NOT` — so a
   * caller can only ever narrow what he may already see.
   */
  private async excludingWhere(
    viewer: Viewer,
    f: OrderListFilter,
    exclude: OrderExcludeKey[],
  ): Promise<Prisma.OrderWhereInput> {
    const kept: OrderListFilter = { ...f, exclude: null };
    const nots: Prisma.OrderWhereInput[] = [];
    for (const key of new Set(exclude)) {
      const only: OrderListFilter = {};
      for (const field of EXCLUDABLE[key]) {
        Object.assign(only, { [field]: f[field] });
        kept[field] = null;
      }
      const match = await this.whereFor({ id: 0n, canViewAll: true }, only);
      delete match.deletedAt;
      if (Object.keys(match).length) nots.push({ NOT: OrdersService.nullSafe(match) });
    }
    const base = await this.whereFor(viewer, kept);
    return nots.length ? { AND: [base, ...nots] } : base;
  }

  /**
   * Makes a clause safe to negate: in SQL `NOT (agent_id = 7)` is NULL, not
   * true, for a row with no agent, which would silently drop it.
   */
  private static nullSafe(w: Prisma.OrderWhereInput): Prisma.OrderWhereInput {
    const out: Prisma.OrderWhereInput = { ...w };
    if (Array.isArray(w.AND)) out.AND = w.AND.map((c) => OrdersService.nullSafe(c));
    if (w.OR) out.OR = w.OR.map((c) => OrdersService.nullSafe(c));
    const guards = NULLABLE_FILTER_COLUMNS.filter((c) => w[c] != null).map(
      (c): Prisma.OrderWhereInput => ({ [c]: { not: null } }),
    );
    return guards.length ? { AND: [out, ...guards] } : out;
  }

  private async whereFor(
    viewer: Viewer,
    f: OrderListFilter,
  ): Promise<Prisma.OrderWhereInput> {
    if (f.exclude?.length) return this.excludingWhere(viewer, f, f.exclude);
    const picked = numericIds(f.ids ?? undefined);
    const merchants = OrdersService.merchantSet(f);
    const typeSet = mergeOrderTypes(f.type, f.types);
    const cold = OrdersService.coldClause(viewer);
    const items = OrdersService.itemsClause(f.productIds, f.skuIds);
    const traderLines = f.traderId
      ? await traderItemsWhere(this.db, f.traderId)
      : null;
    // The search clause is an `OR` — the SAME key `scopeFor` uses for a
    // non-staff caller. Spread side by side the search replaced the scope, so a
    // merchant's search matched other merchants' orders. It rides the AND list.
    let search = OrdersService.searchClause(f.search);
    // An AWB (single or pasted list) is one more way to name an order. It lives
    // on `qs_shipments`, which the Prisma `where` cannot reach, so the term is
    // resolved to order ids first and OR-ed beside the existing arms — it only
    // ever ADDS matches, and still rides inside the scope/cold AND below.
    const awbOrders = await this.awbOrderIds(f.search);
    // 119/120 — "C8000003" / "8000003-SA" style tokens, resolved against the profiles' ID prefixes/suffixes.
    const extraArms: Prisma.OrderWhereInput[] = [
      ...(awbOrders.length ? [{ id: { in: awbOrders } }] : []),
      ...(await this.decoratedIdClauses(f.search)),
    ];
    if (extraArms.length) {
      search = Object.keys(search).length
        ? { OR: [search, ...extraArms] }
        : extraArms.length === 1
          ? extraArms[0]
          : { OR: extraArms };
    }
    const and: Prisma.OrderWhereInput[] = [
      ...(cold ? [cold] : []),
      ...((items.AND as Prisma.OrderWhereInput[] | undefined) ?? []),
      // A trader with no products matches nothing (id 0 never exists).
      ...(f.traderId
        ? [traderLines ? { items: { some: traderLines } } : { id: 0n }]
        : []),
      ...(Object.keys(search).length ? [search] : []),
      ...(f.cancelReasonLike
        ? [{ cancelReason: { is: { content: { contains: f.cancelReasonLike } } } }]
        : []),
      ...OrdersService.extraClause(f.extraKey, f.extraValue),
      // 080 payment state. In the AND list (not spread) so it NARROWS whatever
      // status view is open instead of overwriting its `status` clause.
      // `unpaid` is NOT the bare column value (that is every open order's
      // default): it means "delivered, Payment ON, still awaiting Set as paid".
      ...(f.payment === 'unpaid'
        ? [
            {
              status: 'delivered' as const,
              financeManaged: true,
              payment: 'unpaid' as const,
            },
          ]
        : f.payment === 'paid' || f.payment === 'refunded'
          ? [{ payment: f.payment as 'paid' | 'refunded' }]
          : []),
    ];
    if (f.failedShipping) {
      and.push({ status: 'wfd', id: { in: await this.failedShippingIds() } });
    }
    const wanted = f.statuses?.length ? f.statuses : f.status ? [f.status] : [];
    if (f.finished != null) {
      and.push({
        OR: [
          ...(wanted.length ? [{ status: { in: wanted } }] : []),
          finishedClause(f.finished),
        ],
      });
    }
    if (f.finishedOnly != null) and.push(finishedClause(f.finishedOnly));
    // Agency scope rides the AND list: the Marketer filter below also writes
    // `merchantId`, and a spread would let a picked merchant override the
    // scope — the two must INTERSECT, never replace.
    if (viewer.agency) and.unshift({ merchantId: { in: viewer.agency.ids } });
    return {
      deletedAt: null,
      ...(f.skipHidden ? { hidden: false } : {}),
      ...(viewer.agency ? {} : this.scopeFor(viewer)),
      ...(and.length ? { AND: and } : {}),
      ...(picked ? { id: { in: picked.map((n) => BigInt(n)) } } : {}),
      // `statuses` is the coarse view (Processing = processing + no_answer,
      // Shipping = wfd + dip) and wins over the single `status` when both
      // arrive. `status IN (…)` still rides idx_orders_queue: one range per
      // value, merged — not a scan.
      // `finished` only widens the range here; the AND above decides. An
      // unfinished order can be in ANY status, so `false` sets no range.
      ...(f.finished != null
        ? f.finished
          ? { status: { in: [...new Set([...wanted, ...FINISHED_STATUSES])] } }
          : {}
        : f.statuses && f.statuses.length
          ? { status: { in: f.statuses } }
          : f.status
            ? { status: f.status }
            : {}),
      ...(typeSet
        ? { type: typeSet.length === 1 ? typeSet[0] : { in: typeSet } }
        : {}),
      ...(f.countryId ? { countryId: f.countryId } : {}),
      ...(f.cityId ? { clientCityId: BigInt(f.cityId) } : {}),
      ...(merchants.length === 1
        ? { merchantId: merchants[0] }
        : merchants.length
          ? { merchantId: { in: merchants } }
          : {}),
      // `unassigned` wins over a concrete `agentId`: the "Unassigned" view is
      // exactly `agent_id IS NULL`, and it rides the leading column of
      // idx_orders_agent.
      ...(f.unassigned
        ? { agentId: null }
        : f.agentId
          ? { agentId: BigInt(f.agentId) }
          : {}),
      ...(f.cancelReasonId ? { cancelReasonId: f.cancelReasonId } : {}),
      ...OrdersService.callCountClause(f.callCount),
      // A checked-rows export means "exactly these orders". Applying the date
      // window on top would silently drop any picked order outside it, which is
      // why the client also hides the date control once rows are ticked.
      ...(picked
        ? {}
        : OrdersService.dateClause(
            f.datePreset,
            f.dateFrom,
            f.dateTo,
            f.dateField,
          )),
    };
  }

  /**
   * The call-count bucket. `"0".."8"` is an exact match on `call_attempts`;
   * `"9plus"` is the open-ended tail (the ninth no-answer auto-cancels, so 9 is
   * effectively the ceiling anyway). `call_attempts` is unindexed — this filter
   * is expected to ride alongside a status/type/country predicate that is not.
   */
  /**
   * `extra_json[key]` contains / equals `value`. The key is whitelisted to a plain
   * charset and double-quoted into the JSON path, so it can never break out of it.
   * Always rides beside the viewer scope (merchant_id index), never alone.
   */
  private static extraClause(key?: string | null, value?: string | null): Prisma.OrderWhereInput[] {
    if (!key || value == null || value === '' || !/^[A-Za-z0-9_ .\-]{1,64}$/.test(key)) return [];
    const path = `$."${key}"`;
    const arms: Prisma.OrderWhereInput[] = [{ extraJson: { path, string_contains: value } }];
    if (value.trim() !== '' && Number.isFinite(Number(value))) {
      arms.push({ extraJson: { path, equals: Number(value) } });
    }
    return [{ OR: arms }];
  }

  private static callCountClause(v?: string | null): Prisma.OrderWhereInput {
    if (!v) return {};
    if (v === '9plus') return { callAttempts: { gte: 9 } };
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 8 ? { callAttempts: n } : {};
  }

  /**
   * Who a trader's lines are moves with due amounts (`trader-wallet`) and with
   * product-trader links (`admincount`), so a trader-filtered read watches both.
   */
  private static traderDeps(f: OrderListFilter): string[] {
    return f.traderId ? [TRADER_WALLET_NS, 'admincount'] : [];
  }

  /**
   * "Orders that contain product/SKU X". Each side is an EXISTS over
   * `order_items` (`items: { some }`), ANDed when both are given: the order has
   * a line for that product AND a line for that SKU. Multiple ids within one
   * side are OR (`in`). Rides `idx_items_product` / `idx_items_sku`; the id
   * lists are capped at 50 upstream so neither `IN (...)` can grow unbounded.
   */
  private static itemsClause(
    productIds?: number[] | null,
    skuIds?: string[] | null,
  ): Prisma.OrderWhereInput {
    const and: Prisma.OrderWhereInput[] = [];
    if (productIds?.length) {
      and.push({ items: { some: { productId: { in: productIds } } } });
    }
    if (skuIds?.length) {
      and.push({
        items: { some: { skuId: { in: skuIds.map((s) => BigInt(s)) } } },
      });
    }
    return and.length ? { AND: and } : {};
  }

  /**
   * The free-text box.
   *
   * ── One term ──────────────────────────────────────────────────────────────
   * A lone run of digits ("90053") is ambiguous — it matches the order `id`
   * (PK point-read, dropped past 15 digits), the `client_phone` PREFIX (the
   * only shape idx_orders_phone serves), OR-ed together. A token that starts `+`/`00` or carries phone punctuation
   * is unambiguously a phone: reduced to the national part (agents paste
   * "+966 50 123 4567" and the column holds "501234567") and matched as a
   * PREFIX. Any other single term matches the client name by
   * `contains` — and, when it looks like a code (`has a '-' and a digit`), a
   * line whose SKU code contains it too. That last arm is a `contains`, not an
   * `IN`: the EXISTS is anchored to the order's own handful of items, so the
   * LIKE never sees more than those rows — partial SKU search stays cheap.
   *
   * ── Many terms (paste a list) ────────────────────────────────────────────
   * Two or more whitespace/comma-separated tokens is a bulk lookup — paste a
   * column of order ids, references, or SKU codes and get every matching order.
   * Each token is classified on its own shape and the buckets are OR-ed:
   *   all-digits          → orders.id IN (…)            (PK)
   *   has a '-' and digit  → a line whose SKU code is in the list
   *                         (product_skus.code, leading col of uq_sku_code_scope)
   * Unmatched tokens simply contribute nothing. No cap: every arm is an
   * indexed `IN`, so a long list is one index range per bucket, not a scan.
   */
  /**
   * The OR for a lone run of digits — AMBIGUOUS between an order id and the
   * start of a phone. `id` is a PK point-read (up to 15 digits; past that it is
   * a phone, never an id) and the phone arm is the prefix idx_orders_phone
   * serves. ONE definition, called from both the raw single-term
   * path and the collapsed-paste path ("90053 90053" de-dupes to one digit
   * token and must still resolve by id) so the two cannot drift.
   */
  private static digitTermClause(digits: string): Prisma.OrderWhereInput {
    const or: Prisma.OrderWhereInput[] = [];
    if (digits.length <= 15) or.push({ id: BigInt(digits) });
    const nat = OrdersService.nationalDigits(digits);
    if (nat) or.push({ clientPhone: { startsWith: nat } });
    // An integration's own number can be all digits too (Shopify 1011).
    or.push({ reference: digits });
    return { OR: or };
  }

  /**
   * Orders whose QS shipment AWB is one of the search tokens. Exact match on
   * `qs_shipments.awb` (idx_qs_ship_awb) — one indexed IN, run only on a cache
   * miss of the list. Tokens are split like the box's bulk paste; anything that
   * cannot be an AWB (too short, odd characters) is skipped. Best effort: if the
   * QS tables are absent the search simply behaves as before.
   */
  private async awbOrderIds(term?: string | null): Promise<bigint[]> {
    const q = term?.trim();
    if (!q) return [];
    const tokens = [...new Set(q.split(/[\s,]+/).filter(Boolean))]
      .filter((t) => t.length >= 5 && t.length <= 40 && /^[A-Za-z0-9_-]+$/.test(t))
      .slice(0, OrdersService.MAX_SEARCH_TOKENS);
    if (!tokens.length) return [];
    try {
      const rows = await this.db.$queryRaw<{ order_id: bigint }[]>`
        SELECT DISTINCT order_id FROM qs_shipments
         WHERE awb IN (${Prisma.join(tokens)})`;
      return rows.map((r) => BigInt(r.order_id));
    } catch (e) {
      // Never silent: a failing lookup used to read as "no such AWB".
      this.log.error(`AWB search lookup failed: ${e instanceof Error ? e.message : String(e)}`);
      return [];
    }
  }

  /**
   * WFD orders whose latest dispatch attempt failed. Starts from the (small) WFD
   * set on the status index, one `idx_qs_att_order` probe each. No cache of its
   * own: it only runs inside the cached list loader.
   */
  private async failedShippingIds(): Promise<bigint[]> {
    const rows = await this.db.$queryRaw<{ id: bigint }[]>`
      SELECT o.id FROM orders o
        JOIN qs_move_attempts a
          ON a.id = (SELECT MAX(x.id) FROM qs_move_attempts x WHERE x.order_id = o.id)
       WHERE o.status = 'wfd' AND o.deleted_at IS NULL AND a.ok = 0`;
    return rows.map((r) => BigInt(r.id));
  }

  /**
   * Why the latest dispatch attempt of each order failed; absent = it did not.
   * Callers only show it while the order is WFD (decided from the live status).
   *
   *   Key   qs:fail:{orderId}   {"m","at","s"} or null (negatives cached too)
   *   TTL   30d — reclaim only.
   *   Fresh `invalidateShipFail()` on every recorded attempt.
   *   Cold  one batched query for the page's misses. Redis down → DB.
   */
  async shipFailuresFor(orderIds: bigint[]): Promise<Map<string, ShipFailure>> {
    const out = new Map<string, ShipFailure>();
    if (orderIds.length === 0) return out;
    const hits = await this.cache.mgetStrings(orderIds.map((id) => `qs:fail:${id}`));
    const missing: bigint[] = [];
    orderIds.forEach((id, i) => {
      const raw = hits[i];
      if (raw === null) return void missing.push(id);
      try {
        const v = JSON.parse(raw) as ShipFailure | null;
        if (v) out.set(id.toString(), v);
      } catch {
        missing.push(id);
      }
    });
    if (missing.length === 0) return out;
    try {
      const rows = await this.db.$queryRaw<
        { order_id: bigint; ok: number | bigint; message: string | null; source: string; created_at: Date }[]
      >(Prisma.sql`
        SELECT a.order_id, a.ok, a.message, a.source, a.created_at FROM qs_move_attempts a
         WHERE a.id IN (SELECT MAX(id) FROM qs_move_attempts
                         WHERE order_id IN (${Prisma.join(missing)}) GROUP BY order_id)`);
      for (const r of rows) {
        if (Number(r.ok) === 1) continue;
        out.set(r.order_id.toString(), {
          m: r.message ?? 'Unknown error',
          at: r.created_at.toISOString(),
          s: r.source,
        });
      }
    } catch (e) {
      this.log.error(`Shipping-failure lookup failed: ${e instanceof Error ? e.message : String(e)}`);
      return out;
    }
    await this.cache.msetEx(
      missing.map((id): [string, string] => [
        `qs:fail:${id}`,
        JSON.stringify(out.get(id.toString()) ?? null),
      ]),
      30 * 24 * 3600,
    );
    return out;
  }

  /** Call after a dispatch attempt is recorded: the mark and the failed list change. */
  async invalidateShipFail(orderId: bigint): Promise<void> {
    await this.cache.del(`qs:fail:${orderId}`);
    await this.cache.bumpVersion(ORDER_LIST_NS);
  }

  /**
   * 119/120 — every fee profile that has an ID prefix or suffix: profile id → { prefix, suffix }.
   *
   * Cache policy: key `ord:pfxsfx:all`, 30d (reference tier — tens of rows, read by
   * every list page, export chunk and search). Freshness = invalidation: it is
   * stamped with ORDER_FIN_NS, which EVERY profile save/delete already bumps
   * (FinanceService.invalidate), so a prefix/suffix edit reaches the list, the export
   * and the search on the next read. Display only — never a mutation decision.
   */
  private async prefixMap(): Promise<Map<number, { prefix: string | null; suffix: string | null }>> {
    const rows = await getOrLoadStamped(
      this.cache,
      'ord:pfxsfx:all',
      30 * 24 * 60 * 60,
      nsStamp(this.cache, [ORDER_FIN_NS]),
      async () => {
        const found = await this.db.profileFee.findMany({
          where: { OR: [{ idPrefix: { not: null } }, { idSuffix: { not: null } }] },
          select: { id: true, idPrefix: true, idSuffix: true },
        });
        return found.map(
          (p) => [p.id, { prefix: p.idPrefix ?? null, suffix: p.idSuffix ?? null }] as [number, { prefix: string | null; suffix: string | null }],
        );
      },
    );
    return new Map(rows);
  }

  /** An order's prefix and suffix: from its fee profile, else its private drop profile. */
  private static prefixOf(
    prefixes: Map<number, { prefix: string | null; suffix: string | null }>,
    feeProfileId: number | null | undefined,
    dropProfileId: number | null | undefined,
  ): { idPrefix: string | null; idSuffix: string | null } {
    const pid = feeProfileId ?? dropProfileId;
    const entry = pid == null ? null : (prefixes.get(pid) ?? null);
    return { idPrefix: entry?.prefix ?? null, idSuffix: entry?.suffix ?? null };
  }

  /**
   * "C8000003" / "CS-8000003" — a pasted token that is a prefix + an order id
   * names the order whose id matches AND whose profile carries that prefix
   * (case-insensitive). Many profiles may use different prefixes, so each token
   * is split on its trailing digit run (a prefix never ends in a digit) and
   * checked against the live prefix map; an unknown prefix matches nothing.
   *
   * Purely ADDITIVE: the caller ORs these arms beside the existing search, so
   * plain ids, phones, AWBs, references, names and SKU codes behave exactly as
   * before (a token that is not prefix+digits never reaches this path).
   */
  private async decoratedIdClauses(
    term?: string | null,
  ): Promise<Prisma.OrderWhereInput[]> {
    const q = term?.trim();
    if (!q) return [];
    const parts = [...new Set(q.split(/[\s,]+/).filter(Boolean))]
      .slice(0, OrdersService.MAX_SEARCH_TOKENS)
      .map((t) => splitDecoratedId(t))
      .filter((s): s is NonNullable<ReturnType<typeof splitDecoratedId>> => s !== null);
    if (!parts.length) return [];
    const prefixes = await this.prefixMap();
    if (!prefixes.size) return [];
    const groups = new Map<string, { prefix: string | null; suffix: string | null; ids: bigint[] }>();
    for (const p of parts) {
      const key = `${p.prefix?.toLowerCase() ?? ''}\u0000${p.suffix?.toLowerCase() ?? ''}`;
      const group = groups.get(key) ?? { prefix: p.prefix, suffix: p.suffix, ids: [] };
      if (!group.ids.includes(p.id)) group.ids.push(p.id);
      groups.set(key, group);
    }
    const out: Prisma.OrderWhereInput[] = [];
    for (const group of groups.values()) {
      const profileIds = [...prefixes]
        .filter(([, v]) =>
          (group.prefix === null || (v.prefix ?? '').toLowerCase() === group.prefix.toLowerCase()) &&
          (group.suffix === null || (v.suffix ?? '').toLowerCase() === group.suffix.toLowerCase()),
        )
        .map(([id]) => id);
      if (!profileIds.length) continue;
      out.push({
        id: { in: group.ids },
        OR: [
          { feeProfileId: { in: profileIds } },
          { dropProfileId: { in: profileIds } },
        ],
      });
    }
    return out;
  }

  /** Most distinct terms one pasted search will match; the rest are ignored. */
  private static readonly MAX_SEARCH_TOKENS = 500;

  private static searchClause(term?: string | null): Prisma.OrderWhereInput {
    const q = term?.trim();
    if (!q) return {};

    // This is why the queue box finds "90053" by order id.
    if (/^\d+$/.test(q)) return OrdersService.digitTermClause(q);

    // An international / punctuated phone is pasted as ONE token, or with a
    // '+'/'00' prefix — unambiguously a phone, keep it on the single-term path
    // even when it carries grouping spaces.
    const isPhone =
      /^[\d +()-]+$/.test(q) && (/^(\+|00)/.test(q) || !/\s/.test(q));
    if (isPhone) {
      const nat = OrdersService.nationalDigits(q);
      // `1011-2` is phone-shaped yet also a plausible integration number.
      const ref: Prisma.OrderWhereInput = { reference: q };
      return nat ? { OR: [{ clientPhone: { startsWith: nat } }, ref] } : ref;
    }

    // A token that carries both a '-' and a digit is a SKU code, never a name.
    const looksLikeCode = (s: string): boolean =>
      s.includes('-') && /\d/.test(s);

    // Bounded so one paste cannot fan out into an unbounded `IN (...)`.
    const tokens = [...new Set(q.split(/[\s,]+/).filter(Boolean))].slice(
      0,
      OrdersService.MAX_SEARCH_TOKENS,
    );
    if (tokens.length <= 1) {
      // Match the CLEANED token, never `q` — "X  X" and "X " both collapse to
      // one token, but `q` still carries the whitespace and would miss.
      const one = tokens[0] ?? q;
      // A paste that de-duped down to a single all-digit token ("90053 90053")
      // is still the ambiguous-digit case — it must resolve by id / phone,
      // not fall through to a client-name `contains` that never
      // matches the order it names.
      if (/^\d+$/.test(one)) return OrdersService.digitTermClause(one);
      const or: Prisma.OrderWhereInput[] = [
        { clientName: { contains: one } },
        // Exact match on the integration's own number (idx_orders_reference).
        { reference: one },
      ];
      if (looksLikeCode(one)) {
        or.push({
          items: { some: { sku: { skuList: { code: { contains: one } } } } },
        });
      }
      return { OR: or };
    }

    const ids: bigint[] = [];
    const skuCodes: string[] = [];
    for (const tok of tokens) {
      if (/^\d+$/.test(tok)) ids.push(BigInt(tok));
      else if (looksLikeCode(tok)) skuCodes.push(tok);
    }

    const or: Prisma.OrderWhereInput[] = [];
    if (ids.length) or.push({ id: { in: ids } });
    if (skuCodes.length) {
      or.push({
        items: { some: { sku: { skuList: { code: { in: skuCodes } } } } },
      });
    }
    // Every token may also be an integration's own number — one indexed IN.
    or.push({ reference: { in: tokens } });
    // A short multi-word term made only of plain words (no digits, no SKU code) is
    // a client NAME ("Samy Joe"). Same `contains` the single-word box uses; kept
    // off long pastes (a column of references must not become a LIKE scan).
    const nameShaped =
      tokens.length <= 5 &&
      q.length <= 60 &&
      tokens.every((t) => !/\d/.test(t) && !looksLikeCode(t));
    if (nameShaped) or.push({ clientName: { contains: tokens.join(' ') } });
    return { OR: or };
  }

  /**
   * The shared date-window control, applied to whichever timestamp `dateField`
   * names (default `created_at`). `created`/`delivered`/`cancelled` each have a
   * `(deleted_at, <ts>, id)` index; the others are unindexed and lean on a
   * companion filter, same as `callCount`. `calls` means "at least one contact
   * happened in the window" and rides `idx_contacts_occurred` (146).
   */
  private static dateClause(
    preset?: DatePreset | null,
    from?: string | null,
    to?: string | null,
    field?: OrderDateField | null,
  ): Prisma.OrderWhereInput {
    const w = resolveDateWindow(
      preset ?? DatePreset.all,
      from ?? undefined,
      to ?? undefined,
    );
    if (!w.gte && !w.lt) return {};
    const range = {
      ...(w.gte ? { gte: w.gte } : {}),
      ...(w.lt ? { lt: w.lt } : {}),
    };
    if (field === 'calls') return { contacts: { some: { occurredAt: range } } };
    return { [DATE_COLUMN[field ?? 'created']]: range };
  }

  /**
   * Reduce a pasted phone to the digits actually stored in `client_phone`.
   *
   * Strips punctuation, a leading '+' or '00', any known Gulf dial code, and
   * the national trunk zero — the same shape `normalisePhone` produces on the
   * write path, minus the validation, because a SEARCH must still work on a
   * partial number. Kept deliberately dumber than the writer: half a phone
   * number is a legitimate search and an illegitimate save.
   */
  static nationalDigits(raw: string): string {
    let d = raw.replace(/\D/g, '');
    if (/^(\+|00)/.test(raw.trim())) d = d.replace(/^0+/, '');
    for (const code of [
      '966',
      '971',
      '974',
      '973',
      '965',
      '968',
      '964',
      '962',
      '218',
    ]) {
      if (d.startsWith(code) && d.length > code.length) {
        d = d.slice(code.length);
        break;
      }
    }
    return d.replace(/^0+/, '');
  }

  /**
   * Cache signature. The FILTER goes in the key; the caller's user id does NOT,
   * because that would give every agent a private cache and a 0% hit rate. What
   * does go in is the SCOPE — `all` vs the owner's id — since it genuinely
   * changes the result set.
   */
  private signature(viewer: Viewer, f: OrderListFilter): string {
    // The in-house partition is part of the scope: the same filters mean a
    // different result set on /orders and on /orders/cold. The ids ride in the
    // key so editing the list needs no namespace bump — a new set is new keys.
    const c = viewer.cold ?? null;
    const scope = viewer.agency
      ? viewer.agency.token
      : viewer.canViewAll
      ? c && (c.mode === 'only' || c.ids.length)
        ? `all:${c.mode === 'only' ? 'c' : 'x'}${c.ids.join('.')}`
        : 'all'
      : // An agent on Cold Orders must not share a cache key with the same
        // agent on the normal queue.
        c?.mode === 'only'
        ? `u${viewer.id}:c${c.ids.join('.')}`
        : `u${viewer.id}`;
    return [
      scope,
      // One slot for "which statuses": the sorted group, else the single
      // status, else nothing. Sorted so ['wfd','dip'] and ['dip','wfd'] share
      // a key.
      f.statuses && f.statuses.length
        ? [...f.statuses].sort().join('+')
        : (f.status ?? '-'),
      mergeOrderTypes(f.type, f.types)?.join('+') ?? '-',
      f.countryId ?? '-',
      f.cityId ?? '-',
      OrdersService.merchantSet(f).join(',') || '-',
      f.unassigned ? 'unassigned' : (f.agentId ?? '-'),
      f.cancelReasonId ?? '-',
      f.cancelReasonLike?.trim().toLowerCase() || '-',
      f.extraKey ? `${f.extraKey}=${f.extraValue ?? ''}` : '-',
      f.productIds?.length
        ? [...f.productIds].sort((a, b) => a - b).join(',')
        : '-',
      f.skuIds?.length ? [...f.skuIds].sort().join(',') : '-',
      // Only when set, like `exclude` below.
      ...(f.finished != null ? [`fin.${f.finished}`] : []),
      ...(f.finishedOnly != null ? [`finonly.${f.finishedOnly}`] : []),
      ...(f.traderId ? [`tr.${f.traderId}`] : []),
      ...(f.skipHidden ? ['nohidden'] : []),
      f.callCount ?? '-',
      f.payment ?? '-',
      f.failedShipping ? 'shipfail' : '-',
      f.search?.trim() || '-',
      `p${f.page ?? 1}`,
      `n${f.perPage ?? 25}`,
      `${f.sort ?? 'createdAt'}.${f.dir ?? 'desc'}`,
      `${f.dateField ?? 'created'}.${f.datePreset ?? 'all'}.${f.dateFrom ?? ''}.${f.dateTo ?? ''}`,
      // A rolling window moves every midnight, so yesterday's entry must not serve today.
      ...(f.datePreset === DatePreset.last_90 ? [`day.${localDay(new Date())}`] : []),
      // Only when present, so every normal key stays exactly what it was.
      ...(f.exclude?.length ? [`not.${[...new Set(f.exclude)].sort().join('+')}`] : []),
    ].join(':');
  }

  /**
   * The queue, as a STANDARD admin list: `{ rows, pageInfo }`, offset-paginated,
   * one shared `<DataTable>` on the client. The filtered COUNT(*) is paid on
   * every page — accepted here for the same reasons `AdminListArgs` accepts it
   * everywhere (numbered pages + a real total, bounded by MAX_PAGE, the count
   * rides idx_orders_queue). The 30s list cache and the separately-cached
   * status strip keep the hot path off MySQL between writes.
   */
  /**
   * The sidebar number beside Failed Shipping — the same predicate as the page.
   *
   * Key `ord:shipfail:count:{scope}`, stamped with ORDER_LIST_NS (bumped by
   * every recorded attempt and every order change); TTL = the list tier.
   */
  async failedShippingCount(viewer: Viewer): Promise<number> {
    return getOrLoadStamped(
      this.cache,
      `ord:shipfail:count:${viewer.canViewAll ? 'all' : viewer.id}`,
      ORDER_LIST_TTL,
      nsStamp(this.cache, [ORDER_LIST_NS]),
      async () =>
        this.db.order.count({
          where: await this.whereFor(viewer, { failedShipping: true }),
        }),
    );
  }

  async list(viewer: Viewer, f: OrderListFilter) {
    // One fixed key per filter, overwritten in place; the list version AND the
    // foreign-data namespaces its rows embed (product titles, currency glyphs,
    // fee profiles) ride as a stamp INSIDE the value. See getOrLoadStamped.
    const key = orderListStableKey(this.signature(viewer, f));

    return getOrLoadStamped(
      this.cache,
      key,
      ORDER_LIST_TTL,
      nsStamp(this.cache, [
        ORDER_LIST_NS,
        ...ORDER_DOC_DEP_NS,
        ...OrdersService.traderDeps(f),
      ]),
      async () => {
      const where = await this.whereFor(viewer, f);

      const total = await this.db.order.count({ where });
      const { skip, take, info } = paginate(
        { page: f.page ?? 1, perPage: f.perPage ?? 25 },
        total,
      );

      const dir: 'asc' | 'desc' = f.dir === 'asc' ? 'asc' : 'desc';
      const rows = await this.db.order.findMany({
        where,
        // Whitelist lookup, never a client column name → orderBy. Unknown key
        // falls back to `createdAt`.
        orderBy: (SORT_MAP[f.sort ?? ''] ?? SORT_MAP.createdAt)(dir),
        skip,
        take,
        select: {
          id: true,
          // The integration's / sheet's own order number — shown under the id.
          reference: true,
          type: true,
          status: true,
          dispatchStage: true,
          countryId: true,
          currencyCode: true,
          merchantId: true,
          agentId: true,
          assignedAt: true,
          clientName: true,
          clientPhone: true,
          clientPhoneCode: true,
          grandTotal: true,
          // The customer-facing total: the operator override when set, the
          // derived total otherwise. Resolved to one string below so the client
          // never has to know the precedence.
          finalTotal: true,
          // Whether the order came from a storefront.
          integrationId: true,
          callAttempts: true,
          noAnswerStreak: true,
          stockManaged: true,
          financeManaged: true,
          payment: true,
          // 119 — only to resolve the ID prefix below (no join: see prefixMap).
          feeProfileId: true,
          dropProfileId: true,
          // Only to derive `finishedAt` below.
          confirmedAt: true,
          cancelledAt: true,
          closedAt: true,
          deliveredAt: true,
          returnedAt: true,
          paidAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });
      const prefixes = await this.prefixMap();

      // FIRST PRODUCT PER ORDER — for the Product column's top line.
      //
      // NOT a join on the list path (doctrine: the queue query must not join).
      // One bounded follow-up keyed on the 25 ids just fetched, riding
      // idx_items_order (order_id, kind, id): the primary line is the lowest id
      // for kind='primary', so `distinct: ['orderId']` after that order gives
      // exactly one row per order. The SKU→product title is one hop inside that
      // same query. Lives inside the 30s list cache, so a hit costs nothing.
      const orderIds = rows.map((o) => o.id);
      const firstItems = orderIds.length
        ? await this.db.orderItem.findMany({
            where: { orderId: { in: orderIds }, kind: 'primary' },
            orderBy: { id: 'asc' },
            distinct: ['orderId'],
            select: {
              orderId: true,
              // NO `deletedAt: null` on this nested sku→product hop, and that is
              // deliberate: an order is immutable history. Archiving a product
              // or SKU from the catalog must NOT blank its name in orders that
              // already sold it. The FK is ON DELETE RESTRICT so the row is
              // always physically present; this read returns it regardless of
              // its tombstone. Locked by leak-verify ("archived product still
              // renders in its order").
              sku: {
                select: {
                  products: { select: { titleEn: true, titleAr: true } },
                },
              },
            },
          })
        : [];
      const firstByOrder = new Map(
        firstItems.map((i) => [
          i.orderId.toString(),
          {
            en: i.sku?.products.titleEn ?? null,
            ar: i.sku?.products.titleAr ?? null,
          },
        ]),
      );

      // Currency GLYPH per row — the display symbol (ر.س, DH, ₺…) for the
      // order's FROZEN `currencyCode`, read from `country.currency_symbol`. NOT
      // a join on the queue query (doctrine): one bounded follow-up over the
      // handful of distinct codes on the page, inside the same 30s list cache.
      // Keyed on the code, not the country id, so a snapshot currency that no
      // longer matches its country still renders its own glyph. Falls back to
      // the ISO code when a currency has no symbol on file.
      const symCodes = [...new Set(rows.map((o) => o.currencyCode))];
      const symRows = symCodes.length
        ? await this.db.country.findMany({
            where: {
              currencyCode: { in: symCodes },
              currencySymbol: { not: null },
            },
            select: { currencyCode: true, currencySymbol: true },
          })
        : [];
      const symbolByCode = new Map(
        symRows.map((c) => [c.currencyCode, c.currencySymbol]),
      );

      // Money badge (est./actual profit or fees) — per-order Redis keys, one
      // MGET for the page; see `finBadgesFor`.
      const fin = await this.finBadgesFor(orderIds);

      // 121 — pending final-price request per order: ONE query on
      // idx_fpr_order keyed on this page's ids (no join), inside the list
      // cache. Every request write calls bumpOrderViews.
      const pendingReq = orderIds.length
        ? new Map(
            (
              await this.db.orderFinalPriceRequest.findMany({
                where: { orderId: { in: orderIds }, status: 'pending' },
                select: { id: true, orderId: true },
              })
            ).map((r) => [r.orderId.toString(), r.id.toString()]),
          )
        : new Map<string, string>();

      return {
        rows: rows.map((o) => {
          const first = firstByOrder.get(o.id.toString()) ?? {
            en: null,
            ar: null,
          };
          const badge = fin.get(o.id.toString()) ?? null;
          const {
            feeProfileId,
            dropProfileId,
            confirmedAt,
            cancelledAt,
            closedAt,
            deliveredAt,
            returnedAt,
            paidAt,
            ...rest
          } = o;
          // Finished for its TYPE. call_center: confirmed / cancelled.
          // Every other type: returned, or delivered — and, when the order is
          // finance-managed, only once it is PAID (then the paid moment is the
          // finish). Anything else is still open → null.
          const payment = o.payment ?? 'unpaid';
          const finished: Date | null =
            o.type === 'call_center'
              ? o.status === 'confirmed'
                ? confirmedAt
                : o.status === 'cancelled'
                  ? (cancelledAt ?? closedAt)
                  : null
              : o.status === 'returned'
                ? returnedAt
                : o.status === 'delivered' &&
                    !(o.financeManaged && payment === 'unpaid')
                  ? payment === 'paid'
                    ? (paidAt ?? deliveredAt)
                    : deliveredAt
                  : null;
          return {
            ...rest,
            finishedAt: finished?.toISOString() ?? null,
            ...OrdersService.prefixOf(prefixes, feeProfileId, dropProfileId),
            finalRequestId: pendingReq.get(o.id.toString()) ?? null,
            profitKind: badge?.kind ?? null,
            profitAmount: badge?.amount ?? null,
            // A list page cached before 094 carries the old boolean `paid` and no
            // `payment`; the field is non-null, so rehydrate it from the old one.
            payment:
              o.payment ??
              ((o as { paid?: boolean }).paid ? 'paid' : 'unpaid'),
            id: o.id.toString(),
            currencySymbol: symbolByCode.get(o.currencyCode) ?? o.currencyCode,
            merchantId: o.merchantId.toString(),
            // NULL in the DB for a legacy row without a normalised code — the
            // non-nullable GQL field would blow up the whole page on that one
            // order, so an empty string stands in (the client renders just the
            // national number then).
            clientPhoneCode: o.clientPhoneCode ?? '',
            agentId: o.agentId?.toString() ?? null,
            dispatchStage: o.dispatchStage ?? null,
            grandTotal: o.grandTotal.toString(),
            // finalTotal ?? grandTotal, pre-resolved. `toFixed(2)` not
            // `toString()`: the client's formatMoney expects exactly two
            // decimals (Decimal.toString() drops a trailing zero → "1053.4").
            payableTotal: (o.finalTotal ?? o.grandTotal).toFixed(2),
            integrationId: o.integrationId ?? null,
            firstProductEn: first.en,
            firstProductAr: first.ar,
            // JSON round-trips through Redis: a Date becomes a string and the
            // DateTime scalar then returns null for every cache hit. Stringify
            // here so the miss and the hit are identical.
            createdAt: o.createdAt.toISOString(),
            updatedAt: o.updatedAt.toISOString(),
            assignedAt: o.assignedAt?.toISOString() ?? null,
          };
        }),
        pageInfo: info,
      };
    },
    );
  }

  /**
   * One page of the queue for the EXPORT job — same visibility predicate and
   * same filter shape as `list`, a wider projection, and no cache.
   *
   * WHY IT IS NOT `list()`
   *   • `list` caches every page under a 30s key. An export drains the whole
   *     set at `perPage: 500`; reusing it would write hundreds of list-cache
   *     entries that nothing will ever read back at that page size.
   *   • The sheet carries columns the queue row does not (address, city,
   *     cancellation reason, the confirmed/delivered/cancelled stamps, line
   *     count). Those are cheap here — this runs a few times a day in a
   *     background job, not on the hot path — and do not belong on `list`'s
   *     `select`.
   *
   * `whereFor` is shared verbatim, so scope (`orders.viewAll` → own rows only)
   * and every filter behave identically to the screen. Export is not a second,
   * weaker door.
   */
  /**
   * The AWB this order has at the carrier (QS), or null. One indexed read on
   * `qs_shipments`, computed per request and NOT folded into the cached order
   * document — the AWB appears when the parcel is pushed, which is not a moment
   * the document's invalidation hears about. Any failure reads as "no AWB": the
   * Tracking button is a convenience and must never break the order view.
   */
  /**
   * What the carrier (QS) knows about each order — its AWB and the latest
   * sub-status — for a page of orders, CACHE-FIRST. Latest epoch that has an AWB.
   *
   *   Key   qs:info:{orderId}   value {"a": awb|null, "s": substatus|null}
   *         (NEGATIVE entries are cached too — most orders have no AWB, and an
   *         uncached "no" would be the query we are trying not to run)
   *   TTL   30d. It only reclaims keys nobody reads; freshness is NOT the TTL.
   *   Fresh `invalidateQs()` on EVERY write of qs_shipments.awb or its status —
   *         the push, Edit AWB, the webhook, a history pull (page / cron /
   *         refresh) and every status check — so a change is live at once.
   *   Cold  ONE batched query for all misses on the page, then one pipeline SET.
   *   Down  Redis unavailable → every id is a miss → straight to the DB.
   *
   * Kept OUT of the cached order list/document (those cannot hear about a QS
   * update), which is why it is its own small cache. Whether the sub-status is
   * SHOWN (only while the order is in DIP) is decided per request from the live
   * order status, never from this cache.
   */
  async qsInfoFor(
    orderIds: bigint[],
  ): Promise<Map<string, { awb: string | null; sub: string | null }>> {
    type Info = { awb: string | null; sub: string | null };
    const out = new Map<string, Info>();
    if (orderIds.length === 0) return out;
    const keys = orderIds.map((id) => `qs:info:${id}`);
    const hits = await this.cache.mgetStrings(keys);
    const missing: bigint[] = [];
    orderIds.forEach((id, i) => {
      const raw = hits[i];
      if (raw === null) return void missing.push(id);
      try {
        const v = JSON.parse(raw) as { a: string | null; s: string | null };
        out.set(id.toString(), { awb: v.a ?? null, sub: v.s ?? null });
      } catch {
        missing.push(id);
      }
    });
    if (missing.length === 0) return out;

    const loaded = new Map<string, Info>();
    try {
      const rows = await this.db.$queryRaw<
        { order_id: bigint; awb: string; qs_substatus: string | null }[]
      >(
        Prisma.sql`SELECT order_id, awb, qs_substatus FROM qs_shipments
           WHERE order_id IN (${Prisma.join(missing)}) AND awb IS NOT NULL
           ORDER BY epoch DESC, id DESC`,
      );
      for (const r of rows) {
        const k = r.order_id.toString();
        if (!loaded.has(k)) {
          loaded.set(k, { awb: r.awb, sub: r.qs_substatus || null }); // newest epoch first
        }
      }
    } catch {
      // qs_shipments unreadable (migration not applied): read as "nothing" and
      // do NOT cache it — the convenience must never break the order list.
      for (const id of missing)
        out.set(id.toString(), { awb: null, sub: null });
      return out;
    }
    const entries: Array<[string, string]> = [];
    for (const id of missing) {
      const info = loaded.get(id.toString()) ?? { awb: null, sub: null };
      out.set(id.toString(), info);
      entries.push([
        `qs:info:${id}`,
        JSON.stringify({ a: info.awb, s: info.sub }),
      ]);
    }
    await this.cache.msetEx(entries, 30 * 24 * 3600);
    return out;
  }

  /** Call right after ANY write of a shipment's AWB or status commits. */
  async invalidateQs(...orderIds: bigint[]): Promise<void> {
    await this.cache.del(...orderIds.map((id) => `qs:info:${id}`));
  }

  /**
   * An AWB was just written/changed: also orphan cached order lists, whose
   * search results (an AWB search resolves to order ids) may hold a stale
   * "no match" from before the parcel existed. Rare event (push / Edit AWB),
   * so the namespace bump is cheap; status-only webhooks keep using invalidateQs.
   */
  async invalidateAwbWrite(orderId: bigint): Promise<void> {
    await this.invalidateQs(orderId);
    await this.cache.bumpVersion(ORDER_LIST_NS);
  }

  /** Same, when only the shipment id is at hand. */
  async invalidateQsByShipment(shipmentId: bigint): Promise<void> {
    try {
      const [r] = await this.db.$queryRaw<{ order_id: bigint }[]>`
        SELECT order_id FROM qs_shipments WHERE id = ${shipmentId}`;
      if (r) await this.invalidateQs(BigInt(r.order_id));
    } catch {
      /* the entry then waits for its TTL — logged by cache.del on real failures */
    }
  }

  /** The AWB of one order (detail), same cache. */
  async qsAwbFor(orderId: bigint): Promise<string | null> {
    return (
      (await this.qsInfoFor([orderId])).get(orderId.toString())?.awb ?? null
    );
  }

  async exportPage(
    viewer: Viewer,
    f: OrderListFilter,
    page: number,
    perPage: number,
  ) {
    const where = await this.whereFor(viewer, f);
    const total = await this.db.order.count({ where });
    const { skip, take, info } = paginate({ page, perPage }, total);

    const dir: 'asc' | 'desc' = f.dir === 'asc' ? 'asc' : 'desc';
    const rows = await this.db.order.findMany({
      where,
      orderBy: (SORT_MAP[f.sort ?? ''] ?? SORT_MAP.createdAt)(dir),
      skip,
      take,
      select: {
        id: true,
        reference: true,
        type: true,
        status: true,
        dispatchStage: true,
        countryId: true,
        country: { select: { nameEn: true } },
        currencyCode: true,
        merchantId: true,
        agentId: true,
        assignedAt: true,
        clientName: true,
        clientPhone: true,
        clientPhoneCode: true,
        clientPhoneAlt: true,
        clientEmail: true,
        clientCity: true,
        clientAddress: true,
        area: { select: { nameEn: true } },
        primaryTotal: true,
        liftTotal: true,
        grandTotal: true,
        finalTotal: true,
        deliveryFee: true,
        rtoFee: true,
        callAttempts: true,
        noAnswerStreak: true,
        cancelReason: { select: { content: true } },
        confirmedAt: true,
        deliveredAt: true,
        cancelledAt: true,
        createdAt: true,
        updatedAt: true,
        // 119 — the sheet's "Reference" column shows prefix + id.
        feeProfileId: true,
        dropProfileId: true,
        _count: { select: { items: true } },
      },
    });
    const prefixes = await this.prefixMap();

    // EVERY line of the page's orders: one bounded follow-up keyed on the ids
    // just fetched (idx_items_order). The sheet is one row PER LINE — an order
    // with a primary + an up-sell + a free gift becomes three rows that repeat
    // every order-level column (COD Amount included) and differ only in the
    // line columns (product, SKU, pieces, price, line type).
    const orderIds = rows.map((o) => o.id);
    const allItems = orderIds.length
      ? await this.db.orderItem.findMany({
          where: { orderId: { in: orderIds } },
          orderBy: { id: 'asc' },
          select: {
            orderId: true,
            kind: true,
            qty: true,
            unitPrice: true,
            sku: {
              select: {
                countryId: true,
                traderId: true,
                skuList: { select: { code: true } },
                products: {
                  select: {
                    id: true,
                    titleEn: true,
                    titleAr: true,
                    thumbnail: true,
                  },
                },
              },
            },
          },
        })
      : [];
    const KIND_RANK: Record<string, number> = {
      primary: 0,
      up_sell: 1,
      cross_sell: 2,
      free_gift: 3,
    };
    interface ExportLine {
      kind: string;
      sku: string;
      pieces: number;
      unitPrice: string;
      product: string;
      productId: string;
      trader: string;
      // thumbnail: string | undefined; // Thumbnail column hidden for now.
    }
    const traderOf = await traderNames(
      this.db,
      allItems.flatMap((i) =>
        i.sku
          ? [
              {
                productId: i.sku.products.id,
                countryId: i.sku.countryId,
                skuTraderId: i.sku.traderId,
              },
            ]
          : [],
      ),
    );
    const linesByOrder = new Map<string, ExportLine[]>();
    for (const i of allItems) {
      const k = i.orderId.toString();
      const list = linesByOrder.get(k) ?? [];
      list.push({
        kind: i.kind,
        sku: i.sku?.skuList.code ?? '',
        pieces: i.qty,
        // The line's own price per piece when it has one (up/cross-sell; a
        // free gift is 0). Blank for a primary line: its revenue is
        // order-level and is never invented here — COD Amount is the figure.
        unitPrice: i.unitPrice ? i.unitPrice.toFixed(2) : '',
        product: i.sku?.products.titleEn ?? i.sku?.products.titleAr ?? '',
        productId: i.sku?.products.id?.toString() ?? '',
        trader: i.sku
          ? traderOf({
              productId: i.sku.products.id,
              countryId: i.sku.countryId,
              skuTraderId: i.sku.traderId,
            })
          : '',
        // thumbnail: absoluteMediaUrl(i.sku?.products.thumbnail),
      });
      linesByOrder.set(k, list);
    }
    // primary -> up_sell -> cross_sell -> free_gift; stable within a kind.
    for (const list of linesByOrder.values()) {
      list.sort((x, y) => (KIND_RANK[x.kind] ?? 9) - (KIND_RANK[y.kind] ?? 9));
    }
    const qsByOrder = await this.qsInfoFor(orderIds);
    const NO_LINE: ExportLine = {
      kind: '',
      sku: '',
      pieces: 0,
      unitPrice: '',
      product: '',
      productId: '',
      trader: '',
      // thumbnail: undefined,
    };

    return {
      // Orders consumed by THIS page. The export engine pages by order, so it
      // needs this (not rows.length, which now exceeds it) to know when to stop.
      consumed: rows.length,
      rows: rows.flatMap((o) => {
        const base = {
          // 119 — prefix + id when the order's profile has one; the bare id (a
          // number cell, as before) when it has none.
          id: displayOrderId(
            o.id,
            OrdersService.prefixOf(prefixes, o.feeProfileId, o.dropProfileId).idPrefix,
            OrdersService.prefixOf(prefixes, o.feeProfileId, o.dropProfileId).idSuffix,
          ),
          reference: o.reference ?? '',
          awb: qsByOrder.get(o.id.toString())?.awb ?? '',
          type: o.type,
          status: o.status,
          dispatchStage: o.dispatchStage ?? '',
          country: o.country?.nameEn ?? '',
          currencyCode: o.currencyCode,
          merchantId: o.merchantId.toString(),
          agentId: o.agentId?.toString() ?? null,
          assignedAt: o.assignedAt?.toISOString() ?? null,
          clientName: o.clientName,
          clientPhone: o.clientPhone,
          mobile: `${o.clientPhoneCode}${o.clientPhone}`.replace(/\D/g, ''),
          clientPhoneAlt: o.clientPhoneAlt ?? '',
          clientEmail: o.clientEmail ?? '',
          clientCity: o.clientCity ?? '',
          clientAddress: o.clientAddress ?? '',
          area: o.area?.nameEn ?? '',
          paymentType: 'COD',
          weight: '',
          itemCount: o._count.items,
          primaryTotal: o.primaryTotal.toFixed(2),
          liftTotal: o.liftTotal.toFixed(2),
          grandTotal: o.grandTotal.toFixed(2),
          payableTotal: (o.finalTotal ?? o.grandTotal).toFixed(2),
          deliveryFee: o.deliveryFee.toFixed(2),
          rtoFee: o.rtoFee.toFixed(2),
          callAttempts: o.callAttempts,
          noAnswerStreak: o.noAnswerStreak,
          cancelReason: o.cancelReason?.content ?? '',
          confirmedAt: o.confirmedAt?.toISOString() ?? null,
          deliveredAt: o.deliveredAt?.toISOString() ?? null,
          cancelledAt: o.cancelledAt?.toISOString() ?? null,
          createdAt: o.createdAt.toISOString(),
          updatedAt: o.updatedAt.toISOString(),
        };
        const lines = linesByOrder.get(o.id.toString());
        // An order with no line yet still gets its one row.
        return (lines?.length ? lines : [NO_LINE]).map((l) => ({
          ...base,
          lineKind: l.kind,
          sku: l.sku,
          pieces: l.pieces,
          unitPrice: l.unitPrice,
          product: l.product,
          productId: l.productId,
          trader: l.trader,
          // productThumb: l.thumbnail,
        }));
      }),
      total: info.total,
    };
  }

  /**
   * Per-status counts for the tab bar. Separate key, 5m TTL — these are the
   * expensive half of the screen and the only part that tolerates lag.
   *
   * One grouped query, not ten counts: `GROUP BY status` rides the same index
   * and costs one pass.
   */
  async counts(viewer: Viewer, f: OrderListFilter) {
    // The counts break the CURRENTLY-SHOWN set down by status: every bucket, so
    // each tab keeps its own number no matter which one is active — hence the
    // status axis (`status` / `statuses` / `finished`) and the list-only mechanics
    // (pagination, sort) are stripped. (The three MONEY cards are different: they
    // DO follow a status filter — see `moneyLive` / `moneyFromRollup`.) But the
    // DATE WINDOW stays: the cards sit above the table and must sum the exact
    // rows it lists, so a "this month" table gets "this month" cards.
    // `signature()` already folds the window into the cache key, so distinct
    // windows get distinct entries.
    const listOnly: OrderListFilter = {
      ...f,
      status: null,
      statuses: null,
      finished: null,
      finishedOnly: null,
      page: null,
      perPage: null,
      sort: null,
      dir: null,
    };
    const sig = this.signature(viewer, listOnly);
    // Version-namespaced (see orders.cache.ts): a bucket-moving write bumps
    // ORDER_COUNTS_NS and every prior key here orphans at once. `version()` is
    // memoised 5s in-process, so the cards catch up within ~5s of a transition
    // across the fleet rather than after the 5m TTL.
    return getOrLoadStamped(
      this.cache,
      orderCountsStableKey(sig),
      ORDER_COUNTS_TTL,
      nsStamp(this.cache, [ORDER_COUNTS_NS, ...OrdersService.traderDeps(f)]),
      async () => {
        const grouped = await this.db.order.groupBy({
          by: ['status'],
          where: await this.whereFor(viewer, listOnly),
          _count: { _all: true },
        });
        const byStatus = new Map(grouped.map((g) => [g.status, g._count._all]));
        return ORDER_STATUSES.map((s) => ({
          status: s,
          count: byStatus.get(s) ?? 0,
        }));
      },
    );
  }

  /**
   * Can this filter be answered from `order_money_daily`? The rollup is keyed on
   * day × merchant × agent × country × type × status, so it serves exactly those
   * axes over whole-day CREATED windows. Everything else (free-text search,
   * product/SKU, city, call-count, cancel reason, picked ids, any other date
   * field, a window that starts or ends mid-day) needs the orders themselves and
   * takes the live path. Returns `null` for those.
   */
  private rollupScope(viewer: Viewer, f: OrderListFilter): RollupScope | null {
    const typeSet = mergeOrderTypes(f.type, f.types);
    if (
      f.exclude?.length ||
      f.skipHidden ||
      f.finished != null ||
      f.finishedOnly != null ||
      f.search?.trim() ||
      f.productIds?.length ||
      f.skuIds?.length ||
      f.traderId ||
      f.cityId ||
      f.callCount ||
      f.payment ||
      f.cancelReasonId ||
      f.ids?.length ||
      (typeSet && typeSet.length > 1) ||
      (f.dateField && f.dateField !== 'created')
    ) {
      return null;
    }
    const w = resolveDateWindow(
      f.datePreset ?? DatePreset.all,
      f.dateFrom ?? undefined,
      f.dateTo ?? undefined,
    );
    if ((w.gte && !isLocalMidnight(w.gte)) || (w.lt && !isLocalMidnight(w.lt))) {
      return null;
    }
    return {
      viewerId: viewer.canViewAll || viewer.agency ? null : viewer.id,
      // The in-house partition, same predicate as `coldClause` — the rollup is
      // keyed on merchant, so it stays on the fast path.
      merchantIn: viewer.agency
        ? viewer.agency.ids
        : viewer.cold?.mode === 'only'
          ? viewer.cold.ids
          : null,
      merchantNotIn:
        viewer.canViewAll && viewer.cold?.mode === 'exclude'
          ? viewer.cold.ids
          : null,
      merchantIds: OrdersService.merchantSet(f),
      agentId: f.agentId ? BigInt(f.agentId) : null,
      unassigned: !!f.unassigned,
      countryId: f.countryId ?? null,
      type: typeSet?.[0] ?? null,
      fromDay: w.gte ? localDay(w.gte) : null,
      toDay: w.lt ? localDay(w.lt) : null,
    };
  }

  /**
   * The three money cards (Revenue / Earnings / Returns) under the status strip.
   *
   * TWO PATHS, one answer:
   *  • ROLLUP (common filters): a small indexed SUM over `order_money_daily`
   *    (migration 074), flat in the number of orders. Cache key
   *    `ord:money:v<N>:<sig>` on ORDER_MONEY_NS, TTL 6h (combinatorial tier);
   *    freshness is the version bump `OrderMoneyRollupService` fires when a
   *    flush moves a row, so a batch of new orders shows within ~150ms.
   *  • LIVE (search / product / SKU / city / call-count / cancel-reason / ids /
   *    other date fields / mid-day windows): the original `GROUP BY` over
   *    `orders`, cached 5m on ORDER_COUNTS_NS. Rare and exact.
   * Both feed the same `foldRollup`, so the figures are identical by
   * construction. Display only — never a mutation decision.
   */
  async moneySummary(viewer: Viewer, f: OrderListFilter) {
    const scope = this.rollupScope(viewer, f);
    // Only once the rollup has been fully backfilled — before that it holds
    // just the orders written since deploy and would show partial totals.
    if (scope && (await this.rollup.isReady())) {
      return this.moneyFromRollup(viewer, f, scope);
    }
    return this.moneyLive(viewer, f);
  }

  private async moneyFromRollup(
    viewer: Viewer,
    f: OrderListFilter,
    scope: RollupScope,
  ) {
    const listOnly: OrderListFilter = {
      ...f,
      page: null,
      perPage: null,
      sort: null,
      dir: null,
    };
    const v = await this.cache.version(ORDER_MONEY_NS);
    return this.cache.getOrLoad(
      orderMoneyKey(v, this.signature(viewer, listOnly)),
      ORDER_MONEY_TTL,
      async () => {
        const all = await this.rollup.groups(scope);
        // The rollup is bucketed BY status, so a status filter is a plain filter
        // over its groups (the live path applies it in the WHERE instead).
        const wanted = f.statuses?.length ? f.statuses : f.status ? [f.status] : null;
        const groups = wanted ? all.filter((g) => wanted.includes(g.status)) : all;
        const symbols = await this.currencySymbols(
          groups.map((g) => g.currencyCode),
        );
        return foldRollup(groups, (code) => symbols.get(code) ?? null);
      },
    );
  }

  private async currencySymbols(
    codes: string[],
  ): Promise<Map<string, string | null>> {
    const symbols = new Map<string, string | null>();
    await Promise.all(
      [...new Set(codes)].map(async (code) => {
        const row = await this.db.country.findFirst({
          where: { currencyCode: code, currencySymbol: { not: null } },
          select: { currencySymbol: true },
        });
        symbols.set(code, row?.currencySymbol ?? null);
      }),
    );
    return symbols;
  }

  private async moneyLive(viewer: Viewer, f: OrderListFilter) {
    const listOnly: OrderListFilter = {
      ...f,
      page: null,
      perPage: null,
      sort: null,
      dir: null,
    };
    const sig = this.signature(viewer, listOnly);
    return getOrLoadStamped(
      this.cache,
      orderMoneyFallbackKey(sig),
      ORDER_COUNTS_TTL,
      nsStamp(this.cache, [
        ORDER_COUNTS_NS,
        ...ORDER_DOC_DEP_NS,
        ...OrdersService.traderDeps(f),
      ]),
      async () => {
        const grouped = await this.db.order.groupBy({
          by: ['status', 'currencyCode', 'exchangeRate', 'financeManaged', 'payment'],
          where: await this.whereFor(viewer, listOnly),
          _count: { _all: true },
          _sum: {
            grandTotal: true,
            primaryCostTotal: true,
            liftCostTotal: true,
            freeGiftCost: true,
            deliveryFee: true,
            callcenterFee: true,
            rtoFee: true,
            feesTotal: true,
          },
        });
        const symbols = await this.currencySymbols(
          grouped.map((g) => g.currencyCode),
        );
        return foldMoneySummary(
          grouped.map((g) => ({
            status: g.status,
            currencyCode: g.currencyCode,
            exchangeRate: g.exchangeRate,
            count: g._count._all,
            awaitingPayment:
              g.status === 'delivered' &&
              g.financeManaged &&
              g.payment === 'unpaid',
            ...g._sum,
          })),
          (code) => symbols.get(code) ?? null,
        );
      },
    );
  }

  /**
   * Ids of the countries this viewer has at least one live order in — the
   * sidebar's "All Orders" sub-toggler. One cached document per scope (see
   * ORDER_COUNTRIES_TTL). The loader is one indexed existence probe per active
   * country (`idx_orders_country` / `idx_orders_merchant` lead the probe), run
   * once per 30 days per scope — never per request.
   */
  async countriesWithOrders(viewer: Viewer): Promise<number[]> {
    const scope = viewer.agency
      ? viewer.agency.token
      : viewer.canViewAll
        ? 'all'
        : `u:${viewer.id}`;
    return this.cache.getOrLoad(
      orderCountriesKey(scope),
      ORDER_COUNTRIES_TTL,
      async () => {
        const countries = await this.db.country.findMany({
          where: { deletedAt: null },
          select: { id: true },
        });
        const scoped = this.scopeFor(viewer);
        const probes = await Promise.all(
          countries.map(async (c) => ({
            id: c.id,
            has: !!(await this.db.order.findFirst({
              where: { countryId: c.id, deletedAt: null, ...scoped },
              select: { id: true },
            })),
          })),
        );
        return probes.filter((p) => p.has).map((p) => p.id);
      },
    );
  }

  /**
   * Staff who may be set as an order's operator — the Assign dialog's picker,
   * and the allow-list `assign()` validates a target id against.
   *
   * "Operational" roles only: an order handed to a finance clerk or a merchant
   * is a misfiled order. The set mirrors the "Operations" sidebar department
   * (`USER_GROUPS`) so the two never drift. Cached as one 24h identity-tier
   * document (see ORDER_AGENTS_KEY).
   */
  async agentOptions(): Promise<Array<{ id: string; label: string }>> {
    return this.cache.getOrLoad(
      ORDER_AGENTS_KEY,
      ORDER_AGENTS_TTL,
      async () => {
        const rows = await this.db.users.findMany({
          where: {
            deleted_at: null,
            status: 'active',
            user_roles: {
              some: { roles: { key: { in: [...OPERATOR_ROLE_KEYS] } } },
            },
          },
          select: {
            id: true,
            first_name: true,
            last_name: true,
            username: true,
          },
          orderBy: [{ first_name: 'asc' }, { username: 'asc' }],
          take: 500,
        });
        return rows.map((u) => ({
          id: u.id.toString(),
          label: `${u.first_name} ${u.last_name}`.trim() || u.username,
        }));
      },
    );
  }

  /** True iff `agentId` is one of the assignable operators. */
  async isAssignableAgent(agentId: bigint): Promise<boolean> {
    const options = await this.agentOptions();
    return options.some((o) => o.id === agentId.toString());
  }

  /**
   * The order-view Prev/Next targets.
   *
   * The navigable set is the WORK QUEUE: orders still in `pending`,
   * `processing`, or `delayed`, inside the caller's scope (`orders.viewAll` → all, otherwise
   * their own as merchant or operator — `scopeFor`, verbatim). The order the
   * caller is currently looking at need NOT be in that set: they can sit on a
   * `returned` order and still jump to the nearest queued one.
   *
   * Ordering is by `id` — the one column on the row that never changes. Prev is
   * the greatest id below the current, Next the smallest above it; both null at
   * the ends (the button disables — it never wraps). This is what makes the
   * control loop-free: the sequence is a fixed total order on an immutable key,
   * so Next then Prev always returns to where you were and no oscillation is
   * possible. Ordering by anything mutable — recency, "last touched", status —
   * is exactly how a naive version sends you 1 → 2 → 1 → 2 forever.
   *
   * Cache policy: NONE. The result depends on the live pending/processing set,
   * which every status write anywhere mutates; a correct TTL would be seconds.
   * It is two covered LIMIT 1 index lookups over an inherently small working
   * set (the queue is thousands of rows, not millions, whatever the table
   * total), so it rides `idx_orders_queue` / `idx_orders_agent` cheaply.
   */
  async neighbors(
    viewer: Viewer,
    id: bigint,
    skipHidden = false,
  ): Promise<{ prevId: string | null; nextId: string | null }> {
    const base: Prisma.OrderWhereInput = {
      deletedAt: null,
      ...(skipHidden ? { hidden: false } : {}),
      // `delayed` is a live call-center engagement — same status-machine phase
      // as `processing` (see order-status.ts) — so it stays in the queue
      // navigation exactly like `processing` does. Otherwise a delayed order
      // would silently vanish from an agent's Prev/Next.
      status: { in: ['pending', 'processing', 'delayed'] },
      ...this.scopeFor(viewer),
      // Prev/Next stays inside the partition the caller opened the order from.
      ...(OrdersService.coldClause(viewer)
        ? { AND: [OrdersService.coldClause(viewer) as Prisma.OrderWhereInput] }
        : {}),
    };
    const [prev, next] = await Promise.all([
      this.db.order.findFirst({
        where: { ...base, id: { lt: id } },
        orderBy: { id: 'desc' },
        select: { id: true },
      }),
      this.db.order.findFirst({
        where: { ...base, id: { gt: id } },
        orderBy: { id: 'asc' },
        select: { id: true },
      }),
    ]);
    return {
      prevId: prev?.id.toString() ?? null,
      nextId: next?.id.toString() ?? null,
    };
  }

  private static optLimit(limit?: number | null): number {
    return Math.min(Math.max(limit ?? 20, 1), 50);
  }

  /**
   * Marketer / merchant accounts, for the queue's Marketer filter.
   *
   * SERVER-SEARCHED, not preloaded: `merchant` is the default user role, so the
   * full list is unbounded. A debounced typeahead sends `search`; the empty
   * query returns the first page alphabetically. Cached 5m on the normalised
   * term (see orderFilterOptKey).
   */
  async marketerOptions(
    search?: string | null,
    limit?: number | null,
    canViewPii = false,
    /** 127 — restrict to this agency's merchants (+ the agency itself). */
    agency: { id: bigint; token: string } | null = null,
  ): Promise<Array<{ id: string; label: string }>> {
    const q = (search ?? '').trim();
    const take = OrdersService.optLimit(limit);
    return getOrLoadStamped(
      this.cache,
      // `users.viewPii` shapes the label (`#<id>` vs `#<id> <username>`), so it
      // is part of the key — the two viewers never share a cached list.
      orderFilterOptKey(
        'mkt',
        `${agency ? agency.token : 'all'}:${canViewPii ? 'pii' : 'nopii'}:${q.toLowerCase()}:${take}`,
      ),
      ORDER_FILTER_OPT_TTL,
      nsStamp(this.cache, ['admincount']),
      async () => {
        // Digits only → id; anything else → words over name/username, plus
        // email/phone ONLY for a viewer who may see them (matching a field the
        // label hides would let anyone probe "does this phone/email belong to
        // a merchant" one guess at a time). See common/search-query.ts.
        const found = searchWhere<Prisma.usersWhereInput>(
          q,
          (tok) => [
            { first_name: { contains: tok } },
            { last_name: { contains: tok } },
            { username: { contains: tok } },
            ...(canViewPii
              ? [{ email: { contains: tok } }, { phone: { contains: tok } }]
              : []),
          ],
          (id) => ({ id }),
        );
        const rows = await this.db.users.findMany({
          where: {
            deleted_at: null,
            ...(agency
              ? {
                  // Members + the agency itself (I4); the agency's role is
                  // `agency`, not `merchant`, so no role filter here.
                  AND: [{ OR: [{ agency_id: agency.id }, { id: agency.id }] }, ...(found ? [found] : [])],
                }
              : {
                  user_roles: { some: { roles: { key: { in: ['merchant', 'agency'] } } } },
                  ...(found ?? {}),
                }),
          },
          select: { id: true, username: true },
          orderBy: [{ first_name: 'asc' }, { username: 'asc' }],
          take,
        });
        return rows.map((u) => ({
          id: u.id.toString(),
          label: merchantRef(u.id, u.username, canViewPii),
        }));
      },
    );
  }

  /** Products, for the queue's Product filter. Server-searched, cached 5m. */
  async productOptions(
    search?: string | null,
    limit?: number | null,
  ): Promise<
    Array<{
      productId: number;
      titleEn: string;
      titleAr: string;
      thumbnail: string | null;
    }>
  > {
    const q = (search ?? '').trim();
    const take = OrdersService.optLimit(limit);
    return getOrLoadStamped(
      this.cache,
      orderFilterOptKey('prod', `${q.toLowerCase()}:${take}`),
      ORDER_FILTER_OPT_TTL,
      nsStamp(this.cache, ['catalog']),
      async () => {
        const rows = await this.db.product.findMany({
          where: {
            deletedAt: null,
            ...(searchWhere<Prisma.ProductWhereInput>(
              q,
              (w) => [
                { titleEn: { contains: w } },
                { titleAr: { contains: w } },
              ],
              (id) => {
                const n = intId(id);
                return n === null ? null : { id: n };
              },
            ) ?? {}),
          },
          select: { id: true, titleEn: true, titleAr: true, thumbnail: true },
          orderBy: { titleEn: 'asc' },
          take,
        });
        return rows.map((p) => ({
          productId: p.id,
          titleEn: p.titleEn,
          titleAr: p.titleAr,
          thumbnail: p.thumbnail,
        }));
      },
    );
  }

  /**
   * SKUs, for the queue's SKU filter. Matches the SKU code or the parent
   * product's title, so "blue" and "SKU-1042" both land. Server-searched,
   * cached 5m.
   */
  async skuOptions(
    search?: string | null,
    limit?: number | null,
  ): Promise<
    Array<{
      skuId: string;
      code: string;
      titleEn: string;
      titleAr: string;
      variety: string | null;
    }>
  > {
    const q = (search ?? '').trim();
    const take = OrdersService.optLimit(limit);
    return getOrLoadStamped(
      this.cache,
      orderFilterOptKey('sku', `${q.toLowerCase()}:${take}`),
      ORDER_FILTER_OPT_TTL,
      nsStamp(this.cache, ['catalog']),
      async () => {
        const find = (
          where: Prisma.ProductSkuWhereInput,
          n: number,
        ) =>
          this.db.productSku.findMany({
            where: { deletedAt: null, ...where },
            select: {
              id: true,
              skuList: { select: { code: true } },
              varietyJson: true,
              products: { select: { titleEn: true, titleAr: true } },
            },
            orderBy: { skuList: { code: 'asc' } },
            take: n,
          });
        // The exact code first: codes are short numbers, so "12" would
        // otherwise be cut off behind twenty codes that merely contain it.
        const exact = q ? await find({ skuList: { code: q } }, 50) : [];
        const rest =
          exact.length < take
            ? await find(
                q
                  ? {
                      id: { notIn: exact.map((s) => s.id) },
                      OR: [
                        { skuList: { code: { contains: q } } },
                        { products: { titleEn: { contains: q } } },
                        { products: { titleAr: { contains: q } } },
                      ],
                    }
                  : {},
                take - exact.length,
              )
            : [];
        return [...exact, ...rest].map((s) => ({
          skuId: s.id.toString(),
          code: s.skuList.code,
          titleEn: s.products?.titleEn ?? '',
          titleAr: s.products?.titleAr ?? '',
          variety: OrdersService.skuVariety(s.varietyJson),
        }));
      },
    );
  }

  /**
   * The navbar omni-search — up to `QUICK_LIMIT` orders + the same number of
   * products for a 2+ char term.
   *
   * ROUTING (`quickPlan`): the term decides which section fires, and each
   * section only ever matches its OWN fields — a product title can never
   * surface an order, a client name can never surface a product.
   *
   *   all digits              → ORDERS only   (id / phone prefix)
   *   phone-shaped (+/00/…)    → ORDERS only   (phone prefix)
   *   other code (dash+digit)  → PRODUCTS only (SKU code)
   *   plain text               → BOTH, split:  ORDERS by client name,
   *                              PRODUCTS by title / description / SKU code
   *
   * The plain-text case still hits both because a bare word is genuinely
   * ambiguous (a name or a title) — but with the fields kept apart, "wireless"
   * returns products and "Rana" returns orders, with no cross-noise.
   *
   * Cache policy:
   *   key         ord:fopt:quick:<scope>:<term>   (scope = "all" for an
   *               orders.viewAll holder, "u<id>" otherwise — the order side is
   *               viewer-scoped and MUST NOT be shared across scopes)
   *   ttl         ORDER_FILTER_OPT_TTL (5m) — same tier as the queue's other
   *               server-searched typeaheads. The keyspace is unbounded (one
   *               entry per distinct term), so the TTL is a memory bound; a
   *               renamed client / product or a brand-new order lags the box by
   *               at most one coffee break, which is acceptable for a
   *               suggestion dropdown. No write-path invalidation.
   *
   * `take` is a hard 6 per side — this is a dropdown, never a listing. The
   * order arm ANDs `scopeFor` so a non-`orders.viewAll` caller only ever
   * sees their own rows. `description*` is a Text column with no dedicated
   * index; at 10k products the `contains` scan is a few ms, but the proper
   * home for fuzzy product search is the FULLTEXT `CatalogSearchService`.
   *
   * Permission gating (which of the two sections the caller may see) is the
   * resolver's job — it blanks a section AFTER this read so the cache entry
   * stays keyed on (scope, term) alone.
   */
  async quickSearch(
    viewer: Viewer,
    termRaw: string,
  ): Promise<{
    orders: Array<{
      id: string;
      clientName: string;
      phone: string | null;
      thumbnail: string | null;
    }>;
    products: Array<{
      id: string;
      titleEn: string;
      titleAr: string;
      slug: string;
      thumbnail: string | null;
      price: string | null;
    }>;
  }> {
    const term = (termRaw ?? '').trim();
    if (term.length < 2) return { orders: [], products: [] };

    const scope = viewer.agency
      ? viewer.agency.token
      : viewer.canViewAll
        ? 'all'
        : `u${viewer.id}`;
    // The `admincount` namespace version is folded into the key so a freshly
    // created/edited product or SKU (which already bumps `admincount` — see
    // `AdminReadCacheService`'s docblock) goes stale HERE too, instead of
    // waiting out the independent 5-minute TTL. This mirrors
    // `admin.catalog.service.ts` / `AdminProductService.lookups`, which use
    // the same version-in-key pattern for exactly this reason. The order side
    // of this same cache entry does not have its own write-path invalidation
    // (orders do not bump `admincount`) — that lag is unchanged and pre-dates
    // this fix; it is an acceptable dropdown-freshness bound, not a bug this
    // change is scoped to close.
    const adminV = await this.cache.version('admincount');
    const key = orderFilterOptKey(
      'quick',
      `v${adminV}:${scope}:${term.toLowerCase()}`,
    );
    const take = OrdersService.QUICK_LIMIT;
    const plan = OrdersService.quickPlan(term);

    return getOrLoadStamped(
      this.cache,
      key,
      ORDER_FILTER_OPT_TTL,
      // Order hits change with every order write; product hits with the catalog.
      nsStamp(this.cache, [ORDER_LIST_NS, 'catalog']),
      async () => {
      const [orderRows, productRows] = await Promise.all([
        plan.orderWhere
          ? this.db.order.findMany({
              where: {
                deletedAt: null,
                // AND, not spread: both `scopeFor` (own rows for a non-viewAll
                // caller) and the routed term clause can carry a top-level
                // OR, so spreading would let one overwrite the other.
                AND: [this.scopeFor(viewer), plan.orderWhere],
              },
              orderBy: { id: 'desc' },
              take,
              select: { id: true, clientName: true, clientPhone: true },
            })
          : Promise.resolve(
              [] as Array<{
                id: bigint;
                clientName: string;
                clientPhone: string | null;
              }>,
            ),
        plan.productWhere
          ? this.db.product.findMany({
              where: { deletedAt: null, AND: [plan.productWhere] },
              orderBy: { titleEn: 'asc' },
              take,
              select: {
                id: true,
                titleEn: true,
                titleAr: true,
                slug: true,
                thumbnail: true,
                price: true,
              },
            })
          : Promise.resolve(
              [] as Array<{
                id: number;
                titleEn: string;
                titleAr: string;
                slug: string;
                thumbnail: string | null;
                price: Prisma.Decimal | null;
              }>,
            ),
      ]);

      // First primary line's product thumbnail per order — the same bounded
      // follow-up the queue list runs, no join on the hits query.
      const orderIds = orderRows.map((o) => o.id);
      const firstItems = orderIds.length
        ? await this.db.orderItem.findMany({
            where: { orderId: { in: orderIds }, kind: 'primary' },
            orderBy: { id: 'asc' },
            distinct: ['orderId'],
            select: {
              orderId: true,
              sku: {
                select: { products: { select: { thumbnail: true } } },
              },
            },
          })
        : [];
      const thumbByOrder = new Map(
        firstItems.map((i) => [
          i.orderId.toString(),
          absoluteMediaUrl(i.sku?.products.thumbnail) ?? null,
        ]),
      );

      return {
        orders: orderRows.map((o) => ({
          id: o.id.toString(),
          clientName: o.clientName,
          phone: o.clientPhone ?? null,
          thumbnail: thumbByOrder.get(o.id.toString()) ?? null,
        })),
        products: productRows.map((p) => ({
          id: p.id.toString(),
          titleEn: p.titleEn,
          titleAr: p.titleAr,
          slug: p.slug,
          thumbnail: absoluteMediaUrl(p.thumbnail) ?? null,
          price: p.price != null ? p.price.toFixed(2) : null,
        })),
      };
    },
    );
  }

  /** Dropdown, not a listing: a hard cap per side for the navbar omni-search. */
  private static readonly QUICK_LIMIT = 6;

  /**
   * Route a quick-search term to the order side, the product side, or both.
   *
   * A `null` clause means "do not run that arm at all" — so a SKU code never
   * runs an order query, and a bare product word never runs a SKU match
   * against orders. `q` is already trimmed and ≥2 chars.
   */
  private static quickPlan(q: string): {
    orderWhere: Prisma.OrderWhereInput | null;
    productWhere: Prisma.ProductWhereInput | null;
  } {
    // The product-side SKU-code match, reused by every branch below (mirrors
    // `admin.catalog.service.ts`'s own `/products` search, which the owner
    // wants this navbar box to match exactly). A real SKU code can be purely
    // numeric, so this is no longer restricted to "contains a dash" shapes,
    // and no branch below skips it — a numeric term used to return `null`
    // here and silently drop product/SKU matching entirely, which is why a
    // numeric SKU code looked "not found" while typing it.
    const skuWhere: Prisma.ProductWhereInput = {
      product_skus: { some: { skuList: { code: { contains: q } } } },
    };

    // Pure digits — order id (PK, ≤15) / phone prefix,
    // AND a possible numeric SKU code. Both arms run; digits are genuinely
    // ambiguous between an order lookup and a SKU code.
    if (/^\d+$/.test(q)) {
      const or: Prisma.OrderWhereInput[] = [];
      if (q.length <= 15) or.push({ id: BigInt(q) });
      or.push({ clientPhone: { startsWith: q } });
      // An integration's own number can be all digits (Shopify 1011).
      or.push({ reference: q });
      return { orderWhere: { OR: or }, productWhere: skuWhere };
    }

    // Phone-shaped — a '+'/'00' prefix or a run of digits with phone
    // punctuation and nothing else. Reduced to the stored national part.
    // Orders only: a phone-punctuated string is never a SKU code.
    if (/^[\d+()\s-]+$/.test(q) && /\d/.test(q)) {
      const nat = OrdersService.nationalDigits(q);
      // `1011-2` is phone-shaped yet also a plausible integration number.
      const ref: Prisma.OrderWhereInput = { reference: q };
      return {
        orderWhere: nat
          ? { OR: [{ clientPhone: { startsWith: nat } }, ref] }
          : ref,
        productWhere: null,
      };
    }

    // Any other code shape (a dash and a digit) — a SKU code (products) or an
    // integration's own order number (orders, exact match on idx_orders_reference).
    if (q.includes('-') && /\d/.test(q)) {
      return { orderWhere: { reference: q }, productWhere: skuWhere };
    }

    // Plain text — a name or a title. Orders match the client name ONLY;
    // products match title / description / SKU code. Kept apart so the two
    // never contaminate each other.
    return {
      orderWhere: { OR: [{ clientName: { contains: q } }, { reference: q }] },
      productWhere: {
        OR: [
          { titleEn: { contains: q } },
          { titleAr: { contains: q } },
          { titleRu: { contains: q } },
          { descriptionEn: { contains: q } },
          { descriptionAr: { contains: q } },
          { descriptionRu: { contains: q } },
          { product_skus: { some: { skuList: { code: { contains: q } } } } },
        ],
      },
    };
  }

  /** `variety_json` → "Red / XL". Values only; malformed → null, never throws. */
  private static skuVariety(json: unknown): string | null {
    if (!json) return null;
    let v: unknown = json;
    if (typeof v === 'string') {
      try {
        v = JSON.parse(v);
      } catch {
        return null;
      }
    }
    if (!v || typeof v !== 'object') return null;
    const parts = Object.values(v as Record<string, unknown>)
      .filter((x): x is string => typeof x === 'string' && x.trim() !== '')
      .map((x) => x.trim());
    return parts.length ? parts.join(' / ') : null;
  }

  /**
   * Whether each PRIMARY line may still offer an up-sell and a cross-sell.
   *
   * ═════════════════════════════════════════════════════════════════════════
   * A BUTTON THAT OPENS AN EMPTY DIALOG IS A BUG, NOT A FEATURE
   * ═════════════════════════════════════════════════════════════════════════
   * The rule the owner stated: if there is no up-sell price for it, or no
   * cross-sell products for it, do not show the option at all. So the answer
   * is computed once, server-side, from the SAME facts the picker and the
   * mutation use — never guessed in the UI, which would drift the moment
   * either changes.
   *
   *   canUpsell     BOTH SIDES → only when a price actually resolves for THIS
   *                 SKU. Wholesale means the merchant has set one;
   *                 drop-shipping means either a stored platform price or the
   *                 SKU's country having an auto-uplift configured.
   *
   *                 ▲ THIS USED TO BE "ALWAYS TRUE" ON DROP-SHIPPING, and it
   *                   was right while the price was `trader+40%` — derived,
   *                   incapable of being missing. 035 made it configuration,
   *                   and configuration can be absent. A button that is always
   *                   lit over a price that can now be missing is exactly the
   *                   empty dialog this method exists to prevent.
   *
   *   canCrossSell  both sides → the product must have at least one active
   *                 cross-sell link in THIS ORDER'S merchant scope. On
   *                 wholesale, at least one of those targets must also carry a
   *                 cross-sell price from this merchant, or the dialog would
   *                 list products the mutation refuses.
   *
   * Cost: three queries on drop-shipping, four on wholesale, all inside the
   * cached document and all bounded by the order's own line count. Non-primary
   * lines never carry either button, so they are not consulted at all.
   */
  private async itemOfferability(
    merchantKey: bigint,
    items: readonly {
      id: bigint;
      kind: string;
      skuId: bigint;
      productId: number;
    }[],
  ): Promise<
    Map<
      bigint,
      {
        canUpsell: boolean;
        canCrossSell: boolean;
        upsellPrice: string | null;
        primaryMinPrice: string | null;
        primaryPickerPrice: string | null;
      }
    >
  > {
    const out = new Map<
      bigint,
      {
        canUpsell: boolean;
        canCrossSell: boolean;
        upsellPrice: string | null;
        primaryMinPrice: string | null;
        primaryPickerPrice: string | null;
      }
    >();
    const primaries = items.filter((i) => i.kind === 'primary');
    for (const i of items) {
      out.set(i.id, {
        canUpsell: false,
        canCrossSell: false,
        upsellPrice: null,
        primaryMinPrice: null,
        primaryPickerPrice: null,
      });
    }
    if (primaries.length === 0) return out;

    // Cross-sell is a SKU→SKU edge (036): a primary line's Cross-sell button
    // lights iff THAT line's SKU is the source of at least one active edge in
    // this order's pool. One grouped read; the same-country/pool guards are
    // structural on `sku_cross_sells` so nothing is re-checked here.
    const crossSellSources = await this.sellPrices.crossSellSources(
      merchantKey,
      primaries.map((i) => i.skuId),
    );

    // The cost basis and country of each primary SKU — up-sell's drop-shipping
    // fallback is `trader_price + the country's uplift`, so "is there a price"
    // cannot be answered without them. One query for every primary line.
    const skuRows = await this.db.productSku.findMany({
      where: { id: { in: primaries.map((i) => i.skuId) } },
      select: { id: true, traderPrice: true, countryId: true },
    });
    const priceable = skuRows
      .filter((s) => s.traderPrice !== null)
      .map((s) => ({
        id: s.id,
        traderPrice: s.traderPrice!,
        countryId: s.countryId,
      }));

    // Up-sell is asked of EVERY primary SKU, including a seller-owned wholesale one
    // with no trader price: its STORED up-sell price still counts (`priceable`
    // below is only for the primary floor, which genuinely needs a cost basis).
    const upsellPrices = await this.sellPrices.upSellMap(
      merchantKey,
      skuRows.map((s) => ({
        id: s.id,
        traderPrice: s.traderPrice,
        countryId: s.countryId,
      })),
    );

    // PRIMARY per-piece floor (043) — `cost + operation`. Drop-shipping only
    // (`primaryMap` reads the platform pricing at merchantKey 0). Same source
    // the picker seed uses; the line-edit price field is checked against it and
    // the server re-checks on write.
    // Always resolved (Services too) — its `suggested` is the picker's own price,
    // which the line table shows per line; `floor` is null off drop-shipping.
    const primaryFloors = await this.sellPrices.primaryMap(priceable, merchantKey);

    for (const i of primaries) {
      out.set(i.id, {
        canUpsell: upsellPrices.has(i.skuId),
        canCrossSell: crossSellSources.has(i.skuId),
        // The price the server would use for an up-sell of this SKU — the
        // stored platform price, else the country auto-uplift. The add dialog
        // pre-fills its editable Unit price box with this so the default action
        // is "sell at the configured price", not "type a number from scratch".
        upsellPrice: upsellPrices.get(i.skuId) ?? null,
        primaryMinPrice: primaryFloors?.get(i.skuId)?.floor ?? null,
        primaryPickerPrice: primaryFloors?.get(i.skuId)?.suggested ?? null,
      });
    }
    return out;
  }

  /**
   * The pre-billing "would-be" delivery + call-center fee for a drop-shipping
   * order — READ-ONLY, no side effects, never written anywhere.
   *
   * `Order.deliveryFee`/`callcenterFee` stay `0.00` until the terminal event
   * (`OrderApplyService.settleFinance`) snapshots them, so a live order sitting
   * in Pending/Confirmed/WFD reads as "no fee" even though the country's rate
   * is fully known today. This mirrors `OrderApplyService.resolveShipmentFees`
   * line for line (same `CountryFee` → `ProductCountryOffer` precedence) so the
   * estimate and the eventual settled number are the SAME figure — never a
   * separate calculation that could drift from it.
   */
  private async dropLiftRates(
    countryId: number,
    pinnedProfileId: number | null,
  ): Promise<LiftFeeRates | null> {
    const profiles = await this.db.profileFee.findMany({
      where: {
        OR: [
          ...(pinnedProfileId !== null ? [{ id: pinnedProfileId }] : []),
          { operation: 'dropshipping' as const, countryId },
        ],
      },
      select: { id: true, countryId: true, public: true, details: true },
    });
    const id = pickDropProfileId(profiles, countryId, pinnedProfileId);
    const row = profiles.find((p) => p.id === id);
    return row
      ? liftRatesOf(row.details as Record<string, Record<string, string>> | null)
      : null;
  }

  private async estimateShipmentFees(
    countryId: number,
    primaryProductIds: number[],
    drop?: { profileId: number; phases: DropPhases } | null,
  ): Promise<{ deliveryFee: string; callcenterFee: string }> {
    // 098 — a PRIVATE profile replaces the country legs outright; same rule as
    // OrderApplyService.resolveShipmentFees, so the estimate the operator sees
    // is the number settlement will post.
    if (drop) {
      const p = await this.db.profileFee.findUnique({
        where: { id: drop.profileId },
        select: { details: true },
      });
      const legs = profileLegs(
        p?.details as Record<string, Record<string, string>> | null,
        drop.phases,
      );
      return {
        deliveryFee: new Prisma.Decimal(legs.deliveryFee).toFixed(2),
        callcenterFee: new Prisma.Decimal(legs.callcenterFee).toFixed(2),
      };
    }
    const cf = await this.db.countryFee.findUnique({
      where: { countryId },
      select: { deliveryFee: true, callcenterFee: true },
    });
    let deliveryFee = cf?.deliveryFee ?? new Prisma.Decimal(0);
    const callcenterFee = cf?.callcenterFee ?? new Prisma.Decimal(0);

    const productIds = [...new Set(primaryProductIds)];
    if (productIds.length === 1) {
      const pco = await this.db.productCountryOffer.findUnique({
        where: { productId_countryId: { productId: productIds[0], countryId } },
        select: { deliveryFeeOverride: true },
      });
      if (pco?.deliveryFeeOverride != null)
        deliveryFee = pco.deliveryFeeOverride;
    }
    return {
      deliveryFee: deliveryFee.toFixed(2),
      callcenterFee: callcenterFee.toFixed(2),
    };
  }

  /**
   * The queue's money badge per order — what the Product column shows beside the
   * final price: the ESTIMATED profit (not delivered yet), the ACTUAL profit
   * (delivered), or the FEES owed (returned, or the merchant's fee profile has
   * Payment off so the order only ever settles fees).
   *
   * Cache  `ord:fin:{id}` per order, one MGET for the page. Invalidated by every
   *        write that drops `ord:one:{id}` (items, status, client edit). TTL 24h
   *        only bounds a missed drop / a country-fee change.
   * Cold   ONE batched read for all misses on the page (orders+lines, fee
   *        accruals, country fees, product offers) — never a query per row —
   *        then one pipeline SET. The list's own 30s cache sits on top, so a
   *        page refresh never reaches here.
   * Down   Redis unavailable → every id is a miss → straight to the DB.
   *
   * Same math as `detail()`: rollUp + settle over the row's snapshots, and the
   * live country/product delivery rate for a drop-shipping order that has not
   * been billed yet (mirrors `estimateShipmentFees`).
   */
  async finBadgesFor(
    orderIds: bigint[],
  ): Promise<Map<string, { kind: 'estimated' | 'actual' | 'fees'; amount: string } | null>> {
    type Badge = { kind: 'estimated' | 'actual' | 'fees'; amount: string } | null;
    const out = new Map<string, Badge>();
    if (orderIds.length === 0) return out;
    const finVer = await this.cache.version(ORDER_FIN_NS);
    const keys = orderIds.map((id) => orderFinKey(id));
    const hits = await this.cache.mgetStrings(keys);
    const missing: bigint[] = [];
    orderIds.forEach((id, i) => {
      const raw = hits[i];
      if (raw === null) return void missing.push(id);
      try {
        const w = JSON.parse(raw) as {
          v: number;
          b: { k: string; a: string } | null;
        };
        // Built under an older fee-profile version → rebuild.
        if (w.v !== finVer) return void missing.push(id);
        out.set(
          id.toString(),
          w.b
            ? { kind: w.b.k as 'estimated' | 'actual' | 'fees', amount: w.b.a }
            : null,
        );
      } catch {
        missing.push(id);
      }
    });
    if (missing.length === 0) return out;

    const ZERO = new Prisma.Decimal(0);
    const orders = await this.db.order.findMany({
      where: { id: { in: missing } },
      select: {
        id: true,
        type: true,
        status: true,
        countryId: true,
        feeProfileId: true,
        dropProfileId: true,
        callCenterOn: true,
        logisticOn: true,
        financeManaged: true,
        deductCost: true,

        feeFree: true,
        feePayerId: true,
        payment: true,
        epoch: true,
        primaryTotal: true,
        deliveryFee: true,
        rtoFee: true,
        callcenterFee: true,
        liftSplitBp: true,
        feesTotal: true,
        grandTotal: true,
        finalTotal: true,
        integration: { select: { feeProfileId: true } },
        items: {
          select: {
            kind: true,
            qty: true,
            unitCost: true,
            unitPrice: true,
            sku: { select: { productId: true } },
          },
        },
      },
    });

    // Accrued profile fees for the whole page: one read of the CURRENT-epoch
    // rows, kept per fee key — the delivered projection below must know which
    // keys already charged (uq_fees_event) so it never double-counts them.
    const feeRows = await this.db.orderFee.findMany({
      where: { orderId: { in: missing } },
      select: { orderId: true, epoch: true, feeKey: true, amount: true },
    });
    const epochOf = new Map(orders.map((o) => [o.id.toString(), o.epoch]));
    const accruedBy = new Map<string, Prisma.Decimal>();
    const keysBy = new Map<string, Map<string, Prisma.Decimal>>();
    for (const f of feeRows) {
      const k = f.orderId.toString();
      if (epochOf.get(k) !== f.epoch) continue;
      accruedBy.set(k, (accruedBy.get(k) ?? ZERO).add(f.amount));
      const m = keysBy.get(k) ?? new Map<string, Prisma.Decimal>();
      m.set(f.feeKey, f.amount);
      keysBy.set(k, m);
    }

    // Fee profiles of the not-yet-billed non-drop orders — the price list the
    // delivered outcome will be charged against.
    const OPEN_END = ['delivered', 'returned', 'cancelled'];
    const profileIds = [
      ...new Set(
        orders
          .filter((o) => o.feeProfileId !== null)
          .map((o) => o.feeProfileId as number),
      ),
    ];
    const profiles = profileIds.length
      ? await this.db.profileFee.findMany({
          where: { id: { in: profileIds } },
          select: { id: true, details: true, payment: true },
        })
      : [];
    // `orders.finance_managed` is a SNAPSHOT of the profile's Payment flag taken
    // at creation, so an order made while Payment was off keeps reading "off"
    // after the contract is switched on (the recalc-finance CLI exists for that
    // drift). The badge follows the profile's CURRENT flag — the contract the
    // owner sees — and falls back to the snapshot only if the profile is gone.
    const paymentBy = new Map(profiles.map((p) => [p.id, p.payment]));
    const detailsBy = new Map(
      profiles.map((p) => [
        p.id,
        p.details as Record<string, Record<string, string>> | null,
      ]),
    );
    // Same projection the view pop-up uses (fee-projection.ts).
    const projectDeliveredFees = (o: (typeof orders)[number]): Prisma.Decimal => {
      if (o.feeFree || o.feePayerId != null) return new Prisma.Decimal(0); // 122 / 130 (an agency pays)
      const qty = (kind: string) =>
        o.items.filter((i) => i.kind === kind).reduce((n, i) => n + i.qty, 0);
      return sumFeeLines(
        projectDeliveredFeeLines({
          details: detailsBy.get(o.feeProfileId as number) ?? null,
          accrued: keysBy.get(o.id.toString()) ?? new Map(),
          upsellQty: qty('up_sell'),
          crosssellQty: qty('cross_sell'),
        }),
      );
    };

    // Live rates, only for drop-shipping orders that are not billed yet.
    // A delivered COD order that is not paid yet has not snapshotted its fees
    // either (080), so it is priced live like an open one.
    const needsRate = orders.filter(
      (o) =>
        o.type === 'drop_shipping' &&
        !o.feeFree &&
        (isUnpaid(o) ||
          (o.status !== 'delivered' &&
            o.status !== 'returned' &&
            o.status !== 'cancelled')),
    );
    const countryIds = [...new Set(needsRate.map((o) => o.countryId))];
    const cfs = countryIds.length
      ? await this.db.countryFee.findMany({
          where: { countryId: { in: countryIds } },
          select: { countryId: true, deliveryFee: true, callcenterFee: true },
        })
      : [];
    const cfBy = new Map(cfs.map((c) => [c.countryId, c]));
    const productOf = (o: (typeof orders)[number]): number | null => {
      const ids = [
        ...new Set(
          o.items.filter((i) => i.kind === 'primary').map((i) => i.sku.productId),
        ),
      ];
      return ids.length === 1 ? ids[0] : null;
    };
    const offerProductIds = [
      ...new Set(needsRate.map(productOf).filter((p): p is number => p !== null)),
    ];
    const offers = offerProductIds.length
      ? await this.db.productCountryOffer.findMany({
          where: {
            productId: { in: offerProductIds },
            countryId: { in: countryIds },
          },
          select: {
            productId: true,
            countryId: true,
            deliveryFeeOverride: true,
          },
        })
      : [];
    const offerBy = new Map(
      offers.map((p) => [`${p.productId}:${p.countryId}`, p.deliveryFeeOverride]),
    );

    // Per-unit up-sell / cross-sell rates of drop-shipping orders (lift-fees.ts):
    // ONE read for the page — the dropshipping profiles of its countries plus
    // any integration-pinned one.
    const dropOrders = orders.filter(
      (o) => o.type === 'drop_shipping' && o.feeProfileId === null,
    );
    const pinnedIds = [
      ...new Set(
        dropOrders
          .map((o) => o.dropProfileId ?? o.integration?.feeProfileId)
          .filter((p): p is number => typeof p === 'number'),
      ),
    ];
    const dropProfiles = dropOrders.length
      ? await this.db.profileFee.findMany({
          where: {
            OR: [
              {
                operation: 'dropshipping',
                countryId: { in: [...new Set(dropOrders.map((o) => o.countryId))] },
              },
              ...(pinnedIds.length ? [{ id: { in: pinnedIds } }] : []),
            ],
          },
          select: { id: true, countryId: true, public: true, details: true },
        })
      : [];
    const projectedLiftFee = (o: (typeof orders)[number]): Prisma.Decimal => {
      if (o.feePayerId != null) return ZERO; // 130 — the payer's, not the merchant's
      const pid = pickDropProfileId(
        dropProfiles,
        o.countryId,
        o.dropProfileId ?? o.integration?.feeProfileId ?? null,
      );
      const row = dropProfiles.find((p) => p.id === pid);
      if (!row) return ZERO;
      const qty = (kind: string) =>
        o.items.filter((i) => i.kind === kind).reduce((n, i) => n + i.qty, 0);
      return sumLiftFeeLines(
        projectLiftFeeLines(
          liftRatesOf(row.details as Record<string, Record<string, string>> | null),
          { upsell: qty('up_sell'), crosssell: qty('cross_sell') },
        ),
      );
    };

    const entries: Array<[string, string]> = [];
    for (const o of orders) {
      // 130 — an agency pays this order's fees: the merchant-facing badge carries none.
      const payerPays = o.feePayerId != null;
      const accrued = payerPays ? ZERO : (accruedBy.get(o.id.toString()) ?? ZERO);
      const feesNow = payerPays ? ZERO : (o.feesTotal ?? accrued);
      let badge: Badge = null;

      if (o.status === 'returned') {
        // A returned order owes only its real, final fees.
        // A REFUNDED order (094) keeps the delivery + call-center legs it was
        // charged; drop-shipping holds them on the order, not in order_fees.
        const kept =
          o.payment === 'refunded' && !payerPays
            ? feesNow.add(o.deliveryFee).add(o.callcenterFee ?? ZERO)
            : feesNow;
        badge = payerPays
          ? null
          : { kind: 'fees', amount: o.rtoFee.add(kept).toFixed(2) };
      } else if (o.status === 'cancelled') {
        if (accrued.gt(0)) badge = { kind: 'fees', amount: accrued.toFixed(2) };
      } else if (o.feeProfileId !== null) {
        // Fee-profile order (logistic / call centre / full operation). The
        // profile's Payment flag decides what the widget means:
        //   Payment ON  → profit  = final price − fees
        //   Payment OFF → fees only (nothing is paid out, the merchant owes them)
        // Not delivered yet → the fees delivery WILL charge (profile
        // projection), flagged as an estimate; delivered → the real ones.
        const open = !OPEN_END.includes(o.status);
        const fees = open ? projectDeliveredFees(o) : feesNow;
        const paymentOn = paymentBy.get(o.feeProfileId) ?? o.financeManaged;
        if (paymentOn) {
          const payable = o.finalTotal ?? o.grandTotal;
          // 117 — Payment ON + Deduct cost ON: COD − fees − product cost.
          // Deduct cost OFF: COD − fees (rollUp returns 0 costs for it). The
          // order's own frozen switch decides, never the profile's current one.
          const t = rollUp(o.items as LineInput[], o.primaryTotal, o.deductCost);
          const cost = t.primaryCostTotal
            .add(t.liftCostTotal)
            .add(t.freeGiftCost);
          badge = {
            kind: open || isUnpaid(o) ? 'estimated' : 'actual',
            amount: payable.minus(fees).minus(cost).toFixed(2),
          };
        } else {
          badge = { kind: 'fees', amount: fees.toFixed(2) };
        }
      } else {
        const totals = rollUp(o.items as LineInput[], o.primaryTotal, o.deductCost);
        let deliveryFee = payerPays ? ZERO : o.deliveryFee;
        let callcenterFee = payerPays ? ZERO : (o.callcenterFee ?? ZERO);
        if (needsRate.includes(o) && !payerPays) {
          const cf = cfBy.get(o.countryId);
          deliveryFee = cf?.deliveryFee ?? ZERO;
          callcenterFee = cf?.callcenterFee ?? ZERO;
          const pid = productOf(o);
          const ov = pid === null ? null : offerBy.get(`${pid}:${o.countryId}`);
          if (ov != null) deliveryFee = ov;
          // 098: a private profile replaces the country legs outright (same
          // rule as OrderApplyService.resolveShipmentFees).
          if (o.dropProfileId) {
            const legs = profileLegs(
              dropProfiles.find((p) => p.id === o.dropProfileId)?.details as
                | Record<string, Record<string, string>>
                | null,
              phasesOf(o),
            );
            deliveryFee = new Prisma.Decimal(legs.deliveryFee);
            callcenterFee = new Prisma.Decimal(legs.callcenterFee);
          }
        }
        const s = settle({
          primaryTotal: o.primaryTotal,
          primaryCostTotal: totals.primaryCostTotal,
          deliveryFee,
          rtoFee: payerPays ? ZERO : (o.rtoFee ?? ZERO),
          callcenterFee,
          liftTotal: totals.liftTotal,
          liftCostTotal: totals.liftCostTotal,
          freeGiftCost: totals.freeGiftCost,
        });
        // Not delivered yet → the fees the delivered outcome WILL charge, not
        // just what has accrued so far (before delivery most of the profile's
        // events have not fired, so "accrued" alone overstates the profit).
        // Drop-shipping: the per-unit up/cross-sell fee. Already inside
        // `feesNow` once accrued; before delivery it is projected here.
        const hasAccruedLift = [...(keysBy.get(o.id.toString())?.keys() ?? [])].some(
          (k) => LIFT_FEE_KEYS.includes(k),
        );
        const dropLift =
          o.feeProfileId === null &&
          !o.feeFree &&
          !hasAccruedLift &&
          (o.status !== 'delivered' || isUnpaid(o))
            ? projectedLiftFee(o)
            : ZERO;
        const fees =
          o.feeProfileId !== null && !OPEN_END.includes(o.status)
            ? projectDeliveredFees(o)
            : feesNow.add(dropLift);
        badge = {
          kind:
            o.status === 'delivered' && !isUnpaid(o) ? 'actual' : 'estimated',
          amount: s.payout.minus(fees).toFixed(2),
        };
      }
      out.set(o.id.toString(), badge);
      entries.push([
        orderFinKey(o.id),
        JSON.stringify({
          v: finVer,
          b: badge ? { k: badge.kind, a: badge.amount } : null,
        }),
      ]);
    }
    await this.cache.msetEx(entries, ORDER_FIN_TTL);
    return out;
  }

  /**
   * The view pop-up's twin of the queue badge: the fees an open fee-profile
   * order will owe if delivered, line by line, plus the profile's CURRENT
   * Payment flag. One profile read; the order document supplies items and the
   * accrued rows. Same `projectDeliveredFeeLines` as `finBadgesFor`.
   */
  async estimatedFeesFor(
    order: {
      feeProfileId: number | null;
      financeManaged: boolean;
      epoch: number;
      items: Array<{ kind: string; qty: number }>;
      fees?: Array<{ feeKey: string; epoch: number; amount: Prisma.Decimal }>;
      /** 122 — free of fees: nothing is projected. */
      feeFree?: boolean;
    },
    status: string,
  ): Promise<{
    lines: Array<{ feeKey: string; label: string; amount: string }>;
    paymentOn: boolean;
  }> {
    if (order.feeProfileId === null || order.feeFree)
      return { lines: [], paymentOn: order.financeManaged };
    const profile = await this.db.profileFee.findUnique({
      where: { id: order.feeProfileId },
      select: { details: true, payment: true },
    });
    const paymentOn = profile?.payment ?? order.financeManaged;
    if (['delivered', 'returned', 'cancelled'].includes(status))
      return { lines: [], paymentOn };
    const accrued = new Map<string, Prisma.Decimal>();
    for (const f of order.fees ?? [])
      if (f.epoch === order.epoch) accrued.set(f.feeKey, f.amount);
    const qty = (kind: string) =>
      order.items.filter((i) => i.kind === kind).reduce((n, i) => n + i.qty, 0);
    const lines = projectDeliveredFeeLines({
      details: (profile?.details ?? null) as Record<
        string,
        Record<string, string>
      > | null,
      accrued,
      upsellQty: qty('up_sell'),
      crosssellQty: qty('cross_sell'),
    });
    return {
      lines: lines.map((l) => ({
        feeKey: l.feeKey,
        label: l.label,
        amount: l.amount.toFixed(2),
      })),
      paymentOn,
    };
  }

  /**
   * One order, everything the view page needs, in one document.
   *
   * The four rows of that page — products, client + calls, status + finance,
   * totals + activity — are served from this single payload plus the activity
   * feed, which reads `activity_log` directly by (entity_type, entity_id).
   */
  /**
   * Fingerprint of every version namespace the order document is built from, in
   * ONE MGET. `catalog` (products, SKUs, geo, categories), `int` (store / platform
   * names), `sellcfg` (configured prices), `orderfin` (fee profiles), `admincount`
   * (admin-edited users, i.e. the agent names on calls). A null (Redis down)
   * counts as 0 — same as `CacheService.version`.
   */
  private async orderDocDeps(): Promise<string> {
    const vs = await this.cache.mgetStrings(ORDER_DOC_DEP_NS.map((n) => `ver:${n}`));
    return vs.map((v) => v ?? '0').join('.');
  }

  async detail(viewer: Viewer, id: bigint) {
    // The document embeds data owned by OTHER sections (product titles and
    // thumbnails, geo names, store names, configured prices, fee profiles), which
    // a per-order DEL can never reach — one product sits in thousands of orders.
    // So each cached copy carries the fingerprint of the namespaces that feed it
    // and reads as a miss when any has moved (`orderDocDeps`). Per-order writes
    // still `del` the key by id exactly as before.
    const key = orderCacheKey(id);
    const load = async () => {
        const deps = await this.orderDocDeps();
        const order = await this.db.order.findFirst({
          where: { id, deletedAt: null },
          include: {
            items: {
              orderBy: [{ kind: 'asc' }, { id: 'asc' }],
              // WHAT THE LINE IS, not just which id it points at. Without this
              // the products table can only render "#4821" — the agent on the
              // phone is describing a blue case, and a row of numbers does not
              // let them confirm it. One join per order, inside the cached
              // document, so it costs nothing on a hit.
              //
              // These nested sku / product hops carry NO `deletedAt: null`
              // filter ON PURPOSE. An order is history; a product archived from
              // the catalog afterwards must still show its real name and photo
              // on the orders that sold it. `fk_items_sku` is RESTRICT so the
              // row cannot vanish under it. See the matching note on the list
              // path and leak-verify's "archived product still renders" check.
              include: {
                sku: {
                  select: {
                    skuList: { select: { code: true } },
                    varietyJson: true,
                    products: {
                      select: { titleEn: true, titleAr: true, thumbnail: true },
                    },
                  },
                },
              },
            },
            // Ordered by WHEN THE CALL HAPPENED, not when the row was written:
            // an agent logging this morning's call after lunch must not push it
            // above one that happened since. The card shows the latest attempt
            // on top, and "latest" has to mean the customer's clock.
            contacts: {
              orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
              take: 50,
            },
            fees: { orderBy: { createdAt: 'asc' } },
            cancelReason: true,
            // Tiny joins on indexed FKs, inside the SAME cached document. The
            // alternative — resolving them per request — would issue a query
            // each on every render of a page the cache exists to make free.
            city: { select: { id: true, nameEn: true, nameAr: true } },
            area: { select: { id: true, nameEn: true, nameAr: true } },
            integration: {
              select: {
                id: true,
                // Optional free-text note since 049 — NOT the connection's
                // display name. The name is the store name on the platform row
                // below; `label` is only a fallback when a merchant left the
                // note blank AND no platform row is joined.
                label: true,
                type: true,
                feeProfileId: true,
                // The clickable destination AND the display name, wherever this
                // platform keeps them. Tiny nullable joins beat denormalized
                // columns that would go stale the day a merchant moves domain
                // or renames the store.
                shopify: {
                  select: {
                    storeName: true,
                    storefrontUrl: true,
                    shopDomain: true,
                  },
                },
                easyOrder: {
                  select: {
                    storeName: true,
                    storefrontUrl: true,
                    shopDomain: true,
                  },
                },
                custom: { select: { platformName: true, platformUrl: true } },
                googleSheet: { select: { sheetName: true } },
              },
            },
          },
        });
        if (!order) throw AppException.notFound('Order not found');

        // Display glyph for the order's FROZEN currency — same code-keyed lookup
        // the list path uses, so list and detail never disagree. One indexed
        // read, inside this cached document.
        const currencyRow = await this.db.country.findFirst({
          where: {
            currencyCode: order.currencyCode,
            currencySymbol: { not: null },
          },
          select: { currencySymbol: true },
        });
        const currencySymbol =
          currencyRow?.currencySymbol ?? order.currencyCode;
        const countryRow = await this.db.country.findUnique({
          where: { id: order.countryId },
          select: { nameEn: true },
        });

        // WHO made each call. Resolved as ONE batched query over the distinct
        // agent ids on this order — never a lookup per contact row, which is
        // the N+1 that turns a 20-call order into 20 round trips. It lands
        // INSIDE the cached document, so a cache hit costs nothing at all.
        const agentIds = [
          ...new Set(
            order.contacts
              .map((c) => c.agentId)
              .filter((id): id is bigint => id != null)
              .map((id) => id.toString()),
          ),
        ];
        const agents = agentIds.length
          ? await this.db.users.findMany({
              where: { id: { in: agentIds.map((id) => BigInt(id)) } },
              select: {
                id: true,
                first_name: true,
                last_name: true,
                username: true,
              },
            })
          : [];

        // WHICH BUTTONS THE PRIMARY ROWS MAY SHOW (024).
        //
        // Computed HERE, inside the cached document, rather than per request:
        // this page is refreshed constantly by call-center agents, and two
        // extra queries per render on a hot path to decide a button's
        // visibility is exactly the cost the document cache exists to remove.
        // The 60s TTL bounds how long a just-configured price stays invisible,
        // and every order write drops the key anyway.
        const offerability = await this.itemOfferability(
          order.merchantKey,
          order.items,
        );

        // Live estimate of the Operation fee for a drop-shipping order that
        // has not settled yet — see `estimateShipmentFees`. Cheap (two
        // indexed reads) and inside the same cached document as everything
        // else on this page, so a cache hit costs nothing.
        const estimatedFees = order.feeFree
          ? { deliveryFee: '0.00', callcenterFee: '0.00' }
          : order.type === 'drop_shipping'
            ? await this.estimateShipmentFees(
                order.countryId,
                order.items
                  .filter((i) => i.kind === 'primary')
                  .map((i) => i.productId),
                order.dropProfileId
                  ? { profileId: order.dropProfileId, phases: phasesOf(order) }
                  : null,
              )
            : null;

        // Per-unit up-sell / cross-sell rates of a drop-shipping order — the
        // `dropshipping` fee profile (integration's own, else the country's).
        // Read here, inside the cached document, like the shipment estimate.
        const liftFeeRates =
          order.type === 'drop_shipping' && !order.feeFree
            ? await this.dropLiftRates(
                order.countryId,
                order.dropProfileId ?? order.integration?.feeProfileId ?? null,
              )
            : null;

        return {
          ...order,
          // 119/120 — rides in the cached doc; a profile save bumps ORDER_FIN_NS,
          // which is one of this document's dependency namespaces.
          ...OrdersService.prefixOf(
            await this.prefixMap(),
            order.feeProfileId,
            order.dropProfileId,
          ),
          currencySymbol,
          countryName: countryRow?.nameEn ?? null,
          liftFeeRates,
          estimatedDeliveryFee: estimatedFees?.deliveryFee ?? null,
          estimatedCallcenterFee: estimatedFees?.callcenterFee ?? null,
          items: order.items.map((i) => ({
            ...i,
            ...(offerability.get(i.id) ?? {
              canUpsell: false,
              canCrossSell: false,
              upsellPrice: null,
              primaryMinPrice: null,
              primaryPickerPrice: null,
            }),
            // WHO OWNS THE NUMBER (035). Drop-shipping is our stock and our
            // margin, so an operator may talk a priced line down — to the
            // country floor and no further, which `vetOverride` enforces.
            // Services is the merchant's stock and the merchant's price, and an
            // agent typing over it discounts goods the platform does not own.
            //
            // Decided here, on the server, for the same reason `canUpsell` is:
            // a dashboard that worked the rule out for itself would drift from
            // the mutation the first time either moved, and the symptom is an
            // input that accepts a number the save then refuses.
            priceEditable:
              order.merchantKey === 0n &&
              (i.kind === 'up_sell' || i.kind === 'cross_sell'),
          })),
          agentLabels: Object.fromEntries(
            agents.map((u) => [
              u.id.toString(),
              `${u.first_name} ${u.last_name}`.trim() || u.username,
            ]),
          ) as Record<string, string>,
          __deps: deps,
        };
    };
    let raw = await this.cache.getOrLoad(key, ORDER_TTL, load);
    if (raw.__deps !== (await this.orderDocDeps())) {
      await this.cache.del(key);
      raw = await this.cache.getOrLoad(key, ORDER_TTL, load);
    }
    const doc = hydrateOrderDoc(raw);

    // Scope is checked AFTER the cache read, never baked into the key: one
    // order is one document regardless of who asks, and keying it per viewer
    // would multiply the keyspace for an identical payload.
    //
    // Mirrors `scopeFor`: a non-privileged caller may open an order they own
    // as the merchant OR one assigned to them as the operator (`agentId`).
    // Without the second clause an agent could see a row in their own queue
    // and get a 403 trying to open it.
    if (viewer.agency) {
      // Not-found, never forbidden: do not reveal that the id exists.
      if (!viewer.agency.ids.some((i) => i === doc.merchantId)) {
        throw AppException.notFound('Order not found');
      }
    } else if (
      !viewer.canViewAll &&
      doc.merchantId !== viewer.id &&
      doc.agentId !== viewer.id
    ) {
      throw AppException.forbidden();
    }

    const type = doc.type as OrderType;
    const status = doc.status as OrderStatus;

    // PROJECTED profit, computed per request and never stored: before the
    // billing point nothing has moved, and a stored projection would read as
    // money the marketer is owed. The settled figures are the columns.
    // 117 — `?? true`: a document cached before the column existed deducts, as
    // every order did until then.
    const baseTotals = rollUp(
      doc.items as LineInput[],
      doc.primaryTotal,
      doc.deductCost ?? true,
    );
    const totals = applyFinalPrice(baseTotals, doc.primaryTotal, doc.finalTotal);
    // 080/094. A document cached before the column existed carries no `payment`
    // (and, before 094, the boolean `paid`); those orders were settled under the
    // old rule, so "settled" is the right answer.
    const legacy = doc as { paid?: boolean };
    const payment: 'unpaid' | 'paid' | 'refunded' =
      doc.payment ??
      ((legacy.paid ?? doc.financeSettledAt !== null) ? 'paid' : 'unpaid');
    const awaitingPayment =
      status === 'delivered' && doc.financeManaged && payment === 'unpaid';
    // Delivered but unpaid drop-shipping has snapshotted no fee yet: project it
    // with the live rate, exactly as an open order is.
    const liveFees =
      awaitingPayment && type === 'drop_shipping'
        ? {
            delivery: new Prisma.Decimal(doc.estimatedDeliveryFee ?? 0),
            callcenter: new Prisma.Decimal(doc.estimatedCallcenterFee ?? 0),
          }
        : null;
    // 130 — an agency PAYS this order's fees: the merchant-facing projection (and
    // every figure derived from it) carries none of the three operation legs.
    // The TRUE legs stay on the document (`deliveryFee` …) for staff / agency.
    const payerPays =
      (doc as { feePayerId?: unknown }).feePayerId != null;
    const projected = settle({
      primaryTotal: doc.primaryTotal,
      primaryCostTotal: totals.primaryCostTotal,
      // All three pass straight through (zeroed when a payer exists): settlement guarantees `deliveryFee` /
      // `rtoFee` are mutually exclusive (a delivered order snapshots
      // `deliveryFee` + `callcenterFee` and leaves `rtoFee` at 0; a returned
      // drop-shipping order does the reverse and leaves `callcenterFee` at 0),
      // and all are still 0 before the billing point.
      deliveryFee: payerPays
        ? new Prisma.Decimal(0)
        : (liveFees?.delivery ?? doc.deliveryFee),
      rtoFee: payerPays ? new Prisma.Decimal(0) : (doc.rtoFee ?? new Prisma.Decimal(0)),
      callcenterFee: payerPays
        ? new Prisma.Decimal(0)
        : (liveFees?.callcenter ?? doc.callcenterFee ?? new Prisma.Decimal(0)),
      liftTotal: totals.liftTotal,
      liftCostTotal: totals.liftCostTotal,
      freeGiftCost: totals.freeGiftCost,
    });

    return {
      order: doc,
      type,
      machine: machineType(type, phasesOf(doc)),
      status,
      totals,
      projected,
      /** What the status widget may offer — derived, never hardcoded in the UI. */
      nextStatuses: nextStatuses(machineType(type, phasesOf(doc)), status),
      itemsEditable: itemsEditable(status),
      canBackToPending: canGoBackToPending(machineType(type, phasesOf(doc)), status),
      // The dispatch sub-stage (logistic + wfd only; null everywhere else) and
      // the steps still open from it — same "derive server-side" contract as
      // nextStatuses.
      dispatchStage: doc.dispatchStage ?? null,
      dispatchStageLabelKey: doc.dispatchStage
        ? DISPATCH_STAGE_LABEL_KEY(doc.dispatchStage)
        : null,
      nextDispatchStages: nextDispatchStages(
        type,
        status,
        doc.dispatchStage ?? null,
      ),
      settled: doc.financeSettledAt !== null,
      payment,
      awaitingPayment,
    };
  }

  /**
   * This order's timeline — row 4 of the view page.
   *
   * RAW SQL, and not by accident: `activity_log` is RANGE-partitioned by month
   * and has no Prisma model (introspection reports partitioned tables as
   * unsupported), which is also why ActivitySink writes it with
   * `$executeRawUnsafe`. Read and write therefore speak the same dialect.
   *
   * `idx_activity_entity (entity_type, entity_id, occurred_at)` serves this as
   * an index range scan, and the partition pruning means an order opened today
   * never touches last year's rows.
   *
   * CACHE POLICY (doctrine §5.1): key `act:feed:order:{id}`, TTL 10m,
   * invalidated by `DirectActivitySink` the moment a row for this order LANDS
   * in `activity_log` (every write path ends there: buffer, Kafka consumer,
   * `recordCritical`). Invalidating at record time instead would race the
   * buffer and re-cache the pre-write feed. The 10m TTL only bounds that rare
   * race and a row inserted by hand in SQL, which no code path can see.
   *
   * The cached document is JSON, so ids are strings and the time is ISO —
   * `bigint` would make `JSON.stringify` throw and the cache would silently
   * never fill.
   */
  async activity(id: bigint, limit = 50) {
    return this.cache.getOrLoad(
      // No `limit` in the key: the sink DELs exactly this key, and the only
      // caller uses the default. A second limit would need its own invalidation.
      entityFeedKey('order', id),
      ORDER_ACTIVITY_TTL,
      async () => {
        const rows = await this.db.$queryRaw<
          Array<{
            id: bigint;
            occurredAt: Date;
            actorId: bigint | null;
            actorLabel: string | null;
            action: string;
            summary: string | null;
            diffJson: string | null;
          }>
        >`
          SELECT id, occurred_at AS occurredAt, actor_id AS actorId,
                 actor_label AS actorLabel, action, summary,
                 diff_json AS diffJson
            FROM activity_log
           WHERE entity_type = 'order' AND entity_id = ${id.toString()}
           ORDER BY occurred_at DESC, id DESC
           LIMIT ${limit}
        `;
        return rows.map((r) => ({
          id: r.id.toString(),
          occurredAt: r.occurredAt.toISOString(),
          actorId: r.actorId?.toString() ?? null,
          actorLabel: r.actorLabel,
          action: r.action,
          summary: r.summary,
          diffJson: r.diffJson,
        }));
      },
    );
  }

  /**
   * Status / dispatch / reset movements of one order, oldest first — the raw
   * material of the marketer status flow. Same table, same index range, same
   * "not cached" reasoning as `activity()`; capped so a pathological order
   * (hundreds of resets) can never return an unbounded list.
   */
  async statusFlowRows(id: bigint, limit = 200) {
    return this.db.$queryRaw<
      Array<{
        occurredAt: Date;
        actorLabel: string | null;
        action: string;
        summary: string | null;
        diffJson: string | null;
      }>
    >`
      SELECT occurred_at AS occurredAt, actor_label AS actorLabel, action,
             summary, diff_json AS diffJson
        FROM activity_log
       WHERE entity_type = 'order' AND entity_id = ${id.toString()}
         AND (action IN ('order.status_changed', 'order.reset', 'order.dispatch_changed', 'order.refunded')
              OR (action = 'order.contacted' AND summary LIKE '%(order moved to %'))
       ORDER BY occurred_at ASC, id ASC
       LIMIT ${limit}
    `;
  }

  /**
   * The cancellation picklist. Reference tier — whole table, one key, 30 days.
   * `type: 0` is the cancellation category; the same table carries the others.
   */
  async cancelReasons() {
    return this.cache.getOrLoad(REASONS_KEY, REASONS_TTL, () =>
      this.db.reason.findMany({
        where: { type: 0, active: true, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: { id: true, content: true },
      }),
    );
  }

  /**
   * "What is attached to these orders, and may they be archived at all?"
   *
   * The `order` cascade plan is childless on purpose (see cascade-plan.ts), so
   * the generic `adminArchivePreview` only ever reports "1 record". This reads
   * the children the archive KEEPS but hides — so the Delete dialog can warn
   * before the click — and names the orders it must refuse (finance settled).
   *
   * Cold path: an admin clicked Delete on a handful of ticked rows. Scoped
   * through the same visibility predicate as every other read so a caller with
   * `orders.delete` but not `orders.viewAll` still cannot probe rows outside
   * their own set. Not cached — it is a pre-action check, and stale counts here
   * would defeat the warning.
   */
  async deletePreview(viewer: Viewer, ids: bigint[]) {
    const uniq = [...new Set(ids.map((v) => v.toString()))].map((v) =>
      BigInt(v),
    );
    if (uniq.length === 0) {
      return { archivable: 0, blockers: [], links: [] };
    }

    const visible = await this.db.order.findMany({
      where: {
        AND: [this.scopeFor(viewer), { id: { in: uniq }, deletedAt: null }],
      },
      select: { id: true, financeSettledAt: true },
    });

    const blockers = visible
      .filter((o) => o.financeSettledAt !== null)
      .map((o) => ({
        id: o.id.toString(),
        reason:
          'Financially settled — archiving it would hide a paid order from the wallet ledger. Reset or cancel it first.',
      }));

    const archivableIds = visible
      .filter((o) => o.financeSettledAt === null)
      .map((o) => o.id);

    if (archivableIds.length === 0) {
      return { archivable: 0, blockers, links: [] };
    }

    const scope = { orderId: { in: archivableIds } };
    const [lines, calls, ledger, fees, stock] = await Promise.all([
      this.db.orderItem.count({ where: scope }),
      this.db.orderContact.count({ where: scope }),
      this.db.orderLedger.count({ where: scope }),
      this.db.orderFee.count({ where: scope }),
      this.db.orderStockMove.groupBy({
        by: ['skuId'],
        where: scope,
        _sum: { qty: true },
      }),
    ]);

    // `order_stock_moves.qty` is signed — negative = taken, positive = returned.
    // Net negative per SKU means the order is still holding that many units.
    const heldUnits = stock.reduce(
      (a, s) => a + Math.max(0, -(s._sum.qty ?? 0)),
      0,
    );

    const links = [
      { label: 'Product lines', count: lines },
      { label: 'Logged calls', count: calls },
      { label: 'Units still held', count: heldUnits },
      { label: 'Fee accruals', count: fees },
      { label: 'Wallet ledger entries', count: ledger },
    ].filter((l) => l.count > 0);

    return { archivable: archivableIds.length, blockers, links };
  }
}
