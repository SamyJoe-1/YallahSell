import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { REPORTS_CACHE_NS } from '../orders/orders.cache';
import { DENOM_STATUSES } from '../reports/reports.sql';

/** Order counts and net order-driven stock movement of one product. */
export interface ProductActivity {
  productId: number;
  /** Always the rolling 48h, whatever the period — it decides "Idle". */
  orders48h: number;
  orders30d: number;
  /** Only meaningful when the period is all time. */
  ordersTotal: number;
  /** `order_stock_moves` summed: > 0 came back (returns), < 0 went out. */
  stockNet: number;
}

/** Average price one unit actually sold for, in one currency. */
export interface ProductSelling {
  currencyCode: string;
  currencySymbol: string;
  price: string;
  units: number;
}

export type ProductStats = ProductActivity & { selling: ProductSelling[] };

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** UTC midnight of today and the `days - 1` before it — Analytics' windows. */
const calendarDays = (now: number, days: number): Date =>
  new Date(Math.floor(now / DAY) * DAY - (days - 1) * DAY);

/**
 * Per-product activity for the Products Stats page. Orders: a rolling 48h and
 * the last 30 calendar days. Stock: the last 7 calendar days of order-driven
 * movements only (manual edits and expiry never write `order_stock_moves`).
 * Selling price: orders confirmed in the last 7 days. `allTime` drops the 30d
 * and 7d bounds; the 48h count stays.
 *
 * CACHE: reports namespace version (bumped by order writes) + the current hour
 * + period + the page's ids (or `all`). TTL 1h. Under `rpt:`.
 */
@Injectable()
export class AdminProductStatsService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  /** Changes whenever the numbers can, for callers that cache what they derive. */
  async stamp(): Promise<string> {
    const version = await this.cache.version(REPORTS_CACHE_NS);
    return `${version}:${Math.floor(Date.now() / HOUR)}`;
  }

  /** One page of products. */
  async stats(ids: number[], allTime: boolean): Promise<ProductStats[]> {
    const wanted = [...new Set(ids)].sort((a, b) => a - b);
    if (wanted.length === 0) return [];
    const digest = createHash('sha1')
      .update(wanted.join(','))
      .digest('base64url')
      .slice(0, 22);

    return this.cached(`${allTime ? 'all' : 'win'}:${digest}`, async (now) => {
      const [activity, selling] = await Promise.all([
        this.activity(wanted, allTime, now),
        this.selling(wanted, allTime, now),
      ]);
      const byId = new Map(activity.map((a) => [a.productId, a]));
      return wanted.map((productId) => ({
        ...(byId.get(productId) ?? {
          productId,
          orders48h: 0,
          orders30d: 0,
          ordersTotal: 0,
          stockNet: 0,
        }),
        selling: selling.get(productId) ?? [],
      }));
    });
  }

  /** Every product with any activity — for filtering and sorting the list. */
  async all(allTime: boolean): Promise<ProductActivity[]> {
    return this.cached(`${allTime ? 'all' : 'win'}:every`, (now) =>
      this.activity(null, allTime, now),
    );
  }

  private async cached<T>(
    key: string,
    load: (now: number) => Promise<T>,
  ): Promise<T> {
    const hour = Math.floor(Date.now() / HOUR);
    const version = await this.cache.version(REPORTS_CACHE_NS);
    return this.cache.getOrLoad(
      `rpt:v${version}:pst:${hour}:${key}`,
      3600,
      () => load(hour * HOUR),
    );
  }

  private async activity(
    ids: number[] | null,
    allTime: boolean,
    now: number,
  ): Promise<ProductActivity[]> {
    const since48h = new Date(now - 48 * HOUR);
    const since30d = calendarDays(now, 30);
    const [orders, moves] = await Promise.all([
      this.db.$queryRaw<
        Array<{
          product_id: number | bigint;
          orders48h: unknown;
          orders30d: unknown;
          orders_total: unknown;
        }>
      >(Prisma.sql`
        SELECT
          i.product_id AS product_id,
          COUNT(DISTINCT CASE WHEN o.created_at >= ${since48h} THEN o.id END) AS orders48h,
          COUNT(DISTINCT CASE WHEN o.created_at >= ${since30d} THEN o.id END) AS orders30d,
          COUNT(DISTINCT o.id) AS orders_total
        FROM order_items i
        JOIN orders o ON o.id = i.order_id
        WHERE o.deleted_at IS NULL
          ${allTime ? Prisma.empty : Prisma.sql`AND o.created_at >= ${since30d}`}
          ${ids ? Prisma.sql`AND i.product_id IN (${Prisma.join(ids)})` : Prisma.empty}
        GROUP BY i.product_id
      `),
      // Reached through product_skus → idx_moves_sku (sku_id, created_at).
      this.db.$queryRaw<
        Array<{ product_id: number | bigint; net: unknown }>
      >(Prisma.sql`
        SELECT s.product_id AS product_id, SUM(m.qty) AS net
        FROM product_skus s
        JOIN order_stock_moves m ON m.sku_id = s.id
        WHERE 1 = 1
          ${allTime ? Prisma.empty : Prisma.sql`AND m.created_at >= ${calendarDays(now, 7)}`}
          ${ids ? Prisma.sql`AND s.product_id IN (${Prisma.join(ids)})` : Prisma.empty}
        GROUP BY s.product_id
      `),
    ]);

    const out = new Map<number, ProductActivity>();
    const at = (productId: number): ProductActivity => {
      let row = out.get(productId);
      if (!row) {
        row = {
          productId,
          orders48h: 0,
          orders30d: 0,
          ordersTotal: 0,
          stockNet: 0,
        };
        out.set(productId, row);
      }
      return row;
    };
    for (const r of orders) {
      const row = at(Number(r.product_id));
      row.orders48h = Number(r.orders48h ?? 0);
      row.orders30d = Number(r.orders30d ?? 0);
      row.ordersTotal = Number(r.orders_total ?? 0);
    }
    for (const r of moves)
      at(Number(r.product_id)).stockNet = Number(r.net ?? 0);
    return [...out.values()];
  }

  /**
   * A primary line has no price of its own (the order carries one COD total),
   * so it takes an even share of `primary_total` per primary unit. Up-/cross-sell
   * lines use their own `unit_price`; free gifts are not sales.
   */
  private async selling(
    ids: number[],
    allTime: boolean,
    now: number,
  ): Promise<Map<number, ProductSelling[]>> {
    const rows = await this.db.$queryRaw<
      Array<{
        product_id: number | bigint;
        currency_code: string;
        currency_symbol: string | null;
        value: unknown;
        units: unknown;
      }>
    >(Prisma.sql`
      SELECT
        x.product_id, x.currency_code, c.currency_symbol,
        SUM(x.value) AS value,
        SUM(x.qty)   AS units
      FROM (
        SELECT
          i.product_id, o.country_id, o.currency_code, i.qty,
          CASE WHEN i.kind = 'primary'
               THEN NULLIF(o.primary_total, 0) * i.qty / (
                 SELECT SUM(p.qty) FROM order_items p
                 WHERE p.order_id = o.id AND p.kind = 'primary')
               ELSE i.unit_price * i.qty
          END AS value
        FROM order_items i
        JOIN orders o ON o.id = i.order_id
        WHERE i.product_id IN (${Prisma.join(ids)})
          AND i.kind <> 'free_gift'
          AND o.deleted_at IS NULL
          AND o.status IN (${Prisma.join([...DENOM_STATUSES])})
          ${allTime ? Prisma.empty : Prisma.sql`AND COALESCE(o.confirmed_at, o.created_at) >= ${calendarDays(now, 7)}`}
      ) x
      JOIN countries c ON c.id = x.country_id
      WHERE x.value IS NOT NULL
      GROUP BY x.product_id, x.currency_code, c.currency_symbol
    `);

    const out = new Map<number, ProductSelling[]>();
    for (const r of rows) {
      const units = Number(r.units ?? 0);
      if (units <= 0) continue;
      const list = out.get(Number(r.product_id)) ?? [];
      list.push({
        currencyCode: r.currency_code,
        currencySymbol: r.currency_symbol ?? r.currency_code,
        price: (Number(r.value) / units).toFixed(2),
        units,
      });
      out.set(Number(r.product_id), list);
    }
    // Most-sold currency first: the one the page shows when it must pick.
    for (const list of out.values()) list.sort((a, b) => b.units - a.units);
    return out;
  }
}
