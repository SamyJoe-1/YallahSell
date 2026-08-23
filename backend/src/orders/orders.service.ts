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

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { decodeCursor, encodeCursor } from '../catalog/catalog.cursor';
import {
  ORDER_COUNTS_TTL,
  ORDER_LIST_TTL,
  ORDER_TTL,
  orderCacheKey,
  orderCountsKey,
  orderListKey,
  REASONS_KEY,
  REASONS_TTL,
} from './orders.cache';
import {
  ORDER_STATUSES,
  itemsEditable,
  nextStatuses,
  canGoBackToPending,
  type OrderStatus,
  type OrderType,
} from './order-status';
import { rollUp, settle, type LineInput } from './order-money';

/** Hard ceiling on a page. Never return an unbounded list (§6). */
const MAX_PAGE = 100;
const DEFAULT_PAGE = 25;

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
function hydrateOrderDoc<
  T extends {
    id: unknown;
    merchantId: unknown;
    agentId: unknown;
    primaryTotal: unknown;
    deliveryFee: unknown;
    feesTotal: unknown;
    createdAt: unknown;
    confirmedAt: unknown;
    stockAppliedAt: unknown;
    financeSettledAt: unknown;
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
    feesTotal: dec(doc.feesTotal),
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
    contacts: doc.contacts.map((c) => ({ ...c, createdAt: date(c.createdAt) })),
    fees: doc.fees.map((f) => ({ ...f, amount: dec(f.amount) })),
  };
}

export interface OrderListFilter {
  status?: OrderStatus | null;
  type?: OrderType | null;
  countryId?: number | null;
  merchantId?: string | null;
  agentId?: string | null;
  /** Matched against `clientPhone` — the agent's search box and dupe check. */
  phone?: string | null;
  after?: string | null;
  limit?: number | null;
}

export interface Viewer {
  id: bigint;
  canViewAll: boolean;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  /**
   * The visibility predicate. One place, keyed off `viewAll` alone.
   */
  private scopeFor(viewer: Viewer): Prisma.OrderWhereInput {
    return viewer.canViewAll ? {} : { merchantId: viewer.id };
  }

  private whereFor(
    viewer: Viewer,
    f: OrderListFilter,
  ): Prisma.OrderWhereInput {
    return {
      deletedAt: null,
      ...this.scopeFor(viewer),
      ...(f.status ? { status: f.status } : {}),
      ...(f.type ? { type: f.type } : {}),
      ...(f.countryId ? { countryId: f.countryId } : {}),
      ...(f.merchantId ? { merchantId: BigInt(f.merchantId) } : {}),
      ...(f.agentId ? { agentId: BigInt(f.agentId) } : {}),
      // `startsWith`, not `contains`: a leading wildcard cannot use
      // idx_orders_phone and turns the agent's search box into a table scan.
      ...(f.phone ? { clientPhone: { startsWith: f.phone } } : {}),
    };
  }

  /**
   * Cache signature. The FILTER goes in the key; the caller's user id does NOT,
   * because that would give every agent a private cache and a 0% hit rate. What
   * does go in is the SCOPE — `all` vs the owner's id — since it genuinely
   * changes the result set.
   */
  private signature(viewer: Viewer, f: OrderListFilter): string {
    const scope = viewer.canViewAll ? 'all' : `u${viewer.id}`;
    return [
      scope,
      f.status ?? '-',
      f.type ?? '-',
      f.countryId ?? '-',
      f.merchantId ?? '-',
      f.agentId ?? '-',
      f.phone ?? '-',
      f.after ?? '-',
      f.limit ?? DEFAULT_PAGE,
    ].join(':');
  }

  async list(viewer: Viewer, f: OrderListFilter) {
    const limit = Math.min(Math.max(f.limit ?? DEFAULT_PAGE, 1), MAX_PAGE);
    const key = orderListKey(this.signature(viewer, f));

    return this.cache.getOrLoad(key, ORDER_LIST_TTL, async () => {
      const where = this.whereFor(viewer, f);

      // Keyset seek. `createdAt` DESC with `id` DESC as the tiebreaker is a
      // total order, so a page can neither skip a row nor repeat one when two
      // orders land in the same second — which at 100k/day they constantly do.
      if (f.after) {
        const c = decodeCursor(f.after);
        const at = new Date(c.v);
        if (Number.isNaN(at.getTime())) {
          throw AppException.validation('Invalid pagination cursor');
        }
        where.OR = [
          { createdAt: { lt: at } },
          { createdAt: at, id: { lt: BigInt(c.id) } },
        ];
      }

      const rows = await this.db.order.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1, // one extra: the only way to know there IS a next page
        select: {
          id: true,
          reference: true,
          type: true,
          status: true,
          countryId: true,
          currencyCode: true,
          merchantId: true,
          agentId: true,
          clientName: true,
          clientPhone: true,
          grandTotal: true,
          callAttempts: true,
          noAnswerStreak: true,
          stockManaged: true,
          financeManaged: true,
          createdAt: true,
        },
      });

      const hasNext = rows.length > limit;
      const page = hasNext ? rows.slice(0, limit) : rows;
      const last = page.at(-1);

      return {
        items: page.map((o) => ({
          ...o,
          id: o.id.toString(),
          merchantId: o.merchantId.toString(),
          agentId: o.agentId?.toString() ?? null,
          grandTotal: o.grandTotal.toString(),
          // Cached as JSON: a raw Date survives the FIRST (cache-miss) response,
          // but round-trips through Redis as a string, and the DateTime scalar
          // returns null for anything that isn't a Date — silently breaking
          // every response served from cache. Stringify here, same as the other
          // non-JSON-native fields above.
          createdAt: o.createdAt.toISOString(),
        })),
        endCursor:
          hasNext && last
            ? encodeCursor({
                v: last.createdAt.toISOString(),
                id: Number(last.id),
              })
            : null,
        hasNext,
      };
    });
  }

  /**
   * Per-status counts for the tab bar. Separate key, 5m TTL — these are the
   * expensive half of the screen and the only part that tolerates lag.
   *
   * One grouped query, not ten counts: `GROUP BY status` rides the same index
   * and costs one pass.
   */
  async counts(viewer: Viewer, f: OrderListFilter) {
    const sig = this.signature(viewer, { ...f, status: null, after: null });
    return this.cache.getOrLoad(orderCountsKey(sig), ORDER_COUNTS_TTL, async () => {
      const grouped = await this.db.order.groupBy({
        by: ['status'],
        where: this.whereFor(viewer, { ...f, status: null }),
        _count: { _all: true },
      });
      const byStatus = new Map(grouped.map((g) => [g.status, g._count._all]));
      return ORDER_STATUSES.map((s) => ({
        status: s,
        count: byStatus.get(s) ?? 0,
      }));
    });
  }

  /**
   * One order, everything the view page needs, in one document.
   *
   * The four rows of that page — products, client + calls, status + finance,
   * totals + activity — are served from this single payload plus the activity
   * feed, which reads `activity_log` directly by (entity_type, entity_id).
   */
  async detail(viewer: Viewer, id: bigint) {
    const raw = await this.cache.getOrLoad(
      orderCacheKey(id),
      ORDER_TTL,
      async () => {
        const order = await this.db.order.findFirst({
          where: { id, deletedAt: null },
          include: {
            items: { orderBy: [{ kind: 'asc' }, { id: 'asc' }] },
            contacts: { orderBy: { createdAt: 'desc' }, take: 50 },
            fees: { orderBy: { createdAt: 'asc' } },
            cancelReason: true,
          },
        });
        if (!order) throw AppException.notFound('Order not found');
        return order;
      },
    );
    const doc = hydrateOrderDoc(raw);

    // Scope is checked AFTER the cache read, never baked into the key: one
    // order is one document regardless of who asks, and keying it per viewer
    // would multiply the keyspace for an identical payload.
    if (!viewer.canViewAll && doc.merchantId !== viewer.id) {
      throw AppException.forbidden();
    }

    const type = doc.type as OrderType;
    const status = doc.status as OrderStatus;

    // PROJECTED profit, computed per request and never stored: before the
    // billing point nothing has moved, and a stored projection would read as
    // money the marketer is owed. The settled figures are the columns.
    const totals = rollUp(doc.items as LineInput[], doc.primaryTotal);
    const projected = settle({
      primaryTotal: doc.primaryTotal,
      primaryCostTotal: totals.primaryCostTotal,
      deliveryFee: doc.deliveryFee,
      liftTotal: totals.liftTotal,
      liftCostTotal: totals.liftCostTotal,
      freeGiftCost: totals.freeGiftCost,
      liftSplitBp: doc.liftSplitBp,
    });

    return {
      order: doc,
      type,
      status,
      totals,
      projected,
      /** What the status widget may offer — derived, never hardcoded in the UI. */
      nextStatuses: nextStatuses(type, status),
      itemsEditable: itemsEditable(status),
      canBackToPending: canGoBackToPending(type, status),
      settled: doc.financeSettledAt !== null,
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
   * NOT CACHED. The feed's whole job is to show what just happened, and it is
   * one bounded index range — caching it would trade the only thing it is for
   * a saving it does not need.
   */
  async activity(id: bigint, limit = 50) {
    return this.db.$queryRaw<
      Array<{
        id: bigint;
        occurredAt: Date;
        actorId: bigint | null;
        actorLabel: string | null;
        action: string;
        summary: string | null;
      }>
    >`
      SELECT id, occurred_at AS occurredAt, actor_id AS actorId,
             actor_label AS actorLabel, action, summary
        FROM activity_log
       WHERE entity_type = 'order' AND entity_id = ${id.toString()}
       ORDER BY occurred_at DESC, id DESC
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
}
