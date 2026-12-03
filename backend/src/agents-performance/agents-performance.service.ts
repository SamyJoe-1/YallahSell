import { mergeOrderTypes } from '../orders/order-status';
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
  LIFT_BASE_EXPR,
  LIFT_LOCAL_EXPR,
  REVENUE_BASE_EXPR,
  REVENUE_LOCAL_EXPR,
  SHIPPED_IN,
  dateColumn,
  scopeWhere,
  type ReportScope,
} from '../reports/reports.sql';
import {
  AgentPerfAgentModel,
  AgentPerfDateModel,
  AgentPerfDetailModel,
  AgentPerfPayloadModel,
} from './agents-performance.models';

const D = Prisma.Decimal;
/** The mariadb driver hands COUNT/SUM back as BigInt; GraphQL Int rejects it. */
const num = (v: unknown): number => Number(v ?? 0) || 0;
const money = (v: unknown): string =>
  new D((v ?? 0) as Prisma.Decimal.Value).toFixed(2);
const rate = (a: number, b: number): number => (b > 0 ? a / b : 0);

interface OrderDayRow {
  bucket: string;
  agent_id: unknown;
  orders: unknown;
  handled: unknown;
  confirmed: unknown;
  confirm_denom: unknown;
  delivered: unknown;
  ship_denom: unknown;
  revenue_local: unknown;
  revenue_base: unknown;
  expected_local: unknown;
  expected_base: unknown;
  expected_lift_local: unknown;
  expected_lift_base: unknown;
  sales_lift_local: unknown;
  sales_lift_base: unknown;
  hold: unknown;
  delayed_n: unknown;
  cancelled: unknown;
  returned: unknown;
}

interface ContactDayRow {
  bucket: string;
  agent_id: unknown;
  answered: unknown;
  no_answer: unknown;
}

/** One (agent, day) cell before names/currency are resolved. */
interface Cell {
  key: string;
  bucket: string;
  agentId: string;
  orders: number;
  handled: number;
  confirmed: number;
  confirmDenom: number;
  delivered: number;
  shipDenom: number;
  revenueLocal: number;
  revenueBase: number;
  expectedLocal: number;
  expectedBase: number;
  expLiftLocal: number;
  expLiftBase: number;
  salesLiftLocal: number;
  salesLiftBase: number;
  hold: number;
  delayed: number;
  cancelled: number;
  returned: number;
  answered: number;
  noAnswer: number;
}

/**
 * Reached confirmation OR beyond, any order type (a logistic order jumps
 * straight to delivery and still counts; returned counts — it passed
 * confirmation). Same definition as Insights' Expected Revenue.
 */
const EXPECTED_IN = Prisma.raw(
  `o.status IN ('confirmed','wfd','dip','delivered','returned')`,
);

/**
 * Agent performance (real data).
 *
 * ---------------------------------------------------------------------------
 * CACHE POLICY (doctrine 5.1)
 * ---------------------------------------------------------------------------
 *   agp:v{ver}:{sig}  the whole payload for one filter signature. TTL 6h — the
 *                     COMBINATORIAL tier, same reasoning as Reports/Insights:
 *                     one key per (window x date-field x markets x merchant x
 *                     product x agent x grain), unbounded, so the TTL reclaims
 *                     cold keys and freshness is the version bump.
 *   ver:agentperf     bumped beside `ver:reports` / `ver:insights` by every
 *                     order write that moves a status bucket, AND alone by
 *                     every logged contact — same two-namespace split as
 *                     Insights, for the same reason: a call logged against a
 *                     `pending` order changes this page's answer rate and
 *                     leaderboard while changing nothing on Reports.
 *
 * Two aggregate scans (orders by agent+day, contacts by agent+day), issued
 * together on a miss; every roll-up (by agent, by date, the trend) is derived
 * from the SAME merged cell set in JS, so the three views can never disagree.
 */
@Injectable()
export class AgentsPerformanceService {
  private static readonly TTL = 6 * 60 * 60;
  static readonly NS = 'agentperf';
  private readonly logger = new Logger(AgentsPerformanceService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  async agentsPerformance(
    input: ReportFilterInput,
  ): Promise<AgentPerfPayloadModel> {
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
      agencyScope: input.agencyScope,
      agentId: input.agentId ? BigInt(input.agentId) : undefined,
      productId: input.productId ? BigInt(input.productId) : undefined,
      orderTypes: mergeOrderTypes(input.type, input.types),
    };

    const sig = createHash('sha1')
      .update(
        JSON.stringify({
          f: window.from.getTime(),
          t: window.to.getTime(),
          df: input.dateField,
          cc: scope.countryIds ?? null,
          m: scope.merchantId?.toString() ?? null,
          ag: scope.agencyScope?.token ?? null,
          p: scope.productId?.toString() ?? null,
          a: scope.agentId?.toString() ?? null,
          ot: scope.orderTypes ?? null,
          g: grain,
        }),
      )
      .digest('hex');

    const ver = await this.cache.version(AgentsPerformanceService.NS);
    return this.cache.getOrLoad(`agp4:v${ver}:${sig}`, AgentsPerformanceService.TTL, () =>
      this.build(scope, grain),
    );
  }

  /** Called by the order + contact write paths. */
  async invalidate(): Promise<void> {
    await this.cache.bumpVersion(AgentsPerformanceService.NS);
  }

  // -- build ------------------------------------------------------------------

  private async build(
    scope: ReportScope,
    grain: ReportGrain,
  ): Promise<AgentPerfPayloadModel> {
    const prevScope: ReportScope = { ...scope, window: previousWindow(scope.window) };

    const [orderDays, contactDays, prevOrderDays, prevContactDays] =
      await Promise.all([
        this.queryOrderDays(scope),
        this.queryContactDays(scope),
        this.queryOrderDays(prevScope),
        this.queryContactDays(prevScope),
      ]);

    // Currency: resolved from THIS window's delivered orders, exactly as
    // Reports/Insights do, and applied to every money figure so a scorecard
    // row and the desk total above it are never in two different units.
    const { displayCurrency, displayCurrencySymbol, converted } =
      await this.resolveCurrency(scope);
    const pick = (local: number, base: number): number => (converted ? base : local);

    const cells = this.mergeCells(orderDays, contactDays);
    const prevCells = this.mergeCells(prevOrderDays, prevContactDays);

    const agentIds = [...new Set(cells.map((c) => c.agentId))];
    const people = await this.people(agentIds);

    // -- by agent --
    const byAgentMap = new Map<string, Cell[]>();
    for (const c of cells) {
      (byAgentMap.get(c.agentId) ?? byAgentMap.set(c.agentId, []).get(c.agentId)!).push(c);
    }
    const byAgent: AgentPerfAgentModel[] = [...byAgentMap.entries()]
      .map(([agentId, rows]) => {
        const t = this.sumCells(rows);
        const p = people.get(agentId);
        const name = p
          ? `${p.first_name} ${p.last_name}`.trim() || p.username
          : `#${agentId}`;
        return {
          agentId,
          name,
          username: p?.username ?? `user-${agentId}`,
          avatar: absoluteMediaUrl(p?.avatar),
          daysActive: new Set(rows.map((r) => r.bucket)).size,
          orders: t.orders,
          handled: t.handled,
          confirmed: t.confirmed,
          confirmDenom: t.confirmDenom,
          confirmRate: rate(t.confirmed, t.confirmDenom),
          delivered: t.delivered,
          deliveryDenom: t.shipDenom,
          deliveryRate: rate(t.delivered, t.shipDenom),
          answered: t.answered,
          noAnswer: t.noAnswer,
          answerRate: rate(t.answered, t.answered + t.noAnswer),
          hold: t.hold,
          delayed: t.delayed,
          cancelled: t.cancelled,
          returned: t.returned,
          expectedRevenue: money(pick(t.expectedLocal, t.expectedBase)),
          expectedLift: money(pick(t.expLiftLocal, t.expLiftBase)),
          sales: money(pick(t.revenueLocal, t.revenueBase)),
          salesLift: money(pick(t.salesLiftLocal, t.salesLiftBase)),
        };
      })
      .sort((a, b) => b.confirmed - a.confirmed);

    // -- by date (calendar day; independent of the trend's grain) --
    const byDateMap = new Map<string, Cell[]>();
    for (const c of cells) {
      (byDateMap.get(c.bucket) ?? byDateMap.set(c.bucket, []).get(c.bucket)!).push(c);
    }
    const byDate: AgentPerfDateModel[] = [...byDateMap.entries()]
      .map(([date, rows]) => {
        const t = this.sumCells(rows);
        return {
          date,
          activeAgents: new Set(rows.map((r) => r.agentId)).size,
          orders: t.orders,
          handled: t.handled,
          confirmed: t.confirmed,
          confirmDenom: t.confirmDenom,
          confirmRate: rate(t.confirmed, t.confirmDenom),
          delivered: t.delivered,
          deliveryDenom: t.shipDenom,
          deliveryRate: rate(t.delivered, t.shipDenom),
          answered: t.answered,
          noAnswer: t.noAnswer,
          answerRate: rate(t.answered, t.answered + t.noAnswer),
          hold: t.hold,
          delayed: t.delayed,
          cancelled: t.cancelled,
          returned: t.returned,
          expectedRevenue: money(pick(t.expectedLocal, t.expectedBase)),
          expectedLift: money(pick(t.expLiftLocal, t.expLiftBase)),
          sales: money(pick(t.revenueLocal, t.revenueBase)),
          salesLift: money(pick(t.salesLiftLocal, t.salesLiftBase)),
        };
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));

    // -- detail: every (agent, day) cell --
    const detail: AgentPerfDetailModel[] = cells
      .map((c) => {
        const p = people.get(c.agentId);
        const name = p
          ? `${p.first_name} ${p.last_name}`.trim() || p.username
          : `#${c.agentId}`;
        return {
          date: c.bucket,
          agentId: c.agentId,
          name,
          username: p?.username ?? `user-${c.agentId}`,
          avatar: absoluteMediaUrl(p?.avatar),
          orders: c.orders,
          handled: c.handled,
          confirmed: c.confirmed,
          confirmDenom: c.confirmDenom,
          confirmRate: rate(c.confirmed, c.confirmDenom),
          delivered: c.delivered,
          deliveryDenom: c.shipDenom,
          deliveryRate: rate(c.delivered, c.shipDenom),
          answered: c.answered,
          noAnswer: c.noAnswer,
          answerRate: rate(c.answered, c.answered + c.noAnswer),
          hold: c.hold,
          delayed: c.delayed,
          cancelled: c.cancelled,
          returned: c.returned,
          expectedRevenue: money(pick(c.expectedLocal, c.expectedBase)),
          expectedLift: money(pick(c.expLiftLocal, c.expLiftBase)),
          sales: money(pick(c.revenueLocal, c.revenueBase)),
          salesLift: money(pick(c.salesLiftLocal, c.salesLiftBase)),
        };
      })
      .sort((a, b) => (a.date < b.date ? 1 : -1));

    // -- trend, bucketed by the window's grain and gap-filled --
    const bucketOf = (c: Cell): string => grainBucketFromDay(c.bucket, grain);
    const byBucket = new Map<string, Cell[]>();
    for (const c of cells) {
      const k = bucketOf(c);
      (byBucket.get(k) ?? byBucket.set(k, []).get(k)!).push(c);
    }
    const trend = bucketGrid(scope.window, grain).map(({ key, label }) => {
      const rows = byBucket.get(key) ?? [];
      const t = this.sumCells(rows);
      return {
        key,
        label,
        activeAgents: new Set(rows.map((r) => r.agentId)).size,
        handled: t.handled,
        confirmed: t.confirmed,
        confirmDenom: t.confirmDenom,
        delivered: t.delivered,
        deliveryDenom: t.shipDenom,
        answered: t.answered,
        noAnswer: t.noAnswer,
        revenue: money(pick(t.revenueLocal, t.revenueBase)),
      };
    });

    // -- summary (current vs previous window) --
    const cur = this.sumCells(cells);
    const prev = this.sumCells(prevCells);
    const curActive = new Set(cells.map((c) => c.agentId)).size;
    const prevActive = new Set(prevCells.map((c) => c.agentId)).size;

    return {
      displayCurrency,
      displayCurrencySymbol,
      converted,
      grain,
      summary: {
        activeAgents: curActive,
        activeAgentsPrev: prevActive,
        handled: cur.handled,
        confirmed: cur.confirmed,
        confirmDenom: cur.confirmDenom,
        confirmRate: rate(cur.confirmed, cur.confirmDenom),
        confirmRatePrev: rate(prev.confirmed, prev.confirmDenom),
        delivered: cur.delivered,
        deliveryDenom: cur.shipDenom,
        deliveryRate: rate(cur.delivered, cur.shipDenom),
        deliveryRatePrev: rate(prev.delivered, prev.shipDenom),
        answered: cur.answered,
        noAnswer: cur.noAnswer,
        answerRate: rate(cur.answered, cur.answered + cur.noAnswer),
        answerRatePrev: rate(prev.answered, prev.answered + prev.noAnswer),
        revenue: money(pick(cur.revenueLocal, cur.revenueBase)),
        revenuePrev: money(pick(prev.revenueLocal, prev.revenueBase)),
        revenueLift: money(pick(cur.salesLiftLocal, cur.salesLiftBase)),
      },
      trend,
      byAgent,
      byDate,
      detail,
    };
  }

  // -- helpers ------------------------------------------------------------

  private sumCells(rows: Cell[]) {
    return rows.reduce(
      (a, c) => {
        a.orders += c.orders;
        a.handled += c.handled;
        a.confirmed += c.confirmed;
        a.confirmDenom += c.confirmDenom;
        a.delivered += c.delivered;
        a.shipDenom += c.shipDenom;
        a.revenueLocal += c.revenueLocal;
        a.revenueBase += c.revenueBase;
        a.expectedLocal += c.expectedLocal;
        a.expectedBase += c.expectedBase;
        a.expLiftLocal += c.expLiftLocal;
        a.expLiftBase += c.expLiftBase;
        a.salesLiftLocal += c.salesLiftLocal;
        a.salesLiftBase += c.salesLiftBase;
        a.hold += c.hold;
        a.delayed += c.delayed;
        a.cancelled += c.cancelled;
        a.returned += c.returned;
        a.answered += c.answered;
        a.noAnswer += c.noAnswer;
        return a;
      },
      {
        orders: 0,
        handled: 0,
        confirmed: 0,
        confirmDenom: 0,
        delivered: 0,
        shipDenom: 0,
        revenueLocal: 0,
        revenueBase: 0,
        expectedLocal: 0,
        expectedBase: 0,
        expLiftLocal: 0,
        expLiftBase: 0,
        salesLiftLocal: 0,
        salesLiftBase: 0,
        hold: 0,
        delayed: 0,
        cancelled: 0,
        returned: 0,
        answered: 0,
        noAnswer: 0,
      },
    );
  }

  /**
   * Merge the order-day and contact-day aggregates into one cell per
   * (agent, day), unioned over both key sets.
   *
   * TWO queries, not one join — exactly the reasoning in InsightsService: an
   * agent's ASSIGNED orders and an agent's LOGGED calls are different grains
   * against different tables, and a SQL join between them multiplies one by
   * the other's row count. The union means an agent who worked the phones
   * without being assigned anything (or vice versa) still gets a row.
   */
  private mergeCells(orderDays: OrderDayRow[], contactDays: ContactDayRow[]): Cell[] {
    const byKey = new Map<string, Cell>();
    const keyOf = (bucket: string, agentId: string): string => `${bucket}|${agentId}`;

    for (const r of orderDays) {
      const agentId = String(r.agent_id);
      if (!agentId || agentId === 'null') continue;
      const key = keyOf(r.bucket, agentId);
      byKey.set(key, {
        key,
        bucket: r.bucket,
        agentId,
        orders: num(r.orders),
        handled: num(r.handled),
        confirmed: num(r.confirmed),
        confirmDenom: num(r.confirm_denom),
        delivered: num(r.delivered),
        shipDenom: num(r.ship_denom),
        revenueLocal: Number(new D((r.revenue_local ?? 0) as Prisma.Decimal.Value)),
        revenueBase: Number(new D((r.revenue_base ?? 0) as Prisma.Decimal.Value)),
        expectedLocal: Number(new D((r.expected_local ?? 0) as Prisma.Decimal.Value)),
        expectedBase: Number(new D((r.expected_base ?? 0) as Prisma.Decimal.Value)),
        expLiftLocal: Number(new D((r.expected_lift_local ?? 0) as Prisma.Decimal.Value)),
        expLiftBase: Number(new D((r.expected_lift_base ?? 0) as Prisma.Decimal.Value)),
        salesLiftLocal: Number(new D((r.sales_lift_local ?? 0) as Prisma.Decimal.Value)),
        salesLiftBase: Number(new D((r.sales_lift_base ?? 0) as Prisma.Decimal.Value)),
        hold: num(r.hold),
        delayed: num(r.delayed_n),
        cancelled: num(r.cancelled),
        returned: num(r.returned),
        answered: 0,
        noAnswer: 0,
      });
    }
    for (const r of contactDays) {
      const agentId = String(r.agent_id);
      if (!agentId || agentId === 'null') continue;
      const key = keyOf(r.bucket, agentId);
      const existing = byKey.get(key);
      if (existing) {
        existing.answered = num(r.answered);
        existing.noAnswer = num(r.no_answer);
      } else {
        byKey.set(key, {
          key,
          bucket: r.bucket,
          agentId,
          orders: 0,
          handled: 0,
          confirmed: 0,
          confirmDenom: 0,
          delivered: 0,
          shipDenom: 0,
          revenueLocal: 0,
          revenueBase: 0,
          expectedLocal: 0,
          expectedBase: 0,
          expLiftLocal: 0,
          expLiftBase: 0,
          salesLiftLocal: 0,
          salesLiftBase: 0,
          hold: 0,
          delayed: 0,
          cancelled: 0,
          returned: 0,
          answered: num(r.answered),
          noAnswer: num(r.no_answer),
        });
      }
    }
    return [...byKey.values()];
  }

  private async people(
    ids: string[],
  ): Promise<
    Map<string, { first_name: string; last_name: string; username: string; avatar: string | null }>
  > {
    if (ids.length === 0) return new Map();
    const rows = await this.db.users.findMany({
      where: { id: { in: ids.map((i) => BigInt(i)) } },
      select: { id: true, first_name: true, last_name: true, username: true, avatar: true },
    });
    return new Map(rows.map((u) => [String(u.id), u]));
  }

  /** Same currency-resolution rule as Reports/Insights, from delivered orders. */
  private async resolveCurrency(
    scope: ReportScope,
  ): Promise<{ displayCurrency: string; displayCurrencySymbol: string; converted: boolean }> {
    const rows = await this.db.$queryRaw<
      Array<{
        delivered_currencies: unknown;
        all_currencies: unknown;
        any_currency: string | null;
        delivered_currency: string | null;
      }>
    >(Prisma.sql`
      SELECT
        COUNT(DISTINCT CASE WHEN o.status = 'delivered' THEN o.currency_code END) AS delivered_currencies,
        COUNT(DISTINCT o.currency_code)                                     AS all_currencies,
        MAX(o.currency_code)                                                AS any_currency,
        MAX(CASE WHEN o.status = 'delivered' THEN o.currency_code END)      AS delivered_currency
      FROM orders o
      WHERE ${scopeWhere(scope)} AND o.agent_id IS NOT NULL
    `);
    const r = rows[0];
    const deliveredCurrencies = num(r?.delivered_currencies);
    const allCurrencies = num(r?.all_currencies);
    const converted =
      deliveredCurrencies >= 2 || (deliveredCurrencies === 0 && allCurrencies >= 2);
    const displayCurrency = converted
      ? 'USD'
      : (r?.delivered_currency ?? r?.any_currency ?? 'USD');
    const displayCurrencySymbol = converted
      ? '$'
      : ((await this.currencySymbolFor(displayCurrency)) ?? displayCurrency);
    return { displayCurrency, displayCurrencySymbol, converted };
  }

  private async currencySymbolFor(code: string): Promise<string | null> {
    if (!code) return null;
    const row = await this.db.country.findFirst({
      where: { currencyCode: code, currencySymbol: { not: null } },
      select: { currencySymbol: true },
    });
    return row?.currencySymbol ?? null;
  }

  // -- queries --------------------------------------------------------------

  /** Orders grouped by their assigned agent and the calendar day (UTC). */
  private async queryOrderDays(scope: ReportScope): Promise<OrderDayRow[]> {
    const dcol = Prisma.raw(`o.\`${dateColumn(scope.dateField)}\``);
    return this.db.$queryRaw<OrderDayRow[]>(Prisma.sql`
      SELECT
        DATE_FORMAT(${dcol}, '%Y-%m-%d')                AS bucket,
        o.agent_id                                       AS agent_id,
        COUNT(*)                                         AS orders,
        SUM(o.status <> 'pending')                       AS handled,
        SUM(${DENOM_IN})                                 AS confirmed,
        SUM(${CONFIRMATION_ELIGIBLE})                    AS confirm_denom,
        SUM(o.status = 'delivered')                      AS delivered,
        SUM(${SHIPPED_IN})                                AS ship_denom,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_LOCAL_EXPR} ELSE 0 END) AS revenue_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${REVENUE_BASE_EXPR}  ELSE 0 END) AS revenue_base,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${REVENUE_LOCAL_EXPR} ELSE 0 END) AS expected_local,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${REVENUE_BASE_EXPR}  ELSE 0 END) AS expected_base,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${LIFT_LOCAL_EXPR} ELSE 0 END) AS expected_lift_local,
        SUM(CASE WHEN ${EXPECTED_IN} THEN ${LIFT_BASE_EXPR}  ELSE 0 END) AS expected_lift_base,
        SUM(CASE WHEN o.status = 'delivered' THEN ${LIFT_LOCAL_EXPR} ELSE 0 END) AS sales_lift_local,
        SUM(CASE WHEN o.status = 'delivered' THEN ${LIFT_BASE_EXPR}  ELSE 0 END) AS sales_lift_base,
        SUM(o.status IN ('pending','processing','no_answer')) AS hold,
        SUM(o.status = 'delayed')                        AS delayed_n,
        SUM(o.status IN ('cancelled','duplicated'))      AS cancelled,
        SUM(o.status = 'returned')                       AS returned
      FROM orders o
      WHERE ${scopeWhere(scope)} AND o.agent_id IS NOT NULL
      GROUP BY bucket, o.agent_id
    `);
  }

  /**
   * Contacts grouped by the LOGGING agent and calendar day.
   *
   * Scoped through the order (same as Insights): the filter bar's date type
   * names an order timestamp, and reading this as "calls on the orders this
   * window selected" is what keeps the desk board and the leaderboard summing
   * over the same population.
   */
  private async queryContactDays(scope: ReportScope): Promise<ContactDayRow[]> {
    return this.db.$queryRaw<ContactDayRow[]>(Prisma.sql`
      SELECT
        DATE_FORMAT(oc.occurred_at, '%Y-%m-%d')          AS bucket,
        oc.agent_id                                      AS agent_id,
        SUM(oc.result = 'answered')                      AS answered,
        SUM(oc.result = 'no_answer')                     AS no_answer
      FROM order_contacts oc
      JOIN orders o ON o.id = oc.order_id
      WHERE ${scopeWhere(scope)} AND oc.agent_id IS NOT NULL
      GROUP BY bucket, oc.agent_id
    `);
  }
}

/**
 * Fold a `YYYY-MM-DD` calendar-day key into the window's actual grain, using
 * the same rules as `reports.range.ts#keyOf` (week = ISO year-week, month =
 * `YYYY-MM`, year = `YYYY`) so the trend lines up with Reports/Insights on an
 * identical window.
 */
function grainBucketFromDay(day: string, grain: ReportGrain): string {
  if (grain === 'day') return day;
  const d = new Date(`${day}T00:00:00Z`);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  if (grain === 'month') return `${y}-${String(m + 1).padStart(2, '0')}`;
  if (grain === 'year') return `${y}`;
  // week — ISO year/week, Monday-first, mirrors reports.range.ts#isoWeek.
  const t = new Date(Date.UTC(y, m, d.getUTCDate()));
  const dow = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - dow + 3);
  const firstThursday = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const week =
    1 +
    Math.round(
      ((t.getTime() - firstThursday.getTime()) / 86_400_000 -
        3 +
        ((firstThursday.getUTCDay() + 6) % 7)) /
        7,
    );
  return `${t.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
