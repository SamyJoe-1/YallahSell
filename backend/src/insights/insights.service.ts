import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { absoluteMediaUrl } from '../common/public-urls';
import { ReportFilterInput } from '../reports/reports.models';
import {
  bucketGrid,
  grainFor,
  grainSql,
  parseWindowBound,
  previousWindow,
  type ReportGrain,
  type ReportWindow,
} from '../reports/reports.range';
import {
  CONFIRMATION_ELIGIBLE,
  DENOM_IN,
  REVENUE_BASE_EXPR,
  REVENUE_LOCAL_EXPR,
  SHIPPED_IN,
  dateColumn,
  scopeWhere,
  type ReportScope,
} from '../reports/reports.sql';
import {
  InsightsAgentModel,
  InsightsCallCellModel,
  InsightsPayloadModel,
  InsightsStatusGroupModel,
} from './insights.models';

const D = Prisma.Decimal;
/** The mariadb driver hands COUNT/SUM back as BigInt; GraphQL Int rejects it. */
const num = (v: unknown): number => Number(v ?? 0) || 0;
const money = (v: unknown): string =>
  new D((v ?? 0) as Prisma.Decimal.Value).toFixed(2);
const rate = (a: number, b: number): number => (b > 0 ? a / b : 0);

/** Leaderboard head. The page shows a slice; the export takes the whole list. */
const AGENT_LIMIT = 50;

/**
 * The ten `orders.status` values folded into the seven groups this page reports.
 *
 * ORDER MATTERS — it is the order the breakdown renders in, and it is the real
 * life of an order: untouched -> being worked -> parked -> dead -> moving ->
 * settled.
 *
 * `pending` is deliberately ALONE and first. It is the only group that is a
 * failure of the operation rather than an outcome of it: an order nobody has
 * called yet. Merging it into "processing" is what hides a growing backlog.
 */
export const STATUS_GROUPS: ReadonlyArray<{
  key: string;
  label: string;
  statuses: readonly string[];
}> = [
  { key: 'pending', label: 'Pending', statuses: ['pending'] },
  {
    key: 'processing',
    label: 'Processing',
    statuses: ['processing', 'confirmed'],
  },
  // `delayed` gets its own group here — same call-center parking rationale as
  // `pending` standing alone: folding it into "Processing" would hide orders
  // actively waiting on a scheduled call-back behind ones being worked right
  // now. Every OTHER Reports/Insights aggregate keeps delayed lumped with
  // processing; this widget (order status breakdown) is the one exception the
  // owner asked for, mirroring the fulfilment-mix widget's `mixDelayed`.
  { key: 'delayed', label: 'Delayed', statuses: ['delayed'] },
  { key: 'no_answer', label: 'No answer', statuses: ['no_answer'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled', 'duplicated'] },
  { key: 'in_transit', label: 'In transit', statuses: ['wfd', 'dip'] },
  { key: 'delivered', label: 'Delivered', statuses: ['delivered'] },
  { key: 'returned', label: 'Returned', statuses: ['returned'] },
];

interface CoreRow {
  orders: unknown;
  handled: unknown;
  confirmed: unknown;
  confirm_denom: unknown;
  delivered: unknown;
  returned: unknown;
  ship_denom: unknown;
  pending: unknown;
  delivered_currencies: unknown;
  all_currencies: unknown;
  any_currency: string | null;
  delivered_currency: string | null;
}

interface StatusRow {
  status: string;
  c: unknown;
}

interface TrendRow {
  bucket: string;
  orders: unknown;
  handled: unknown;
  confirmed: unknown;
  confirm_denom: unknown;
  delivered: unknown;
  returned: unknown;
  ship_denom: unknown;
  in_transit: unknown;
}

interface ContactTrendRow {
  bucket: string;
  c: unknown;
}

interface ContactRow {
  channel: string;
  result: string;
  c: unknown;
}

interface AgentOrderRow {
  agent_id: unknown;
  orders: unknown;
  handled: unknown;
  confirmed: unknown;
  confirm_denom: unknown;
  delivered: unknown;
  ship_denom: unknown;
  revenue_local: unknown;
  revenue_base: unknown;
}

interface AgentCallRow {
  agent_id: unknown;
  answered: unknown;
  no_answer: unknown;
}

interface CallCellRow {
  weekday: unknown;
  hour: unknown;
  c: unknown;
  answered: unknown;
  no_answer: unknown;
  sent: unknown;
}

/**
 * Insights & performance — the operational view (real data).
 *
 * ---------------------------------------------------------------------------
 * CACHE POLICY (doctrine 5.1)
 * ---------------------------------------------------------------------------
 *   ins:v{ver}:{sig}  the whole `insights()` payload for one filter signature.
 *                     TTL 6h — the COMBINATORIAL tier: one key per (window x
 *                     date-field x markets x merchant x product x agent x
 *                     grain), an unbounded key space, so the TTL is doing real
 *                     work reclaiming cold keys. Freshness is the version bump.
 *   ver:insights      bumped by every order write that moves a status bucket
 *                     AND by every logged contact. That second half is why this
 *                     is its OWN namespace and not `ver:reports`: a call logged
 *                     against an order that stays `pending` changes four things
 *                     on this page (the calls card, the answer rate, the
 *                     leaderboard, the heat map) and nothing at all on Reports.
 *                     Bumping `reports` for it would throw away every cached
 *                     money report for a number Reports does not display.
 *
 * Nine aggregate reads, all read-only, all issued in ONE `Promise.all` on a
 * miss. With Redis down `getOrLoad` runs the loader directly (fail fast to the
 * DB, never hang) — see the degradation rule in 5.1.
 *
 * SCOPE: the resolver decides, exactly as on Reports. A `reports.view` caller
 * filters merchants freely; a `reports.viewOwn` caller arrives with
 * `merchantId` already forced to their own id.
 */
@Injectable()
export class InsightsService {
  private static readonly TTL = 6 * 60 * 60;
  /** Product counts: the composed-document tier, invalidated by `ver:catalog`. */
  private static readonly PRODUCT_TTL = 7 * 24 * 60 * 60;
  static readonly NS = 'insights';
  private readonly logger = new Logger(InsightsService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  async insights(input: ReportFilterInput): Promise<InsightsPayloadModel> {
    const window: ReportWindow = {
      from: parseWindowBound(input.from, false),
      to: parseWindowBound(input.to, true),
    };
    if (!(window.from < window.to)) {
      window.to = new Date(window.from.getTime() + 86_400_000);
    }
    const grain: ReportGrain =
      (input.grain as ReportGrain | undefined) ?? grainFor(window);

    const scope: ReportScope = {
      window,
      dateField: input.dateField,
      countryIds:
        input.countryIds && input.countryIds.length > 0
          ? [...input.countryIds].sort((a, b) => a - b)
          : undefined,
      merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
      agentId: input.agentId ? BigInt(input.agentId) : undefined,
      productId: input.productId ? BigInt(input.productId) : undefined,
    };

    const sig = createHash('sha1')
      .update(
        JSON.stringify({
          f: window.from.getTime(),
          t: window.to.getTime(),
          df: input.dateField,
          cc: scope.countryIds ?? null,
          m: scope.merchantId?.toString() ?? null,
          p: scope.productId?.toString() ?? null,
          a: scope.agentId?.toString() ?? null,
          g: grain,
        }),
      )
      .digest('hex');

    const ver = await this.cache.version(InsightsService.NS);
    /**
     * TWO DOCUMENTS, not one, and the split is the whole point.
     *
     * The order aggregate changes on every order write and is keyed on the full
     * filter signature. The marketplace product count changes on every CATALOG
     * write and depends on almost none of that signature. Folding them into one
     * key forces a choice between two wrong answers: either a product approval
     * leaves the card stale for six hours, or a product rename throws away
     * every cached order aggregate on the platform.
     *
     * So each is cached against the namespace that actually invalidates it, and
     * they are merged here. Two Redis GETs on a warm read; still zero MySQL.
     */
    const [payload, counts] = await Promise.all([
      this.cache.getOrLoad(`ins:v${ver}:${sig}`, InsightsService.TTL, () =>
        this.build(scope, grain),
      ),
      this.marketplaceCounts(scope),
    ]);

    return { ...payload, summary: { ...payload.summary, ...counts } };
  }

  /**
   * The Marketplace card's two counts, on the CATALOG version.
   *
   * Keyed on the only two filters that can move them (markets, product) —
   * putting the window or the merchant in this key would mint a new key per
   * date range for a number that does not depend on one. TTL 7d, the composed-
   * document tier: freshness is `bumpVersion('catalog')`, which every product
   * create / edit / status change already calls.
   */
  private async marketplaceCounts(scope: ReportScope): Promise<{
    marketplaceProducts: number;
    productsTotal: number;
    myProductsCount: number | null;
  }> {
    const cver = await this.cache.version('catalog');
    const csig = createHash('sha1')
      .update(
        JSON.stringify({
          cc: scope.countryIds ?? null,
          p: scope.productId?.toString() ?? null,
          m: scope.merchantId?.toString() ?? null,
        }),
      )
      .digest('hex');
    return this.cache.getOrLoad(
      `ins:mp:v${cver}:${csig}`,
      InsightsService.PRODUCT_TTL,
      async () => {
        // A merchant caller (`reports.viewOwn`, arriving with `merchantId`
        // already forced to their own id) sees card 1 as "Products": their own
        // list, not the platform totals — those two numbers below are the
        // admin card and stay 0 on the merchant view (the frontend switches on
        // `myProductsCount` being non-null rather than on role, so the split
        // lives in one place).
        if (scope.merchantId != null) {
          const myProductsCount = await this.countMerchantOwnProducts(
            scope.merchantId,
          );
          return { marketplaceProducts: 0, productsTotal: 0, myProductsCount };
        }
        const [marketplaceProducts, productsTotal] = await Promise.all([
          this.countMarketplaceProducts(scope),
          this.countProducts(scope),
        ]);
        return { marketplaceProducts, productsTotal, myProductsCount: null };
      },
    );
  }

  /**
   * Merchant "Products" card: distinct products from the merchant's OWN
   * product list — the union of:
   *   1. marketplace products this merchant has touched via a stock move
   *      (`my_products_skus`, 059 — synced from `order_stock_moves` by
   *      `MyProductsSkusService`), and
   *   2. this merchant's own Services/wholesale SKUs (`saleType = 'wholesale'`
   *      on `ProductSku`), which may have zero stock moves yet (a brand new
   *      listing) and would otherwise be invisible on this card.
   *
   * Grouped by `productId` so it is a PRODUCT count, not a SKU count.
   */
  private async countMerchantOwnProducts(merchantId: bigint): Promise<number> {
    const [touched, own] = await Promise.all([
      this.db.myProductsSku.findMany({
        where: { merchantId },
        select: { productId: true },
        distinct: ['productId'],
      }),
      this.db.productSku.findMany({
        where: { merchantId, saleType: 'wholesale', deletedAt: null },
        select: { productId: true },
        distinct: ['productId'],
      }),
    ]);
    return new Set([
      ...touched.map((r) => r.productId),
      ...own.map((r) => r.productId),
    ]).size;
  }

  /** Called by the order + contact write paths. */
  async invalidate(): Promise<void> {
    await this.cache.bumpVersion(InsightsService.NS);
  }

  // -- build ----------------------------------------------------------------

  private async build(
    scope: ReportScope,
    grain: ReportGrain,
  ): Promise<InsightsPayloadModel> {
    const prevScope: ReportScope = {
      ...scope,
      window: previousWindow(scope.window),
    };

    const [
      core,
      prevCore,
      statuses,
      trend,
      contactsTrend,
      contacts,
      prevContacts,
      agentOrders,
      agentCalls,
      callLoad,
    ] = await Promise.all([
      this.queryCore(scope),
      this.queryCore(prevScope),
      this.queryStatusCounts(scope),
      this.queryTrend(scope, grain),
      this.queryContactsTrend(scope, grain),
      this.queryContacts(scope),
      this.queryContacts(prevScope),
      this.queryAgentOrders(scope),
      this.queryAgentCalls(scope),
      this.queryCallLoad(scope),
    ]);

    // Currency resolved ONCE from the current window and applied to every money
    // figure on the page, so a leaderboard row and the cards above it can never
    // be in two different units.
    const deliveredCurrencies = num(core.delivered_currencies);
    const allCurrencies = num(core.all_currencies);
    const converted =
      deliveredCurrencies >= 2 ||
      (deliveredCurrencies === 0 && allCurrencies >= 2);
    const displayCurrency = converted
      ? 'USD'
      : (core.delivered_currency ?? core.any_currency ?? 'USD');
    const displayCurrencySymbol = converted
      ? '$'
      : ((await this.currencySymbolFor(displayCurrency)) ?? displayCurrency);
    const pick = (local: unknown, base: unknown): string =>
      money(converted ? base : local);

    // -- cards --
    const handled = num(core.handled);
    const handledPrev = num(prevCore.handled);
    const delivered = num(core.delivered);
    const returned = num(core.returned);
    const shipDenom = num(core.ship_denom);
    const shipDenomPrev = num(prevCore.ship_denom);
    const confirmDenom = num(core.confirm_denom);

    const calls = this.foldContacts(contacts);
    const prevCalls = this.foldContacts(prevContacts);

    // -- status breakdown --
    const byStatus = new Map(statuses.map((r) => [r.status, num(r.c)]));
    const totalOrders = num(core.orders);
    const statusGroups: InsightsStatusGroupModel[] = STATUS_GROUPS.map((g) => {
      const count = g.statuses.reduce((a, s) => a + (byStatus.get(s) ?? 0), 0);
      return {
        key: g.key,
        label: g.label,
        statuses: [...g.statuses],
        count,
        share: rate(count, totalOrders),
      };
    });

    // -- trend, gap-filled against the bucket grid --
    const byBucket = new Map(trend.map((r) => [r.bucket, r]));
    const callsByBucket = new Map(contactsTrend.map((r) => [r.bucket, num(r.c)]));
    const trendOut = bucketGrid(scope.window, grain).map(({ key, label }) => {
      const r = byBucket.get(key);
      return {
        key,
        label,
        orders: num(r?.orders),
        handled: num(r?.handled),
        confirmed: num(r?.confirmed),
        confirmDenom: num(r?.confirm_denom),
        delivered: num(r?.delivered),
        returned: num(r?.returned),
        deliveryDenom: num(r?.ship_denom),
        inTransit: num(r?.in_transit),
        calls: callsByBucket.get(key) ?? 0,
      };
    });

    const agents = await this.buildAgents(agentOrders, agentCalls, pick);

    return {
      displayCurrency,
      displayCurrencySymbol,
      converted,
      grain,
      summary: {
        // Placeholders. The two product counts are cached against `ver:catalog`
        // and merged in by `insights()` — see the note on the split there.
        marketplaceProducts: 0,
        productsTotal: 0,
        handled,
        handledPrev,
        deliveryDenom: shipDenom,
        delivered,
        deliveryRate: rate(delivered, shipDenom),
        deliveryRatePrev: rate(num(prevCore.delivered), shipDenomPrev),
        returned,
        returnRate: rate(returned, shipDenom),
        returnRatePrev: rate(num(prevCore.returned), shipDenomPrev),
        calls: calls.total,
        callsPrev: prevCalls.total,
        callsPhone: calls.phone,
        callsWhatsapp: calls.whatsapp,
        callsEmail: calls.email,
        confirmDenom,
        confirmationRate: rate(num(core.confirmed), confirmDenom),
        answerRate: rate(calls.answered, calls.answered + calls.noAnswer),
        answered: calls.answered,
        noAnswer: calls.noAnswer,
        sent: calls.sent,
        pending: num(core.pending),
      },
      trend: trendOut,
      statusGroups,
      agents,
      callLoad: callLoad.map(
        (r): InsightsCallCellModel => ({
          weekday: num(r.weekday),
          hour: num(r.hour),
          calls: num(r.c),
          answered: num(r.answered),
          noAnswer: num(r.no_answer),
          sent: num(r.sent),
        }),
      ),
    };
  }

  private foldContacts(rows: ContactRow[]): {
    total: number;
    phone: number;
    whatsapp: number;
    email: number;
    answered: number;
    noAnswer: number;
    sent: number;
  } {
    const out = {
      total: 0,
      phone: 0,
      whatsapp: 0,
      email: 0,
      answered: 0,
      noAnswer: 0,
      sent: 0,
    };
    for (const r of rows) {
      const c = num(r.c);
      out.total += c;
      if (r.channel === 'phone') out.phone += c;
      else if (r.channel === 'whatsapp') out.whatsapp += c;
      else if (r.channel === 'email') out.email += c;
      if (r.result === 'answered') out.answered += c;
      else if (r.result === 'no_answer') out.noAnswer += c;
      else if (r.result === 'sent') out.sent += c;
    }
    return out;
  }

  /**
   * Merge the two per-agent aggregates into the leaderboard.
   *
   * TWO queries, not one join: an agent's CALLS and an agent's ORDERS are
   * different grains against different tables, and joining them in SQL
   * multiplies every order row by that order's contact rows — which is how a
   * leaderboard ends up reporting six deliveries for one delivered order.
   *
   * The union is taken over both key sets: an agent who worked the phones all
   * week without closing anything is exactly who a supervisor is looking for,
   * and an inner join would hide them.
   */
  private async buildAgents(
    orders: AgentOrderRow[],
    calls: AgentCallRow[],
    pick: (local: unknown, base: unknown) => string,
  ): Promise<InsightsAgentModel[]> {
    const orderBy = new Map(orders.map((r) => [String(r.agent_id), r]));
    const callBy = new Map(calls.map((r) => [String(r.agent_id), r]));
    const ids = [...new Set([...orderBy.keys(), ...callBy.keys()])].filter(
      (id) => id && id !== 'null',
    );
    if (ids.length === 0) return [];

    const people = await this.db.users.findMany({
      where: { id: { in: ids.map((i) => BigInt(i)) } },
      select: {
        id: true,
        first_name: true,
        last_name: true,
        username: true,
        avatar: true,
      },
    });
    const person = new Map(people.map((u) => [String(u.id), u]));

    return ids
      .map((id): InsightsAgentModel => {
        const o = orderBy.get(id);
        const c = callBy.get(id);
        const u = person.get(id);
        const answered = num(c?.answered);
        const noAnswer = num(c?.no_answer);
        const reachable = answered + noAnswer;
        const handled = num(o?.handled);
        const confirmed = num(o?.confirmed);
        const confirmDenom = num(o?.confirm_denom);
        const delivered = num(o?.delivered);
        const deliveryDenom = num(o?.ship_denom);
        const name = u
          ? `${u.first_name} ${u.last_name}`.trim() || u.username
          : `#${id}`;
        return {
          agentId: id,
          name,
          username: u?.username ?? `user-${id}`,
          avatar: absoluteMediaUrl(u?.avatar),
          answered,
          noAnswer,
          calls: reachable,
          answerRate: rate(answered, reachable),
          orders: num(o?.orders),
          handled,
          confirmed,
          confirmDenom,
          confirmRate: rate(confirmed, confirmDenom),
          delivered,
          deliveryDenom,
          deliveryRate: rate(delivered, deliveryDenom),
          revenue: pick(o?.revenue_local, o?.revenue_base),
        };
      })
      .sort((a, b) => b.confirmed - a.confirmed || b.calls - a.calls)
      .slice(0, AGENT_LIMIT);
  }

  // -- queries --------------------------------------------------------------

  /** Headline counts + the currency probe, in one scan. */
  private async queryCore(scope: ReportScope): Promise<CoreRow> {
    const rows = await this.db.$queryRaw<CoreRow[]>(Prisma.sql`
      SELECT
        COUNT(*)                                                        AS orders,
        SUM(o.status <> 'pending')                                      AS handled,
        SUM(${DENOM_IN})                                                AS confirmed,
        SUM(${CONFIRMATION_ELIGIBLE})                                   AS confirm_denom,
        SUM(o.status = 'delivered')                                     AS delivered,
        SUM(o.status = 'returned')                                      AS returned,
        SUM(${SHIPPED_IN})                                              AS ship_denom,
        SUM(o.status = 'pending')                                       AS pending,
        COUNT(DISTINCT CASE WHEN o.status = 'delivered' THEN o.currency_code END) AS delivered_currencies,
        COUNT(DISTINCT o.currency_code)                                 AS all_currencies,
        MAX(o.currency_code)                                            AS any_currency,
        MAX(CASE WHEN o.status = 'delivered' THEN o.currency_code END)  AS delivered_currency
      FROM orders o
      WHERE ${scopeWhere(scope)}
    `);
    return rows[0];
  }

  private async queryStatusCounts(scope: ReportScope): Promise<StatusRow[]> {
    return this.db.$queryRaw<StatusRow[]>(Prisma.sql`
      SELECT o.status AS status, COUNT(*) AS c
      FROM orders o
      WHERE ${scopeWhere(scope)}
      GROUP BY o.status
    `);
  }

  private async queryTrend(
    scope: ReportScope,
    grain: ReportGrain,
  ): Promise<TrendRow[]> {
    const dcol = Prisma.raw(`o.\`${dateColumn(scope.dateField)}\``);
    const mask = Prisma.raw(`'${grainSql(grain).format}'`);
    return this.db.$queryRaw<TrendRow[]>(Prisma.sql`
      SELECT
        DATE_FORMAT(${dcol}, ${mask})            AS bucket,
        COUNT(*)                                 AS orders,
        SUM(o.status <> 'pending')               AS handled,
        SUM(${DENOM_IN})                         AS confirmed,
        SUM(${CONFIRMATION_ELIGIBLE})            AS confirm_denom,
        SUM(o.status = 'delivered')              AS delivered,
        SUM(o.status = 'returned')               AS returned,
        SUM(${SHIPPED_IN})                       AS ship_denom,
        SUM(o.status IN ('wfd','dip'))           AS in_transit
      FROM orders o
      WHERE ${scopeWhere(scope)}
      GROUP BY bucket
    `);
  }

  /**
   * Contacts logged against the matched orders.
   *
   * Scoped through the ORDER, not through `occurred_at`: the filter bar's date
   * type names an ORDER timestamp (creation / delivered / cancelled ...), and a
   * contact has no equivalent of those. Reading it as "calls on the orders this
   * window selected" is the only definition that stays true for all six date
   * types, and it is the one that makes the calls card and the leaderboard sum
   * over the same population as the cards beside them.
   */
  private async queryContactsTrend(
    scope: ReportScope,
    grain: ReportGrain,
  ): Promise<ContactTrendRow[]> {
    const dcol = Prisma.raw(`o.\`${dateColumn(scope.dateField)}\``);
    const mask = Prisma.raw(`'${grainSql(grain).format}'`);
    return this.db.$queryRaw<ContactTrendRow[]>(Prisma.sql`
      SELECT
        DATE_FORMAT(${dcol}, ${mask}) AS bucket,
        COUNT(*)                      AS c
      FROM order_contacts oc
      JOIN orders o ON o.id = oc.order_id
      WHERE ${scopeWhere(scope)}
      GROUP BY bucket
    `);
  }

  private async queryContacts(scope: ReportScope): Promise<ContactRow[]> {
    return this.db.$queryRaw<ContactRow[]>(Prisma.sql`
      SELECT oc.channel AS channel, oc.result AS result, COUNT(*) AS c
      FROM order_contacts oc
      JOIN orders o ON o.id = oc.order_id
      WHERE ${scopeWhere(scope)}
      GROUP BY oc.channel, oc.result
    `);
  }

  private async queryAgentOrders(scope: ReportScope): Promise<AgentOrderRow[]> {
    return this.db.$queryRaw<AgentOrderRow[]>(Prisma.sql`
      SELECT
        o.agent_id                                AS agent_id,
        COUNT(*)                                  AS orders,
        SUM(o.status <> 'pending')                AS handled,
        SUM(${DENOM_IN})                          AS confirmed,
        SUM(${CONFIRMATION_ELIGIBLE})             AS confirm_denom,
        SUM(o.status = 'delivered')               AS delivered,
        SUM(${SHIPPED_IN})                        AS ship_denom,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base
      FROM orders o
      WHERE ${scopeWhere(scope)} AND o.agent_id IS NOT NULL
      GROUP BY o.agent_id
    `);
  }

  private async queryAgentCalls(scope: ReportScope): Promise<AgentCallRow[]> {
    return this.db.$queryRaw<AgentCallRow[]>(Prisma.sql`
      SELECT
        oc.agent_id                               AS agent_id,
        SUM(oc.result = 'answered')               AS answered,
        SUM(oc.result = 'no_answer')              AS no_answer
      FROM order_contacts oc
      JOIN orders o ON o.id = oc.order_id
      WHERE ${scopeWhere(scope)} AND oc.agent_id IS NOT NULL
      GROUP BY oc.agent_id
    `);
  }

  /**
   * The call-load grid. `DAYOFWEEK` is 1 = Sunday, so `- 1` lands on the 0..6
   * Sun..Sat index the page's row labels use. UTC, like every other timestamp
   * on this connection — the card says so, because a staffing roster read in
   * the wrong timezone is worse than no roster.
   */
  private async queryCallLoad(scope: ReportScope): Promise<CallCellRow[]> {
    return this.db.$queryRaw<CallCellRow[]>(Prisma.sql`
      SELECT
        DAYOFWEEK(oc.occurred_at) - 1             AS weekday,
        HOUR(oc.occurred_at)                      AS hour,
        COUNT(*)                                  AS c,
        SUM(oc.result = 'answered')               AS answered,
        SUM(oc.result = 'no_answer')              AS no_answer,
        SUM(oc.result = 'sent')                   AS sent
      FROM order_contacts oc
      JOIN orders o ON o.id = oc.order_id
      WHERE ${scopeWhere(scope)}
      GROUP BY weekday, hour
    `);
  }

  /**
   * Products live on the public marketplace.
   *
   * `status = accepted_admin AND availability = true` is the marketplace gate
   * (owner-confirmed): `availability` is the "Shown"/"Hidden" storefront
   * toggle, and it REPLACES `isDropshipping` as the second half of this rule
   * — `isDropshipping` is now a pure fulfillment-type filter dimension, not a
   * visibility gate, so a Services (wholesale) product counts here too once
   * it is accepted and shown. Matches `CatalogService.PUBLIC_PRODUCT` exactly.
   *
   * The ORDER filters do not apply to a product catalogue: a window on
   * `orders.created_at` says nothing about how many products are listed. The
   * MARKET filter does, through the per-country offer table, and is honoured;
   * a product filter narrows it to that one product. Everything else is ignored
   * on purpose, and the card is labelled "right now" rather than implying it
   * moves with the window.
   */
  private async countMarketplaceProducts(scope: ReportScope): Promise<number> {
    return this.db.product.count({
      where: {
        deletedAt: null,
        availability: true,
        status: 'accepted_admin',
        ...(scope.productId ? { id: Number(scope.productId) } : {}),
        ...(scope.countryIds
          ? { offers: { some: { countryId: { in: scope.countryIds } } } }
          : {}),
      },
    });
  }

  private async countProducts(scope: ReportScope): Promise<number> {
    return this.db.product.count({
      where: {
        deletedAt: null,
        ...(scope.productId ? { id: Number(scope.productId) } : {}),
        ...(scope.countryIds
          ? { offers: { some: { countryId: { in: scope.countryIds } } } }
          : {}),
      },
    });
  }

  /** Symbol for an ISO currency code. One indexed lookup per build (cached 6h). */
  private async currencySymbolFor(code: string): Promise<string | null> {
    if (!code) return null;
    const row = await this.db.country.findFirst({
      where: { currencyCode: code, currencySymbol: { not: null } },
      select: { currencySymbol: true },
    });
    return row?.currencySymbol ?? null;
  }
}
