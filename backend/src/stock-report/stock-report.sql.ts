import { Prisma } from '../prisma/catalog/generated';
import {
  StockLevelFilter,
  StockReportFilterInput,
  StockSaleTypeFilter,
} from './stock-report.models';

/**
 * SQL fragment helpers for the Stock Management views.
 *
 * BOTH tables share one filter. The SKU predicate is built once here so the
 * roster query and the movement query cannot drift, and so every column that
 * comes from an enum (`stockLevel`, sort fields) is chosen from a whitelist,
 * never interpolated from input.
 *
 * `product_skus` is small (~10k rows) and its filters land on existing indexes
 * (`idx_sku_product_country`, `idx_sku_merchant`, `idx_sku_owner`,
 * `idx_sku_offer`); `stock` has no index but a full scan of 10k rows is a
 * cold-path staff report, not a hot list. The movement query resolves this SKU
 * set FIRST, then reads `order_stock_moves` through `idx_moves_sku (sku_id,
 * created_at)` — no new index on a write-heavy append table (doctrine §5).
 */

export interface StockScope {
  from: Date;
  /** Exclusive. */
  to: Date;
  countryIds?: number[];
  merchantId?: bigint;
  /** 127 — an agency's merchant set; ANDed with `merchantId`. */
  agencyScope?: { ids: bigint[]; token: string };
  productId?: bigint;
  skuIds?: bigint[];
  orderIds?: number[];
  saleType?: StockSaleTypeFilter;
  hasOrders?: boolean;
  stockLevel: StockLevelFilter;
}

export function toScope(input: StockReportFilterInput): StockScope {
  return {
    from: parseBound(input.from, false),
    to: parseBound(input.to, true),
    countryIds:
      input.countryIds && input.countryIds.length
        ? [...input.countryIds].sort((a, b) => a - b)
        : undefined,
    merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
    agencyScope: input.agencyScope,
    productId: input.productId ? BigInt(input.productId) : undefined,
    skuIds:
      input.skuIds && input.skuIds.length
        ? input.skuIds.map((s) => BigInt(s))
        : undefined,
    orderIds:
      input.orderIds && input.orderIds.length
        ? [...new Set(input.orderIds)]
        : undefined,
    saleType: input.saleType ?? undefined,
    hasOrders: input.hasOrders ?? undefined,
    stockLevel: input.stockLevel ?? StockLevelFilter.ALL,
  };
}

/** Bare `YYYY-MM-DD` (or full ISO) → UTC instant. Catalog connection is UTC-pinned. */
export function parseBound(s: string, endOfDay: boolean): Date {
  const base =
    s.length > 10 ? s : `${s}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`;
  const iso = base.endsWith('Z') || base.includes('+') ? base : `${base}Z`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${s}`);
  return d;
}

/** `stock` predicate for the level bucket, on alias `s`. */
export function stockLevelSql(level: StockLevelFilter): Prisma.Sql | null {
  switch (level) {
    case StockLevelFilter.ALL:
      return null;
    case StockLevelFilter.OUT:
      return Prisma.sql`s.stock = 0`;
    case StockLevelFilter.GT0:
      return Prisma.sql`s.stock > 0`;
    case StockLevelFilter.LT15:
      return Prisma.sql`s.stock < 15`;
    case StockLevelFilter.LT30:
      return Prisma.sql`s.stock < 30`;
    case StockLevelFilter.LT50:
      return Prisma.sql`s.stock < 50`;
    case StockLevelFilter.GT100:
      return Prisma.sql`s.stock > 100`;
  }
}

/**
 * The shared SKU `WHERE` body (no `WHERE` keyword), assuming `product_skus` is
 * aliased `s`. `withLevel` = false drops the stock-level bucket, for the
 * headline tiles that count across all levels.
 */
export function skuScopeWhere(
  scope: StockScope,
  opts: {
    withLevel: boolean;
    /**
     * Broaden the merchant predicate beyond direct SKU ownership (016 bug
     * fix). A merchant does not only own SKUs he is `merchant_id`/
     * `owner_seller_id` on ("services") — he also DISPATCHES marketplace
     * (pooled drop-shipping) SKUs, which carry no merchant attribution on
     * `product_skus` by design (012). Ownership of THAT stock movement is
     * decided the same way the Orders section decides who owns an order:
     * `orders.merchant_id` — never a new column on the movement/SKU tables.
     *
     *   `viaOrders`   EXISTS a stock move on this SKU whose order belongs to
     *                 the merchant. Used by the movement ledger, where "have
     *                 I moved this SKU" IS the question being asked.
     *   `viaMyProducts` EXISTS a row in `my_products_skus` (059) — the
     *                 pre-computed "have I ever touched this SKU" fact used
     *                 by the SKU roster ("Product List"), so that hot page
     *                 is a plain indexed lookup instead of a per-page join
     *                 across the whole movement ledger.
     */
    merchantBroaden?: 'viaOrders' | 'viaMyProducts';
  },
): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`s.deleted_at IS NULL`];

  if (scope.countryIds && scope.countryIds.length) {
    parts.push(Prisma.sql`s.country_id IN (${Prisma.join(scope.countryIds)})`);
  }
  // Each owner set (the single picked merchant; the agency's whole set) is
  // ANDed — a picked merchant outside the agency yields nothing.
  const ownerSets: bigint[][] = [
    ...(scope.merchantId != null ? [[scope.merchantId]] : []),
    ...(scope.agencyScope ? [scope.agencyScope.ids] : []),
  ];
  for (const ids of ownerSets) {
    if (ids.length === 0) {
      parts.push(Prisma.sql`1 = 0`);
      continue;
    }
    const list = Prisma.join(ids);
    const direct = Prisma.sql`s.merchant_id IN (${list}) OR s.owner_seller_id IN (${list})`;
    if (opts.merchantBroaden === 'viaOrders') {
      parts.push(
        Prisma.sql`(${direct} OR EXISTS (
           SELECT 1 FROM order_stock_moves osm
             JOIN orders oo ON oo.id = osm.order_id
            WHERE osm.sku_id = s.id AND oo.merchant_id IN (${list})
        ))`,
      );
    } else if (opts.merchantBroaden === 'viaMyProducts') {
      parts.push(
        Prisma.sql`(${direct} OR EXISTS (
           SELECT 1 FROM my_products_skus mps
            WHERE mps.merchant_id IN (${list})
              AND mps.sku = ${SKU_CODE_EXPR} AND mps.product_id = s.product_id
        ))`,
      );
    } else {
      parts.push(Prisma.sql`(${direct})`);
    }
  }
  if (scope.saleType) {
    // Services = wholesale. Whitelisted literal, never interpolated from input.
    parts.push(
      scope.saleType === StockSaleTypeFilter.SERVICES
        ? Prisma.sql`s.sale_type = 'wholesale'`
        : Prisma.sql`s.sale_type = 'dropshipping'`,
    );
  }
  if (scope.productId != null) {
    parts.push(Prisma.sql`s.product_id = ${scope.productId}`);
  }
  if (scope.skuIds && scope.skuIds.length) {
    // ids are physical SKUs (`sku_list`), shared by every owner row (073).
    parts.push(Prisma.sql`s.sku_list_id IN (${Prisma.join(scope.skuIds)})`);
  }
  if (scope.orderIds && scope.orderIds.length) {
    parts.push(
      Prisma.sql`EXISTS (SELECT 1 FROM order_items oi WHERE oi.sku_id = s.id AND oi.order_id IN (${Prisma.join(
        scope.orderIds,
      )}))`,
    );
  }
  if (scope.hasOrders != null) {
    // All time, any status. Staff read the stored flag (139). A scoped viewer
    // is answered from THEIR orders, which one flag cannot say — a pooled SKU
    // only another merchant sold is "no" to them.
    const flag = Prisma.sql`s.has_orders = 1`;
    const exists = ownerSets.length
      ? Prisma.sql`EXISTS (
          SELECT 1 FROM order_items hi
            JOIN orders ho ON ho.id = hi.order_id
           WHERE hi.sku_id = s.id AND ho.deleted_at IS NULL${Prisma.join(
             ownerSets.map((ids) =>
               ids.length ? Prisma.sql` AND ho.merchant_id IN (${Prisma.join(ids)})` : Prisma.sql` AND 1 = 0`,
             ),
             '',
           )})`
      : flag;
    parts.push(scope.hasOrders ? exists : Prisma.sql`NOT (${exists})`);
  }
  if (opts.withLevel) {
    const lvl = stockLevelSql(scope.stockLevel);
    if (lvl) parts.push(lvl);
  }

  return Prisma.join(parts, ' AND ');
}

/**
 * `MARKETPLACE` when this is our pooled drop-shipping stock; `MERCHANT`
 * otherwise (a seller's own wholesale units, or a seller's private share of our
 * pool). Expression on alias `s`.
 */
/**
 * 073: the SKU code lives on `sku_list`. A correlated PK lookup on alias `s`
 * (product_skus) — usable in SELECT, WHERE and ORDER BY without adding a join
 * to every query that shares the scope helpers.
 */
export const SKU_CODE_EXPR = Prisma.raw(
  '(SELECT sl.code FROM sku_list sl WHERE sl.id = s.sku_list_id)',
);

export const OWNERSHIP_EXPR = Prisma.raw(
  `CASE WHEN s.owner_key = 0 AND s.sale_type = 'dropshipping' THEN 'MARKETPLACE' ELSE 'MERCHANT' END`,
);

/**
 * Reason → the order status the order held when the stock moved. Reads
 * `u.reason` — the column the movement UNION carries out (`m.reason` for an
 * order-driven row, the literal `'manual'` for a correction).
 */
export const STATUS_AT_MOVE_EXPR = Prisma.raw(`CASE u.reason
  WHEN 'confirm' THEN 'WFD'
  WHEN 'return'  THEN 'RETURNED'
  WHEN 'reset'   THEN 'PENDING'
  WHEN 'archive' THEN 'ARCHIVED'
  WHEN 'purchase' THEN 'PURCHASE'
  WHEN 'declined_purchase' THEN 'DECLINED_PURCHASE'
  ELSE 'MANUAL' END`);

/** 145: a manual-style correction that a purchase order made, on alias `a`. */
export const PURCHASE_REASON_EXPR = Prisma.raw(`CASE JSON_UNQUOTE(JSON_EXTRACT(a.diff_json,'$.purchase[0]'))
  WHEN 'add'       THEN 'purchase'
  WHEN 'take_back' THEN 'declined_purchase'
  ELSE 'manual' END`);

/** Whitelisted ORDER BY for the movement ledger. */
export function moveOrderBy(field: string, dir: 'ASC' | 'DESC'): Prisma.Sql {
  const d = Prisma.raw(dir === 'ASC' ? 'ASC' : 'DESC');
  switch (field) {
    case 'SKU':
      return Prisma.sql`x.sku_code ${d}, x.at DESC`;
    case 'PRODUCT':
      return Prisma.sql`x.product_title ${d}, x.at DESC`;
    case 'OWNERSHIP':
      return Prisma.sql`x.ownership ${d}, x.at DESC`;
    case 'STATUS':
      return Prisma.sql`x.status_at_move ${d}, x.at DESC`;
    case 'QTY':
      return Prisma.sql`x.qty ${d}, x.at DESC`;
    case 'STOCK_AFTER':
      return Prisma.sql`x.stock_after ${d}, x.at DESC`;
    case 'AT':
    default:
      return Prisma.sql`x.at ${d}, x.src ${d}, x.row_id ${d}`;
  }
}

/** Whitelisted ORDER BY for the SKU roster. */
export function skuOrderBy(field: string, dir: 'ASC' | 'DESC'): Prisma.Sql {
  const d = Prisma.raw(dir === 'ASC' ? 'ASC' : 'DESC');
  switch (field) {
    case 'CREATED':
      return Prisma.sql`s.created_at ${d}, s.id ${d}`;
    case 'PRODUCT':
      return Prisma.sql`p.title_en ${d}, ${SKU_CODE_EXPR} ASC`;
    case 'OWNERSHIP':
      return Prisma.sql`ownership ${d}, s.stock ASC`;
    case 'BAND':
      // out < critical < low < ok
      return Prisma.sql`FIELD(s.stock_band,'out','critical','low','ok') ${d}, s.stock ASC`;
    case 'COUNTRY':
      return Prisma.sql`c.code ${d}, s.stock ASC`;
    case 'STOCK':
      return Prisma.sql`s.stock ${d}, ${SKU_CODE_EXPR} ASC`;
    case 'SKU':
    default:
      return Prisma.sql`${SKU_CODE_EXPR} ${d}`;
  }
}

/** How many SKUs a single movement query will fan out over before it caps. */
export const MOVEMENT_SKU_CAP = 5000;
