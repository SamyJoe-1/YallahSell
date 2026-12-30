import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AGENT_PERF_CACHE_NS, REPORTS_CACHE_NS } from '../orders/orders.cache';
import type { OrderDateField } from '../orders/orders.service';
import {
  CONFIRMATION_ELIGIBLE,
  DENOM_IN,
  SHIPPED_IN,
} from '../reports/reports.sql';
import { DatePreset } from './admin.args';
import { resolveDateWindow } from './admin.util';
import { InHouseMerchantsService } from '../settings/in-house-merchants.service';

/** Counts only — the Merchants page derives the pace and the percentages. */
export interface MerchantStats {
  merchantId: string;
  orders48h: number;
  orders30d: number;
  /** Orders in the rate window: 30 days, or all of them in all-time mode. */
  orders: number;
  confirmDenom: number;
  confirmed: number;
  cancelled: number;
  shipDenom: number;
  delivered: number;
  returned: number;
  /** The default column on the Agents page. Agents only. */
  ordersToday?: number;
  callsToday?: number;
  /** Phone calls the agent logged: last 48h, 30 days, rate window. Agents only. */
  calls48h?: number;
  calls30d?: number;
  calls?: number;
  /** Agents on a page: orders they phoned today (or see `StatsWindow`). */
  worked?: number;
  /** Assigned orders still open that they have not phoned. */
  waiting?: number;
  /** The same two for Cold Orders (the company's own accounts' orders). */
  coldWorked?: number;
  coldWaiting?: number;
}

interface CallRow {
  agent_id: bigint;
  callsToday: unknown;
  calls48h: unknown;
  calls30d: unknown;
  calls: unknown;
}

interface Row {
  merchant_id: bigint;
  ordersToday?: unknown;
  orders48h: unknown;
  orders30d: unknown;
  orders: unknown;
  confirm_denom: unknown;
  confirmed: unknown;
  cancelled: unknown;
  ship_denom: unknown;
  delivered: unknown;
  returned: unknown;
}

const HOUR = 3_600_000;

/**
 * Whose orders are counted. A merchant's are dated by creation; an agent's by
 * when they were assigned (`agent_id` holds the current assignee only). Both
 * column names are constants, never input. `merchantId` in a row is then the
 * agent's id.
 */
export type StatsOwner = 'merchant' | 'agent';
const OWNER = {
  merchant: {
    tag: 'mst',
    id: Prisma.raw('o.merchant_id'),
    at: Prisma.raw('o.created_at'),
  },
  agent: {
    tag: 'ast',
    id: Prisma.raw('o.agent_id'),
    at: Prisma.raw('o.assigned_at'),
  },
} as const;

interface Range {
  gte?: Date;
  lt?: Date;
}

/** The Agents page's date filter: the Orders page's window and date type. */
export interface StatsWindow extends Range {
  field: OrderDateField;
}

/** Date type → column. `calls` is not a column: it is the calls themselves. */
const DATE_COLUMN: Record<Exclude<OrderDateField, 'calls'>, Prisma.Sql> = {
  created: Prisma.raw('o.created_at'),
  updated: Prisma.raw('o.updated_at'),
  confirmed: Prisma.raw('o.confirmed_at'),
  assigned: Prisma.raw('o.assigned_at'),
  delivered: Prisma.raw('o.delivered_at'),
  cancelled: Prisma.raw('o.cancelled_at'),
};

/** `AND col >= … AND col < …`, or nothing for an open range. */
const within = (col: Prisma.Sql, r: Range): Prisma.Sql =>
  Prisma.sql`${r.gte ? Prisma.sql`AND ${col} >= ${r.gte}` : Prisma.empty} ${
    r.lt ? Prisma.sql`AND ${col} < ${r.lt}` : Prisma.empty
  }`;

const CALLED_AT = Prisma.raw('c.occurred_at');
const calledBy = (
  agent: Prisma.Sql,
  when: Range,
): Prisma.Sql => Prisma.sql`EXISTS (
  SELECT 1 FROM order_contacts c
  WHERE c.order_id = o.id AND c.channel = 'phone'
    AND c.agent_id = ${agent} ${within(CALLED_AT, when)}
)`;
const OPEN = Prisma.sql`o.status IN ('pending','processing','no_answer')`;

/**
 * The two order sets behind an agent's "!", as conditions on `o`. "Called" is a
 * phone call this agent logged inside `calls`.
 *   worked  — they called it, and `worked` holds.
 *   waiting — assigned to them, `waiting` holds, and they did not call it.
 */
interface Task {
  calls: Range;
  worked: (agent: Prisma.Sql) => Prisma.Sql;
  waiting: Prisma.Sql;
}

function taskOf(w: StatsWindow | null): Task {
  const none = () => Prisma.empty;
  if (!w) {
    const today = resolveDateWindow(DatePreset.today).gte;
    return {
      calls: { gte: today },
      worked: none,
      waiting: Prisma.sql`AND ${OPEN}`,
    };
  }
  if (w.field === 'calls') {
    // The day's own to-do list: theirs before it ended and still open at that
    // point, even if it was confirmed or cancelled since. Not kept in history:
    // who held an order before a reassignment, and when one became `delayed`
    // or `duplicated` (those count as closed).
    return {
      calls: { gte: w.gte, lt: w.lt },
      worked: none,
      waiting: w.lt
        ? Prisma.sql`AND COALESCE(o.assigned_at, o.created_at) < ${w.lt}
            AND (${OPEN} OR COALESCE(o.confirmed_at, o.cancelled_at) >= ${w.lt})`
        : Prisma.sql`AND ${OPEN}`,
    };
  }
  // Any other date picks the orders; a call at any time then counts.
  const picked = within(DATE_COLUMN[w.field], w);
  return {
    calls: {},
    worked: (agent) => Prisma.sql`AND o.agent_id = ${agent} ${picked}`,
    waiting: Prisma.sql`AND ${OPEN} ${picked}`,
  };
}

const windowKey = (w: StatsWindow): string =>
  `${w.field}:${w.gte?.getTime() ?? ''}-${w.lt?.getTime() ?? ''}`;

const NO_FIGURES = {
  orders: 0,
  confirmDenom: 0,
  confirmed: 0,
  cancelled: 0,
  shipDenom: 0,
  delivered: 0,
  returned: 0,
  calls: 0,
};
type Figures = typeof NO_FIGURES &
  Pick<MerchantStats, 'worked' | 'waiting' | 'coldWorked' | 'coldWaiting'>;

/** The rate populations, shared by the recent and the date-filtered figures. */
const FIGURES = Prisma.sql`
        COUNT(*)                                   AS orders,
        SUM(${CONFIRMATION_ELIGIBLE})              AS confirm_denom,
        SUM(${DENOM_IN})                           AS confirmed,
        SUM(o.status IN ('cancelled','duplicated')) AS cancelled,
        SUM(${SHIPPED_IN})                         AS ship_denom,
        SUM(o.status = 'delivered')                AS delivered,
        SUM(o.status = 'returned')                 AS returned`;

interface DayCounts {
  worked: Map<string, number>;
  waiting: Map<string, number>;
  coldWorked: Map<string, number>;
  coldWaiting: Map<string, number>;
}

const dailyOf = (daily: DayCounts | null, id: string) => ({
  worked: daily?.worked.get(id) ?? 0,
  waiting: daily?.waiting.get(id) ?? 0,
  coldWorked: daily?.coldWorked.get(id) ?? 0,
  coldWaiting: daily?.coldWaiting.get(id) ?? 0,
});

const figuresOf = (r?: Row) => ({
  orders: Number(r?.orders ?? 0),
  confirmDenom: Number(r?.confirm_denom ?? 0),
  confirmed: Number(r?.confirmed ?? 0),
  cancelled: Number(r?.cancelled ?? 0),
  shipDenom: Number(r?.ship_denom ?? 0),
  delivered: Number(r?.delivered ?? 0),
  returned: Number(r?.returned ?? 0),
});

/**
 * Per-merchant order activity for the Merchants page: a rolling 48h and the last
 * 30 calendar days, by creation date. The rate populations are the Insights merchant table's, so
 * the two screens agree.
 *
 * CACHE: key = reports namespace version (bumped by order writes) + the current
 * hour (the windows are clock-derived, so they move hourly) + all-time or not +
 * the page's ids.
 * TTL 1h. Lives under `rpt:`, so "clear reports cache" reaches it.
 */
@Injectable()
export class AdminMerchantStatsService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly inHouse: InHouseMerchantsService,
  ) {}

  /** Condition "`o` is a cold order": never true while no account is listed. */
  private async coldOrder(): Promise<Prisma.Sql> {
    const ids = await this.inHouse.ids();
    return ids.length
      ? Prisma.sql`o.merchant_id IN (${Prisma.join(ids)})`
      : Prisma.sql`FALSE`;
  }

  async stats(
    ids: string[],
    allTime = false,
    by: StatsOwner = 'merchant',
  ): Promise<MerchantStats[]> {
    const wanted = [...new Set(ids)].sort();
    if (wanted.length === 0) return [];
    const hour = Math.floor(Date.now() / HOUR);
    const version = await this.version(by);
    const digest = createHash('sha1')
      .update(wanted.join(','))
      .digest('base64url')
      .slice(0, 22);

    return this.cache.getOrLoad(
      `rpt:v${version}:${OWNER[by].tag}:${hour}:${allTime ? 'ever:' : ''}${digest}`,
      3600,
      () => this.load(wanted, hour * HOUR, allTime, by),
    );
  }

  /**
   * Every merchant with an order in the window, for what one page cannot answer:
   * the Idle filter and sorting by activity. One aggregate, cached like `stats`.
   */
  async all(
    allTime = false,
    by: StatsOwner = 'merchant',
  ): Promise<MerchantStats[]> {
    const hour = Math.floor(Date.now() / HOUR);
    const version = await this.version(by);
    const key = `rpt:v${version}:${OWNER[by].tag}:${hour}:${allTime ? 'ever:' : ''}all`;
    return this.cache.getOrLoad(key, 3600, () =>
      this.load(null, hour * HOUR, allTime, by),
    );
  }

  /**
   * Agents' figures under the page's date filter: `orders`, the rates, `calls`
   * and worked / waiting follow the window; the rolling counts stay as they are.
   * Date type "calls" credits an order to whoever phoned it, the others to its
   * assignee. `ids` = null → every agent with an order (no worked / waiting).
   * CACHE: as `stats`, plus the window. TTL 1h.
   */
  async agentsInWindow(
    ids: string[] | null,
    w: StatsWindow,
  ): Promise<MerchantStats[]> {
    const wanted = ids && [...new Set(ids)].sort();
    if (wanted?.length === 0) return [];
    const version = await this.version('agent');
    const digest = wanted
      ? createHash('sha1')
          .update(wanted.join(','))
          .digest('base64url')
          .slice(0, 22)
      : 'all';
    const [recent, dated] = await Promise.all([
      wanted ? this.stats(wanted, false, 'agent') : this.all(false, 'agent'),
      this.cache.getOrLoad(
        `rpt:v${version}:ast:win:${windowKey(w)}:${digest}`,
        3600,
        () => this.loadWindow(wanted, w),
      ),
    ]);
    const base = new Map(recent.map((s) => [s.merchantId, s]));
    const every = wanted ?? [
      ...new Set([...base.keys(), ...Object.keys(dated)]),
    ];
    return every.map((id) => ({
      merchantId: id,
      orders48h: 0,
      orders30d: 0,
      ...base.get(id),
      ...(dated[id] ?? NO_FIGURES),
    }));
  }

  /** Plain object, not a Map: it is stored in Redis as JSON. */
  private async loadWindow(
    ids: string[] | null,
    w: StatsWindow,
  ): Promise<Record<string, Figures>> {
    const mine = (col: Prisma.Sql) =>
      ids
        ? Prisma.sql`${col} IN (${Prisma.join(ids.map((i) => BigInt(i)))})`
        : Prisma.sql`${col} IS NOT NULL`;
    const caller = Prisma.raw('c.agent_id');
    const holder = Prisma.raw('o.agent_id');
    const byCall = w.field === 'calls';
    const picked =
      w.field === 'calls' ? Prisma.empty : within(DATE_COLUMN[w.field], w);

    const rows = await this.db.$queryRaw<Row[]>(
      byCall
        ? Prisma.sql`
      SELECT p.agent_id AS merchant_id, ${FIGURES}
      FROM (
        SELECT DISTINCT c.agent_id, c.order_id
        FROM order_contacts c
        WHERE c.channel = 'phone' AND ${mine(caller)} ${within(CALLED_AT, w)}
      ) p
      JOIN orders o ON o.id = p.order_id AND o.deleted_at IS NULL
      GROUP BY p.agent_id`
        : Prisma.sql`
      SELECT o.agent_id AS merchant_id, ${FIGURES}
      FROM orders o
      WHERE o.deleted_at IS NULL AND ${mine(holder)} ${picked}
      GROUP BY o.agent_id`,
    );
    const calls = await this.db.$queryRaw<
      Array<{ agent_id: bigint; calls: unknown }>
    >(Prisma.sql`
      SELECT c.agent_id AS agent_id, COUNT(*) AS calls
      FROM order_contacts c
      JOIN orders o ON o.id = c.order_id AND o.deleted_at IS NULL
      WHERE c.channel = 'phone' AND ${mine(caller)}
        ${byCall ? within(CALLED_AT, w) : Prisma.sql`AND o.agent_id = c.agent_id ${picked}`}
      GROUP BY c.agent_id
    `);
    const daily = ids ? await this.dayCounts(ids, w) : null;

    const found = new Map(rows.map((r) => [String(r.merchant_id), r]));
    const called = new Map(calls.map((c) => [String(c.agent_id), c.calls]));
    const every = ids ?? [...new Set([...found.keys(), ...called.keys()])];
    return Object.fromEntries(
      every.map((id) => [
        id,
        {
          ...figuresOf(found.get(id)),
          calls: Number(called.get(id) ?? 0),
          ...(daily && dailyOf(daily, id)),
        },
      ]),
    );
  }

  /** A logged call bumps only the agent-performance namespace, not reports. */
  private async version(by: StatsOwner): Promise<string> {
    const reports = await this.cache.version(REPORTS_CACHE_NS);
    if (by !== 'agent') return String(reports);
    return `${reports}.${await this.cache.version(AGENT_PERF_CACHE_NS)}`;
  }

  /** Changes whenever the numbers can, for callers that cache what they derive. */
  async stamp(by: StatsOwner = 'merchant'): Promise<string> {
    const version = await this.version(by);
    return `${version}:${Math.floor(Date.now() / HOUR)}`;
  }

  /**
   * `ids` = null → every merchant who has orders in the window.
   * `allTime` lifts the 30-day bound; the 48h count is the same either way.
   */
  private async load(
    ids: string[] | null,
    now: number,
    allTime: boolean,
    by: StatsOwner,
  ): Promise<MerchantStats[]> {
    // The same "today" as `taskOf`; the hourly cache key moves it at midnight.
    const today = resolveDateWindow(
      DatePreset.today,
      undefined,
      undefined,
      new Date(now),
    ).gte!;
    const since48h = new Date(now - 48 * HOUR);
    // The same calendar days as the Analytics page's "Last 30 days" (UTC: today
    // and the 29 before it), so the row and the report it opens agree.
    const day = 24 * HOUR;
    const since30d = new Date(Math.floor(now / day) * day - 29 * day);
    // Served by idx_orders_merchant / idx_orders_agent.
    const { id, at } = OWNER[by];
    const rows = await this.db.$queryRaw<Row[]>(Prisma.sql`
      SELECT
        ${id} AS merchant_id,
        ${by === 'agent' ? Prisma.sql`SUM(${at} >= ${today}) AS ordersToday,` : Prisma.empty}
        SUM(${at} >= ${since48h}) AS orders48h,
        SUM(${at} >= ${since30d}) AS orders30d,
        ${FIGURES}
      FROM orders o
      WHERE o.deleted_at IS NULL
        AND ${id} IS NOT NULL
        ${ids ? Prisma.sql`AND ${id} IN (${Prisma.join(ids.map((i) => BigInt(i)))})` : Prisma.empty}
        ${allTime ? Prisma.empty : Prisma.sql`AND ${at} >= ${since30d}`}
      GROUP BY ${id}
    `);

    const found = new Map(rows.map((r) => [String(r.merchant_id), r]));
    const calls =
      by === 'agent'
        ? await this.calls(
            ids,
            today,
            since48h,
            allTime ? null : since30d,
            since30d,
          )
        : new Map<string, CallRow>();
    const daily =
      by === 'agent' && ids ? await this.dayCounts(ids, null) : null;
    // An agent can have called without holding an order in the window.
    const every = [...new Set([...found.keys(), ...calls.keys()])];
    return (ids ?? every).map((id) => {
      const r = found.get(id);
      return {
        merchantId: id,
        orders48h: Number(r?.orders48h ?? 0),
        orders30d: Number(r?.orders30d ?? 0),
        ...figuresOf(r),
        ordersToday: Number(r?.ordersToday ?? 0),
        callsToday: Number(calls.get(id)?.callsToday ?? 0),
        calls48h: Number(calls.get(id)?.calls48h ?? 0),
        calls30d: Number(calls.get(id)?.calls30d ?? 0),
        calls: Number(calls.get(id)?.calls ?? 0),
        ...dailyOf(daily, id),
      };
    });
  }

  /** Worked / waiting per agent, today or in `w`; normal and cold apart. */
  private async dayCounts(
    ids: string[],
    w: StatsWindow | null,
  ): Promise<DayCounts> {
    const task = taskOf(w);
    const cold = await this.coldOrder();
    const list = Prisma.join(ids.map((i) => BigInt(i)));
    type Count = Array<{ agent_id: bigint; orders: unknown; cold: unknown }>;
    const worked = await this.db.$queryRaw<Count>(Prisma.sql`
      SELECT
        c.agent_id AS agent_id,
        COUNT(DISTINCT c.order_id) AS orders,
        COUNT(DISTINCT CASE WHEN ${cold} THEN c.order_id END) AS cold
      FROM order_contacts c
      JOIN orders o ON o.id = c.order_id AND o.deleted_at IS NULL
      WHERE c.channel = 'phone'
        AND c.agent_id IN (${list})
        ${within(CALLED_AT, task.calls)}
        ${task.worked(Prisma.raw('c.agent_id'))}
      GROUP BY c.agent_id
    `);
    const waiting = await this.db.$queryRaw<Count>(Prisma.sql`
      SELECT o.agent_id AS agent_id, COUNT(*) AS orders, SUM(${cold}) AS cold
      FROM orders o
      WHERE o.deleted_at IS NULL
        AND o.agent_id IN (${list})
        ${task.waiting}
        AND NOT ${calledBy(Prisma.raw('o.agent_id'), task.calls)}
      GROUP BY o.agent_id
    `);
    const split = (rows: Count) => ({
      normal: new Map(
        rows.map((r) => [
          String(r.agent_id),
          Number(r.orders) - Number(r.cold ?? 0),
        ]),
      ),
      cold: new Map(rows.map((r) => [String(r.agent_id), Number(r.cold ?? 0)])),
    });
    const done = split(worked);
    const left = split(waiting);
    return {
      worked: done.normal,
      coldWorked: done.cold,
      waiting: left.normal,
      coldWaiting: left.cold,
    };
  }

  /**
   * The orders behind one of those counts, newest first, at most 200.
   * CACHE: as `stats` (reports + agent-performance versions) plus the day or
   * the window.
   */
  async dayOrders(
    agentId: string,
    worked: boolean,
    cold: boolean,
    w: StatsWindow | null = null,
  ): Promise<Array<{ id: string; status: string }>> {
    const task = taskOf(w);
    const day = w ? windowKey(w) : String(task.calls.gte?.getTime());
    const version = await this.version('agent');
    return this.cache.getOrLoad(
      `rpt:v${version}:ast:day:${day}:${agentId}:${worked ? 'w' : 'p'}${cold ? 'c' : ''}`,
      3600,
      async () => {
        const agent = Prisma.sql`${BigInt(agentId)}`;
        const which = worked
          ? Prisma.sql`${calledBy(agent, task.calls)} ${task.worked(agent)}`
          : Prisma.sql`o.agent_id = ${agent} ${task.waiting} AND NOT ${calledBy(agent, task.calls)}`;
        const isCold = await this.coldOrder();
        const side = cold ? isCold : Prisma.sql`NOT (${isCold})`;
        const rows = await this.db.$queryRaw<
          Array<{ id: bigint; status: string }>
        >(Prisma.sql`
          SELECT o.id AS id, o.status AS status
          FROM orders o
          WHERE o.deleted_at IS NULL AND ${side} AND ${which}
          ORDER BY o.id DESC
          LIMIT 200
        `);
        return rows.map((r) => ({ id: String(r.id), status: r.status }));
      },
    );
  }

  /** Served by idx_contacts_agent. `from` = null counts every call. */
  private async calls(
    ids: string[] | null,
    today: Date,
    since48h: Date,
    from: Date | null,
    since30d: Date,
  ): Promise<Map<string, CallRow>> {
    const rows = await this.db.$queryRaw<CallRow[]>(Prisma.sql`
      SELECT
        c.agent_id                          AS agent_id,
        SUM(c.occurred_at >= ${today})      AS callsToday,
        SUM(c.occurred_at >= ${since48h})   AS calls48h,
        SUM(c.occurred_at >= ${since30d})   AS calls30d,
        COUNT(*)                            AS calls
      FROM order_contacts c
      WHERE c.channel = 'phone' AND c.agent_id IS NOT NULL
        ${ids ? Prisma.sql`AND c.agent_id IN (${Prisma.join(ids.map((i) => BigInt(i)))})` : Prisma.empty}
        ${from ? Prisma.sql`AND c.occurred_at >= ${from}` : Prisma.empty}
      GROUP BY c.agent_id
    `);
    return new Map(rows.map((r) => [String(r.agent_id), r]));
  }
}
