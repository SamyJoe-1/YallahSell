import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AGENT_PERF_CACHE_NS, REPORTS_CACHE_NS } from '../orders/orders.cache';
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
  /** Phone calls the agent logged: last 48h, 30 days, rate window. Agents only. */
  calls48h?: number;
  calls30d?: number;
  calls?: number;
  /** Agents on a page: orders they phoned today. */
  worked?: number;
  /** Assigned orders still open that they have not phoned today. */
  waiting?: number;
  /** The same two for Cold Orders (the company's own accounts' orders). */
  coldWorked?: number;
  coldWaiting?: number;
}

interface CallRow {
  agent_id: bigint;
  calls48h: unknown;
  calls30d: unknown;
  calls: unknown;
}

interface Row {
  merchant_id: bigint;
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

/**
 * The two order sets behind an agent's daily "!", as conditions on `o`.
 * "Called" means a phone call this agent logged since `today`.
 *   worked  — they called it, whoever holds it and whatever its status now.
 *   waiting — assigned to them, still unconfirmed, and not called by them.
 */
const calledBy = (
  agent: Prisma.Sql,
  today: Date,
): Prisma.Sql => Prisma.sql`EXISTS (
  SELECT 1 FROM order_contacts c
  WHERE c.order_id = o.id AND c.channel = 'phone'
    AND c.agent_id = ${agent} AND c.occurred_at >= ${today}
)`;
const OPEN = Prisma.sql`o.status IN ('pending','processing','no_answer')`;
const startOfToday = (): Date => resolveDateWindow(DatePreset.today).gte!;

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

  /** A logged call bumps only the agent-performance namespace, not reports. */
  private async version(by: StatsOwner): Promise<string> {
    const reports = await this.cache.version(REPORTS_CACHE_NS);
    if (by !== 'agent') return String(reports);
    return `${reports}.${await this.cache.version(AGENT_PERF_CACHE_NS)}`;
  }

  /** Changes whenever the numbers can, for callers that cache what they derive. */
  async stamp(): Promise<string> {
    const version = await this.cache.version(REPORTS_CACHE_NS);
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
        SUM(${at} >= ${since48h}) AS orders48h,
        SUM(${at} >= ${since30d}) AS orders30d,
        COUNT(*)                                   AS orders,
        SUM(${CONFIRMATION_ELIGIBLE})              AS confirm_denom,
        SUM(${DENOM_IN})                           AS confirmed,
        SUM(o.status IN ('cancelled','duplicated')) AS cancelled,
        SUM(${SHIPPED_IN})                         AS ship_denom,
        SUM(o.status = 'delivered')                AS delivered,
        SUM(o.status = 'returned')                 AS returned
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
        ? await this.calls(ids, since48h, allTime ? null : since30d, since30d)
        : new Map<string, CallRow>();
    const daily = by === 'agent' && ids ? await this.dayCounts(ids) : null;
    // An agent can have called without holding an order in the window.
    const every = [...new Set([...found.keys(), ...calls.keys()])];
    return (ids ?? every).map((id) => {
      const r = found.get(id);
      return {
        merchantId: id,
        orders48h: Number(r?.orders48h ?? 0),
        orders30d: Number(r?.orders30d ?? 0),
        orders: Number(r?.orders ?? 0),
        confirmDenom: Number(r?.confirm_denom ?? 0),
        confirmed: Number(r?.confirmed ?? 0),
        cancelled: Number(r?.cancelled ?? 0),
        shipDenom: Number(r?.ship_denom ?? 0),
        delivered: Number(r?.delivered ?? 0),
        returned: Number(r?.returned ?? 0),
        calls48h: Number(calls.get(id)?.calls48h ?? 0),
        calls30d: Number(calls.get(id)?.calls30d ?? 0),
        calls: Number(calls.get(id)?.calls ?? 0),
        worked: daily?.worked.get(id) ?? 0,
        waiting: daily?.waiting.get(id) ?? 0,
        coldWorked: daily?.coldWorked.get(id) ?? 0,
        coldWaiting: daily?.coldWaiting.get(id) ?? 0,
      };
    });
  }

  /** Today's worked / waiting per agent, normal and cold orders apart. */
  private async dayCounts(ids: string[]) {
    const today = startOfToday();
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
        AND c.occurred_at >= ${today}
      GROUP BY c.agent_id
    `);
    const waiting = await this.db.$queryRaw<Count>(Prisma.sql`
      SELECT o.agent_id AS agent_id, COUNT(*) AS orders, SUM(${cold}) AS cold
      FROM orders o
      WHERE o.deleted_at IS NULL
        AND o.agent_id IN (${list})
        AND ${OPEN}
        AND NOT ${calledBy(Prisma.raw('o.agent_id'), today)}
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
    const w = split(worked);
    const p = split(waiting);
    return {
      worked: w.normal,
      coldWorked: w.cold,
      waiting: p.normal,
      coldWaiting: p.cold,
    };
  }

  /**
   * The orders behind one of those counts, newest first, at most 200.
   * CACHE: as `stats` (reports + agent-performance versions) plus the day.
   */
  async dayOrders(
    agentId: string,
    worked: boolean,
    cold: boolean,
  ): Promise<Array<{ id: string; status: string }>> {
    const today = startOfToday();
    const version = await this.version('agent');
    return this.cache.getOrLoad(
      `rpt:v${version}:ast:day:${today.getTime()}:${agentId}:${worked ? 'w' : 'p'}${cold ? 'c' : ''}`,
      3600,
      async () => {
        const agent = Prisma.sql`${BigInt(agentId)}`;
        const which = worked
          ? calledBy(agent, today)
          : Prisma.sql`o.agent_id = ${agent} AND ${OPEN} AND NOT ${calledBy(agent, today)}`;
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
    since48h: Date,
    from: Date | null,
    since30d: Date,
  ): Promise<Map<string, CallRow>> {
    const rows = await this.db.$queryRaw<CallRow[]>(Prisma.sql`
      SELECT
        c.agent_id                          AS agent_id,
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
