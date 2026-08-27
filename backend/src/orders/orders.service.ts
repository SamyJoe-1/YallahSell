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
import { paginate, resolveDateWindow } from '../admin/admin.util';
import { DatePreset, SortDir } from '../admin/admin.args';
import {
  ORDER_AGENTS_KEY,
  ORDER_AGENTS_TTL,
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
import { SellPriceService } from './sell-price.service';

/**
 * Whitelisted sort keys → Prisma orderBy. A raw column name never reaches
 * `orderBy`; an unknown key falls back to `createdAt`. `id` is the tiebreaker on
 * every key so a page boundary is stable when two rows share the sort value.
 */
const SORT_MAP: Record<
  string,
  (dir: 'asc' | 'desc') => Prisma.OrderOrderByWithRelationInput[]
> = {
  createdAt: (d) => [{ createdAt: d }, { id: d }],
  reference: (d) => [{ reference: d }, { id: d }],
  grandTotal: (d) => [{ grandTotal: d }, { id: d }],
  status: (d) => [{ status: d }, { id: d }],
  calls: (d) => [{ callAttempts: d }, { id: d }],
};

/**
 * Role keys whose holders may be assigned as an order's operator. Mirrors the
 * "Operations" department in the frontend's `USER_GROUPS` — kept in step by
 * hand because "who may own an order" is a business rule, not something to
 * derive from the roles table at runtime.
 */
const OPERATOR_ROLE_KEYS = [
  'operations',
  'call-center',
  'warehouse',
  'logistics',
] as const;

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

export interface OrderListFilter {
  status?: OrderStatus | null;
  /**
   * Coarse multi-status view (Processing = processing + no_answer, Shipping =
   * wfd + dip). Wins over `status` when both are set. Empty/absent = no status
   * constraint.
   */
  statuses?: OrderStatus[] | null;
  type?: OrderType | null;
  countryId?: number | null;
  merchantId?: string | null;
  agentId?: string | null;
  /** Free-text: reference / client name / (digits ⇒ national-phone prefix). */
  search?: string | null;

  // ── Shared admin-list controls (see AdminListArgs) ──
  page?: number | null;
  perPage?: number | null;
  sort?: string | null;
  dir?: SortDir | 'asc' | 'desc' | null;
  datePreset?: DatePreset | null;
  dateFrom?: string | null;
  dateTo?: string | null;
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
    private readonly sellPrices: SellPriceService,
  ) {}

  /**
   * The visibility predicate. One place, keyed off `viewAll` alone.
   */
  private scopeFor(viewer: Viewer): Prisma.OrderWhereInput {
    if (viewer.canViewAll) return {};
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

  private whereFor(
    viewer: Viewer,
    f: OrderListFilter,
  ): Prisma.OrderWhereInput {
    return {
      deletedAt: null,
      ...this.scopeFor(viewer),
      // `statuses` is the coarse view (Processing = processing + no_answer,
      // Shipping = wfd + dip) and wins over the single `status` when both
      // arrive. `status IN (…)` still rides idx_orders_queue: one range per
      // value, merged — not a scan.
      ...(f.statuses && f.statuses.length
        ? { status: { in: f.statuses } }
        : f.status
          ? { status: f.status }
          : {}),
      ...(f.type ? { type: f.type } : {}),
      ...(f.countryId ? { countryId: f.countryId } : {}),
      ...(f.merchantId ? { merchantId: BigInt(f.merchantId) } : {}),
      ...(f.agentId ? { agentId: BigInt(f.agentId) } : {}),
      ...OrdersService.searchClause(f.search),
      ...OrdersService.dateClause(f.datePreset, f.dateFrom, f.dateTo),
    };
  }

  /**
   * The free-text box. Digits are treated as a phone: reduced to the national
   * part (agents paste "+966 50 123 4567" and the column holds "501234567") and
   * matched as a PREFIX, which is the only shape idx_orders_phone can serve. A
   * non-numeric term matches the reference or the client name.
   */
  private static searchClause(term?: string | null): Prisma.OrderWhereInput {
    const q = term?.trim();
    if (!q) return {};
    if (/^[\d +()-]+$/.test(q)) {
      const nat = OrdersService.nationalDigits(q);
      return nat ? { clientPhone: { startsWith: nat } } : {};
    }
    return {
      OR: [
        { reference: { contains: q } },
        { clientName: { contains: q } },
      ],
    };
  }

  /** The shared date-window control, applied to `created_at`. */
  private static dateClause(
    preset?: DatePreset | null,
    from?: string | null,
    to?: string | null,
  ): Prisma.OrderWhereInput {
    const w = resolveDateWindow(
      preset ?? DatePreset.all,
      from ?? undefined,
      to ?? undefined,
    );
    if (!w.gte && !w.lt) return {};
    return { createdAt: { ...(w.gte ? { gte: w.gte } : {}), ...(w.lt ? { lt: w.lt } : {}) } };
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
    for (const code of ['966', '971', '974', '973', '965', '968', '964', '962', '218']) {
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
    const scope = viewer.canViewAll ? 'all' : `u${viewer.id}`;
    return [
      scope,
      // One slot for "which statuses": the sorted group, else the single
      // status, else nothing. Sorted so ['wfd','dip'] and ['dip','wfd'] share
      // a key.
      f.statuses && f.statuses.length
        ? [...f.statuses].sort().join('+')
        : (f.status ?? '-'),
      f.type ?? '-',
      f.countryId ?? '-',
      f.merchantId ?? '-',
      f.agentId ?? '-',
      f.search?.trim() || '-',
      `p${f.page ?? 1}`,
      `n${f.perPage ?? 25}`,
      `${f.sort ?? 'createdAt'}.${f.dir ?? 'desc'}`,
      `${f.datePreset ?? 'all'}.${f.dateFrom ?? ''}.${f.dateTo ?? ''}`,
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
  async list(viewer: Viewer, f: OrderListFilter) {
    const key = orderListKey(this.signature(viewer, f));

    return this.cache.getOrLoad(key, ORDER_LIST_TTL, async () => {
      const where = this.whereFor(viewer, f);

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

      return {
        rows: rows.map((o) => ({
          ...o,
          id: o.id.toString(),
          merchantId: o.merchantId.toString(),
          agentId: o.agentId?.toString() ?? null,
          grandTotal: o.grandTotal.toString(),
          // JSON round-trips through Redis: a Date becomes a string and the
          // DateTime scalar then returns null for every cache hit. Stringify
          // here so the miss and the hit are identical.
          createdAt: o.createdAt.toISOString(),
        })),
        pageInfo: info,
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
    // The counts are the WHOLE scoped set broken down by status — every bucket,
    // regardless of which view or page is open. Everything that only shapes the
    // LIST (the status filter itself, pagination, sort, the date window) is
    // stripped from both the key and the query so they cannot disagree.
    const listOnly: OrderListFilter = {
      ...f,
      status: null,
      statuses: null,
      page: null,
      perPage: null,
      sort: null,
      dir: null,
      datePreset: null,
      dateFrom: null,
      dateTo: null,
    };
    const sig = this.signature(viewer, listOnly);
    return this.cache.getOrLoad(orderCountsKey(sig), ORDER_COUNTS_TTL, async () => {
      const grouped = await this.db.order.groupBy({
        by: ['status'],
        where: this.whereFor(viewer, listOnly),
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
   * Staff who may be set as an order's operator — the Assign dialog's picker,
   * and the allow-list `assign()` validates a target id against.
   *
   * "Operational" roles only: an order handed to a finance clerk or a merchant
   * is a misfiled order. The set mirrors the "Operations" sidebar department
   * (`USER_GROUPS`) so the two never drift. Cached as one 24h identity-tier
   * document (see ORDER_AGENTS_KEY).
   */
  async agentOptions(): Promise<Array<{ id: string; label: string }>> {
    return this.cache.getOrLoad(ORDER_AGENTS_KEY, ORDER_AGENTS_TTL, async () => {
      const rows = await this.db.users.findMany({
        where: {
          deleted_at: null,
          status: 'active',
          user_roles: {
            some: { roles: { key: { in: [...OPERATOR_ROLE_KEYS] } } },
          },
        },
        select: { id: true, first_name: true, last_name: true, username: true },
        orderBy: [{ first_name: 'asc' }, { username: 'asc' }],
        take: 500,
      });
      return rows.map((u) => ({
        id: u.id.toString(),
        label: `${u.first_name} ${u.last_name}`.trim() || u.username,
      }));
    });
  }

  /** True iff `agentId` is one of the assignable operators. */
  async isAssignableAgent(agentId: bigint): Promise<boolean> {
    const options = await this.agentOptions();
    return options.some((o) => o.id === agentId.toString());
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
   *   canUpsell     drop-shipping → ALWAYS true. The price is trader+40%,
   *                 derived, and cannot be missing.
   *                 wholesale → only when this merchant has set an up-sell
   *                 price for THIS SKU.
   *
   *   canCrossSell  both sides → the product must have at least one active
   *                 cross-sell link in THIS ORDER'S merchant scope. On
   *                 wholesale, at least one of those targets must also carry a
   *                 cross-sell price from this merchant, or the dialog would
   *                 list products the mutation refuses.
   *
   * Cost: ONE query on drop-shipping, three on wholesale, all inside the
   * cached document. Non-primary lines never carry either button, so they are
   * not consulted at all.
   */
  private async itemOfferability(
    merchantKey: bigint,
    items: readonly { id: bigint; kind: string; skuId: bigint; productId: number }[],
  ): Promise<Map<bigint, { canUpsell: boolean; canCrossSell: boolean }>> {
    const out = new Map<bigint, { canUpsell: boolean; canCrossSell: boolean }>();
    const primaries = items.filter((i) => i.kind === 'primary');
    for (const i of items) {
      out.set(i.id, { canUpsell: false, canCrossSell: false });
    }
    if (primaries.length === 0) return out;

    const wholesale = merchantKey !== 0n;
    const productIds = [...new Set(primaries.map((i) => i.productId))];

    const links = await this.db.productLink.findMany({
      where: {
        type: 'cross_sell',
        active: true,
        deletedAt: null,
        merchantKey,
        sourceProductId: { in: productIds },
      },
      select: { sourceProductId: true, targetProductId: true },
    });

    // On wholesale, a link whose target this merchant has never priced is not
    // an offer — the picker drops it and addItem refuses it, so it must not
    // light the button either.
    let usable = links;
    if (wholesale && links.length > 0) {
      const priced = await this.sellPrices.pricedProductIds(
        merchantKey,
        [...new Set(links.map((l) => l.targetProductId))],
        'cross_sell',
      );
      usable = links.filter((l) => priced.has(l.targetProductId));
    }
    const hasCrossSell = new Set(
      usable
        .map((l) => l.sourceProductId)
        .filter((id): id is number => id != null),
    );

    const upsellPrices = wholesale
      ? await this.sellPrices.wholesalePriceMap(
          merchantKey,
          primaries.map((i) => i.skuId),
          'up_sell',
        )
      : null;

    for (const i of primaries) {
      out.set(i.id, {
        canUpsell: upsellPrices === null ? true : upsellPrices.has(i.skuId),
        canCrossSell: hasCrossSell.has(i.productId),
      });
    }
    return out;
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
            items: {
              orderBy: [{ kind: 'asc' }, { id: 'asc' }],
              // WHAT THE LINE IS, not just which id it points at. Without this
              // the products table can only render "#4821" — the agent on the
              // phone is describing a blue case, and a row of numbers does not
              // let them confirm it. One join per order, inside the cached
              // document, so it costs nothing on a hit.
              include: {
                sku: {
                  select: {
                    code: true,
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
            contacts: { orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }], take: 50 },
            fees: { orderBy: { createdAt: 'asc' } },
            cancelReason: true,
            // Three tiny joins on indexed FKs, inside the SAME cached document.
            // The alternative — resolving them per request — would issue three
            // queries on every render of a page the cache exists to make free.
            city: { select: { id: true, nameEn: true, nameAr: true } },
            area: { select: { id: true, nameEn: true, nameAr: true } },
            integration: {
              select: {
                id: true,
                label: true,
                type: true,
                // The clickable destination, wherever this platform keeps it.
                // Three tiny nullable joins beat one denormalized url column
                // that would go stale the day a merchant moves domain.
                shopify: { select: { storefrontUrl: true, shopDomain: true } },
                easyOrder: { select: { storefrontUrl: true, shopDomain: true } },
                custom: { select: { platformUrl: true } },
              },
            },
          },
        });
        if (!order) throw AppException.notFound('Order not found');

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
              select: { id: true, first_name: true, last_name: true, username: true },
            })
          : [];

        // WHICH BUTTONS THE PRIMARY ROWS MAY SHOW (024).
        //
        // Computed HERE, inside the cached document, rather than per request:
        // this page is refreshed constantly by call-centre agents, and two
        // extra queries per render on a hot path to decide a button's
        // visibility is exactly the cost the document cache exists to remove.
        // The 60s TTL bounds how long a just-configured price stays invisible,
        // and every order write drops the key anyway.
        const offerability = await this.itemOfferability(
          order.merchantKey,
          order.items,
        );

        return {
          ...order,
          items: order.items.map((i) => ({
            ...i,
            ...(offerability.get(i.id) ?? {
              canUpsell: false,
              canCrossSell: false,
            }),
          })),
          agentLabels: Object.fromEntries(
            agents.map((u) => [
              u.id.toString(),
              `${u.first_name} ${u.last_name}`.trim() || u.username,
            ]),
          ) as Record<string, string>,
        };
      },
    );
    const doc = hydrateOrderDoc(raw);

    // Scope is checked AFTER the cache read, never baked into the key: one
    // order is one document regardless of who asks, and keying it per viewer
    // would multiply the keyspace for an identical payload.
    //
    // Mirrors `scopeFor`: a non-privileged caller may open an order they own
    // as the merchant OR one assigned to them as the operator (`agentId`).
    // Without the second clause an agent could see a row in their own queue
    // and get a 403 trying to open it.
    if (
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
