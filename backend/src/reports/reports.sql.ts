import { Prisma } from '../prisma/catalog/generated';
import { ReportDateField } from './reports.models';
import type { ReportWindow } from './reports.range';

/**
 * SQL fragment helpers for the Reports aggregate.
 *
 * Every aggregate query shares the same scope predicate — a window on one
 * chosen timestamp column, plus optional country / merchant / agent / product
 * filters. It is built once here so the four queries in `ReportsService` cannot
 * drift from each other, and so the only place a column name is chosen from the
 * `dateField` enum is this whitelist (never string interpolation of input).
 */

/**
 * The status set that "reached confirmation" — used for the `confirmed` COUNT
 * on the trend (a separate metric from the rate denominator below; it is NOT
 * `HANDLED_NOT_PENDING`).
 */
export const DENOM_STATUSES = [
  'confirmed',
  'wfd',
  'dip',
  'delivered',
  'returned',
] as const;

/**
 * The status set a delivery/return-rate DENOMINATOR is built from: orders
 * that reached a shipping outcome. `confirmed` is deliberately excluded here
 * — it has not reached logistics yet, so counting it against delivery/return
 * would report work still in the call-center phase as a shipping failure.
 */
export const SHIPPED_STATUSES = ['wfd', 'dip', 'delivered', 'returned'] as const;

/** `SUM(CASE WHEN o.status IN (shipped) THEN 1 ELSE 0 END)` etc. */
export const SHIPPED_IN = Prisma.raw(
  `o.status IN (${SHIPPED_STATUSES.map((s) => `'${s}'`).join(',')})`,
);

/**
 * Confirmation-rate DENOMINATOR: every order except `duplicated` and
 * `pending` — AND except `type = 'logistic'`. A `logistic` order is handed
 * to us already confirmed (its status machine starts at `wfd` and never
 * passes through `confirmed` — see `OrderStatus`/`ck_orders_status_type`),
 * so it has no confirmation outcome of ours to measure; `call_center`,
 * `drop_shipping` and `full_operation` orders all DO pass through the
 * call-center confirmation step and stay in this population.
 */
export const CONFIRMATION_ELIGIBLE = Prisma.raw(
  `o.status NOT IN ('duplicated','pending') AND o.type <> 'logistic'`,
);

/** enum → real column on `orders`. Whitelist: the value is never interpolated. */
export function dateColumn(field: ReportDateField): string {
  switch (field) {
    case ReportDateField.CREATION:
      return 'created_at';
    case ReportDateField.MODIFICATION:
      return 'updated_at';
    case ReportDateField.ASSIGNED:
      return 'assigned_at';
    case ReportDateField.DELIVERED:
      return 'delivered_at';
    case ReportDateField.CANCELLED:
      return 'cancelled_at';
    case ReportDateField.RETURNED:
      return 'returned_at';
  }
}

export interface ReportScope {
  window: ReportWindow;
  dateField: ReportDateField;
  countryIds?: number[];
  merchantId?: bigint;
  /** 127 — an agency's merchant set; ANDed with `merchantId`. */
  agencyScope?: { ids: bigint[]; token: string };
  agentId?: bigint;
  productId?: bigint;
  /** `orders.type` IN (…). Sorted, de-duplicated; absent = every type. */
  orderTypes?: string[];
  /** Bulk id lookup — when set, the date window is skipped (see ReportFilterInput). */
  orderIds?: bigint[];
}

/**
 * The shared `WHERE` body (without the `WHERE` keyword), assuming the orders
 * table is aliased `o`.
 */
export function scopeWhere(scope: ReportScope): Prisma.Sql {
  const col = Prisma.raw(`o.\`${dateColumn(scope.dateField)}\``);
  const parts: Prisma.Sql[] = [Prisma.sql`o.deleted_at IS NULL`];
  if (scope.orderIds && scope.orderIds.length > 0) {
    parts.push(Prisma.sql`o.id IN (${Prisma.join(scope.orderIds)})`);
  } else {
    parts.push(
      Prisma.sql`${col} IS NOT NULL`,
      Prisma.sql`${col} >= ${scope.window.from}`,
      Prisma.sql`${col} < ${scope.window.to}`,
    );
  }

  if (scope.countryIds && scope.countryIds.length > 0) {
    parts.push(
      Prisma.sql`o.country_id IN (${Prisma.join(scope.countryIds)})`,
    );
  }
  if (scope.merchantId != null) {
    parts.push(Prisma.sql`o.merchant_id = ${scope.merchantId}`);
  }
  if (scope.agencyScope) {
    parts.push(
      scope.agencyScope.ids.length
        ? Prisma.sql`o.merchant_id IN (${Prisma.join(scope.agencyScope.ids)})`
        : Prisma.sql`1 = 0`,
    );
  }
  if (scope.agentId != null) {
    parts.push(Prisma.sql`o.agent_id = ${scope.agentId}`);
  }
  if (scope.orderTypes && scope.orderTypes.length > 0) {
    parts.push(Prisma.sql`o.type IN (${Prisma.join(scope.orderTypes)})`);
  }
  if (scope.productId != null) {
    parts.push(
      Prisma.sql`EXISTS (SELECT 1 FROM order_items oix WHERE oix.order_id = o.id AND oix.product_id = ${scope.productId})`,
    );
  }

  return Prisma.join(parts, ' AND ');
}

/**
 * `LEFT JOIN` bringing each order's itemised profile fees (order_fees) for its
 * CURRENT epoch, as one pre-aggregated derived table — no correlated subquery
 * per row. Alias `ff`, column `ff.fees`.
 */
export const ORDER_FEES_JOIN = Prisma.sql`
  LEFT JOIN (
    SELECT order_id, epoch, SUM(amount) AS fees
      FROM order_fees
     GROUP BY order_id, epoch
  ) ff ON ff.order_id = o.id AND ff.epoch = o.epoch`;

/**
 * The per-order margin-profit expression for a DELIVERED order, in LOCAL
 * currency. Revenue (grand_total) minus product cost minus operation fees.
 * `rto_fee` is 0 on a delivered order but kept for symmetry.
 */
/**
 * 080 rule, shared with the Orders-page Earnings card (`snapOf` in
 * order-money-rollup.service.ts) and the wallet: a delivered, finance-managed,
 * Payment-ON order earns NOTHING until "Set as paid" — its fees and profit are
 * not released to the wallet before that. Without this guard Reports counted the
 * profit of unpaid orders while the wallet (and the Orders page) did not, so
 * Margin profit could never reconcile with Total Orders − Total Fees.
 * Callers only evaluate this inside `CASE WHEN o.status = 'delivered'`.
 */
const AWAITING_PAYMENT = `(o.finance_managed = 1 AND o.payment = 'unpaid')`;

const DELIVERED_MARGIN = `(
    o.grand_total
    - o.primary_cost_total - o.lift_cost_total - o.free_gift_cost
    - o.delivery_fee - o.callcenter_fee - o.rto_fee
    - COALESCE(ff.fees, 0)
  )`;
/** Fees a RETURNED order still costs the merchant — the wallet charges them and
 *  the Orders page "Returns" card shows the same `rto_fee + fees_total`. */
const RETURN_LOSS = `(o.rto_fee + COALESCE(o.fees_total, 0))`;

/**
 * NET margin profit of one order, in LOCAL currency — the money actually made:
 *   delivered → revenue − costs − fees (0 while awaiting payment, see above)
 *   returned  → minus the fees it still costs (a returned order is a loss)
 *   other     → 0
 * Use it as a plain `SUM(MARGIN_LOCAL_EXPR)` — it carries its own status logic,
 * so Margin profit = wallet Total Orders − Total Fees (delivered profit minus
 * return fees) for the same period.
 */
export const MARGIN_LOCAL_EXPR = Prisma.raw(`(
  CASE
    WHEN o.status = 'delivered' THEN
      CASE WHEN ${AWAITING_PAYMENT} THEN 0 ELSE ${DELIVERED_MARGIN} END
    WHEN o.status = 'returned' THEN -${RETURN_LOSS}
    ELSE 0
  END
)`);

/** The same expression converted to USD (base). */
export const MARGIN_BASE_EXPR = Prisma.raw(`(
  CASE
    WHEN o.status = 'delivered' THEN
      CASE WHEN ${AWAITING_PAYMENT} THEN 0 ELSE ${DELIVERED_MARGIN} / o.exchange_rate END
    WHEN o.status = 'returned' THEN -${RETURN_LOSS} / o.exchange_rate
    ELSE 0
  END
)`);

export const REVENUE_LOCAL_EXPR = Prisma.raw('o.grand_total');
export const REVENUE_BASE_EXPR = Prisma.raw('(o.grand_total / o.exchange_rate)');

/**
 * LIFT of one order: what the final price (`grand_total`, the figure every
 * revenue number on these pages sums) carries ABOVE the primary price the
 * marketer declared. primary 100 + final 120 -> lift 20 (20% of primary).
 * Always summed over the SAME orders as the revenue figure it sits under, so
 * `revenue - lift` is exactly that population's primary total.
 */
/**
 * Per-order up-sell / cross-sell facts, for `SUM(...)` over a group of orders.
 * Correlated on `idx_items_order (order_id, kind, id)`, so each is an index
 * range over that one order's few lines — and the outer scan is already bounded
 * by `scopeWhere`. A boolean on purpose: an order with five up-sell pieces still
 * counts ONCE as "has an up-sell or cross-sell"; the pieces are summed apart.
 */
export const HAS_UPCROSS_EXPR = Prisma.raw(
  `EXISTS (SELECT 1 FROM order_items oix WHERE oix.order_id = o.id AND oix.kind IN ('up_sell','cross_sell'))`,
);
export const UP_PCS_EXPR = Prisma.raw(
  `(SELECT COALESCE(SUM(oiu.qty), 0) FROM order_items oiu WHERE oiu.order_id = o.id AND oiu.kind = 'up_sell')`,
);
export const CROSS_PCS_EXPR = Prisma.raw(
  `(SELECT COALESCE(SUM(oic.qty), 0) FROM order_items oic WHERE oic.order_id = o.id AND oic.kind = 'cross_sell')`,
);

export const LIFT_LOCAL_EXPR = Prisma.raw('(o.grand_total - o.primary_total)');
export const LIFT_BASE_EXPR = Prisma.raw('((o.grand_total - o.primary_total) / o.exchange_rate)');

/**
 * `SUM(CASE WHEN ... THEN 1 ELSE 0 END)` etc. — "reached confirmation", AND
 * excludes `type = 'logistic'` for the same reason `CONFIRMATION_ELIGIBLE`
 * does: a logistic order starts at `wfd`, never passes through `confirmed`
 * itself, and has no confirmation outcome of ours to count.
 */
export const DENOM_IN = Prisma.raw(
  `(o.status IN (${DENOM_STATUSES.map((s) => `'${s}'`).join(',')}) AND o.type <> 'logistic')`,
);

/**
 * The Reports TREND "Confirmed" count (chart line only — never a rate numerator,
 * so it does not have to match `CONFIRMATION_ELIGIBLE`). Every type that reached
 * confirmation counts, including `logistic`: those arrive already confirmed, so
 * excluding them let Delivered rise above Confirmed. Only a logistic RETURN is
 * left out — it is a shipping outcome, not a confirmation we made; for the other
 * three types (call_center / drop_shipping / full_operation) returned still
 * counts as confirmed.
 */
export const CONFIRMED_TREND_IN = Prisma.raw(
  `(o.status IN ('confirmed','wfd','dip','delivered') OR (o.status = 'returned' AND o.type <> 'logistic'))`,
);

/**
 * `handled` — every order that is not `pending`. This is its OWN metric (a
 * "work started" count shown on Insights/Agent performance), NOT a rate
 * denominator: delivery/return rate uses `SHIPPED_IN` and confirmation rate
 * uses `CONFIRMATION_ELIGIBLE`, each a narrower population than "not
 * pending" (see those two for why).
 */
export const HANDLED_NOT_PENDING = Prisma.raw(`o.status <> 'pending'`);
