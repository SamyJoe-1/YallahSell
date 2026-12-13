import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { REPORTS_CACHE_NS } from '../orders/orders.cache';
import {
  CONFIRMATION_ELIGIBLE,
  DENOM_IN,
  SHIPPED_IN,
} from '../reports/reports.sql';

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
  ) {}

  async stats(ids: string[], allTime = false): Promise<MerchantStats[]> {
    const wanted = [...new Set(ids)].sort();
    if (wanted.length === 0) return [];
    const hour = Math.floor(Date.now() / HOUR);
    const version = await this.cache.version(REPORTS_CACHE_NS);
    const digest = createHash('sha1')
      .update(wanted.join(','))
      .digest('base64url')
      .slice(0, 22);

    return this.cache.getOrLoad(
      `rpt:v${version}:mst:${hour}:${allTime ? 'ever:' : ''}${digest}`,
      3600,
      () => this.load(wanted, hour * HOUR, allTime),
    );
  }

  /**
   * Every merchant with an order in the window, for what one page cannot answer:
   * the Idle filter and sorting by activity. One aggregate, cached like `stats`.
   */
  async all(allTime = false): Promise<MerchantStats[]> {
    const hour = Math.floor(Date.now() / HOUR);
    const version = await this.cache.version(REPORTS_CACHE_NS);
    const key = `rpt:v${version}:mst:${hour}:${allTime ? 'ever:' : ''}all`;
    return this.cache.getOrLoad(key, 3600, () =>
      this.load(null, hour * HOUR, allTime),
    );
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
  ): Promise<MerchantStats[]> {
    const since48h = new Date(now - 48 * HOUR);
    // The same calendar days as the Analytics page's "Last 30 days" (UTC: today
    // and the 29 before it), so the row and the report it opens agree.
    const day = 24 * HOUR;
    const since30d = new Date(Math.floor(now / day) * day - 29 * day);
    // Served by idx_orders_merchant (merchant_id, status, created_at).
    const rows = await this.db.$queryRaw<Row[]>(Prisma.sql`
      SELECT
        o.merchant_id                              AS merchant_id,
        SUM(o.created_at >= ${since48h})           AS orders48h,
        SUM(o.created_at >= ${since30d})           AS orders30d,
        COUNT(*)                                   AS orders,
        SUM(${CONFIRMATION_ELIGIBLE})              AS confirm_denom,
        SUM(${DENOM_IN})                           AS confirmed,
        SUM(o.status IN ('cancelled','duplicated')) AS cancelled,
        SUM(${SHIPPED_IN})                         AS ship_denom,
        SUM(o.status = 'delivered')                AS delivered,
        SUM(o.status = 'returned')                 AS returned
      FROM orders o
      WHERE o.deleted_at IS NULL
        ${ids ? Prisma.sql`AND o.merchant_id IN (${Prisma.join(ids.map((i) => BigInt(i)))})` : Prisma.empty}
        ${allTime ? Prisma.empty : Prisma.sql`AND o.created_at >= ${since30d}`}
      GROUP BY o.merchant_id
    `);

    const found = new Map(rows.map((r) => [String(r.merchant_id), r]));
    // A merchant with no orders still gets a row: "0 in 48h" is what makes them Idle.
    return (ids ?? [...found.keys()]).map((id) => {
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
      };
    });
  }
}
