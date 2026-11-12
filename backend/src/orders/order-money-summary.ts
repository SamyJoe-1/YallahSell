/**
 * Pure fold behind the three money cards above the Orders queue
 * (Total Revenue / Total Earnings / Total Returns). No Prisma client, no DI —
 * it takes already-grouped rows so the arithmetic is unit-testable.
 *
 * The caller groups the FILTERED orders by (status, currency, exchange rate)
 * and sums the money columns, so one MySQL pass yields every card and the
 * per-group USD conversion stays exact (`local / exchange_rate`, the same
 * conversion Reports/Insights use).
 *
 * Definitions (owner spec, 2026-10-14):
 *   Revenue  = Σ grand_total of every order that is not cancelled / duplicated /
 *              returned.
 *   Earnings = NET: Σ margin of DELIVERED orders − return fees (2026-11: matches wallet); — the exact `MARGIN_LOCAL_EXPR` of
 *              reports.sql.ts (grand_total − costs − delivery/call-center/RTO
 *              fees − itemised fees). Rate = delivered / (wfd+dip+delivered+
 *              returned), the Insights `SHIPPED_STATUSES` denominator.
 *   Returns  = fees owed on RETURNED orders (`rto_fee + fees_total`) — a
 *              returned order earns nobody a profit (order-apply.service.ts),
 *              so the loss IS the fees, same as the queue's "fees" badge.
 */

import { Prisma } from '../prisma/catalog/generated';
import type { OrderStatus } from './order-status';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
const ZERO = new D(0);

/** Statuses that count toward Total Revenue. */
export const REVENUE_EXCLUDED: readonly OrderStatus[] = [
  'cancelled',
  'duplicated',
  'returned',
];
/** The delivery/return-rate denominator — mirrors reports.sql `SHIPPED_STATUSES`. */
export const SHIPPED: readonly OrderStatus[] = [
  'wfd',
  'dip',
  'delivered',
  'returned',
];

export interface MoneyGroup {
  status: OrderStatus;
  currencyCode: string;
  exchangeRate: Dec;
  count: number;
  grandTotal: Dec | null;
  primaryCostTotal: Dec | null;
  liftCostTotal: Dec | null;
  freeGiftCost: Dec | null;
  deliveryFee: Dec | null;
  callcenterFee: Dec | null;
  rtoFee: Dec | null;
  feesTotal: Dec | null;
  /** Delivered Payment-ON group not yet "Set as paid" — earns nothing yet. */
  awaitingPayment?: boolean;
}

/** A pre-reduced group — what the rollup table stores and the fold consumes. */
export interface RollupGroup {
  status: OrderStatus;
  currencyCode: string;
  exchangeRate: Dec;
  count: number;
  grand: Dec;
  margin: Dec;
  retFees: Dec;
}

export interface MoneyBlock {
  count: number;
  /** Local-currency total; meaningful only when `currencyCode` is non-null. */
  localAmount: string;
  usdAmount: string;
  /** Single currency across the block → its code; mixed (or empty) → null. */
  currencyCode: string | null;
  currencySymbol: string | null;
}

export interface MoneySummary {
  revenue: MoneyBlock;
  earnings: MoneyBlock;
  returns: MoneyBlock;
  delivered: number;
  shipped: number;
}

const n = (v: Dec | null): Dec => v ?? ZERO;

/** Per-group margin, local currency — the `MARGIN_LOCAL_EXPR` of reports.sql. */
export function marginOf(g: MoneyGroup): Dec {
  if (g.awaitingPayment) return ZERO;
  return n(g.grandTotal)
    .minus(n(g.primaryCostTotal))
    .minus(n(g.liftCostTotal))
    .minus(n(g.freeGiftCost))
    .minus(n(g.deliveryFee))
    .minus(n(g.callcenterFee))
    .minus(n(g.rtoFee))
    .minus(n(g.feesTotal));
}

/** Fees owed on a returned group, local currency. */
export function returnFeesOf(g: MoneyGroup): Dec {
  return n(g.rtoFee).plus(n(g.feesTotal));
}

function block(
  groups: RollupGroup[],
  local: (g: RollupGroup) => Dec,
  symbolOf: (code: string) => string | null,
): MoneyBlock {
  let count = 0;
  let sumLocal = ZERO;
  let sumUsd = ZERO;
  const codes = new Set<string>();
  for (const g of groups) {
    count += g.count;
    const l = local(g);
    sumLocal = sumLocal.plus(l);
    // A zero/absent rate would divide by zero; 1 is the platform's own default.
    sumUsd = sumUsd.plus(g.exchangeRate.gt(0) ? l.div(g.exchangeRate) : l);
    codes.add(g.currencyCode);
  }
  const code = codes.size === 1 ? [...codes][0] : null;
  return {
    count,
    localAmount: sumLocal.toFixed(2),
    usdAmount: sumUsd.toFixed(2),
    currencyCode: code,
    currencySymbol: code ? symbolOf(code) : null,
  };
}

/** Live-scan rows → the shape the rollup stores, so both paths share one fold. */
export function toRollupGroup(g: MoneyGroup): RollupGroup {
  return {
    status: g.status,
    currencyCode: g.currencyCode,
    exchangeRate: g.exchangeRate,
    count: g.count,
    grand: n(g.grandTotal),
    margin: marginOf(g),
    retFees: returnFeesOf(g),
  };
}

export function foldMoneySummary(
  groups: MoneyGroup[],
  symbolOf: (code: string) => string | null,
): MoneySummary {
  return foldRollup(groups.map(toRollupGroup), symbolOf);
}

export function foldRollup(
  groups: RollupGroup[],
  symbolOf: (code: string) => string | null,
): MoneySummary {
  const revenue = groups.filter((g) => !REVENUE_EXCLUDED.includes(g.status));
  const delivered = groups.filter((g) => g.status === 'delivered');
  const returned = groups.filter((g) => g.status === 'returned');
  const sumCount = (gs: RollupGroup[]): number =>
    gs.reduce((a, g) => a + g.count, 0);
  // Earnings are NET, same as the wallet and Reports Margin profit: delivered
  // profit minus the fees returned orders still cost. The count stays "delivered".
  const earnings = block(
    [...delivered, ...returned],
    (g) => (g.status === 'returned' ? g.retFees.negated() : g.margin),
    symbolOf,
  );
  earnings.count = sumCount(delivered);
  return {
    revenue: block(revenue, (g) => g.grand, symbolOf),
    earnings,
    returns: block(returned, (g) => g.retFees, symbolOf),
    delivered: sumCount(delivered),
    shipped: sumCount(groups.filter((g) => SHIPPED.includes(g.status))),
  };
}
