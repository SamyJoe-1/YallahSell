/**
 * POS Fees. PURE — no Prisma, no injection, no I/O.
 *
 * A fixed percentage of the order's FINAL price, charged once on every order
 * whose COD the company collects (Payment ON) at the moment it is Set as paid.
 * It is NOT a fee-profile line: the percentage lives in the server environment
 * (`POS_FEES_PERCENT`), never in the database, and 0 / unset / invalid = no fee.
 *
 * It rides the existing fee machinery as ONE `order_fees` row (`order.pos`):
 * that row is summed into `orders.fees_total`, which the wallet ledger, the
 * wallet cards, the owner rollup, reports and the "Fees Details" lists already
 * read — so every one of them agrees by construction, with no second code path
 * to drift. The amount is frozen on the row when it is written (changing the
 * env later never rewrites a settled order), and a Reset reverses it with the
 * rest of the ledger.
 *
 * Who pays: drop-shipping, logistic and full-operation orders whose COD we handle
 * (Payment ON), regardless of fee-free or an agency paying the other fees; it is
 * ALWAYS taken from the merchant's COD payout. NEVER call-center
 * orders (nor a private drop profile that runs the call-center phase alone).
 */
import { Prisma } from '../prisma/catalog/generated';
import { machineType, phasesOf } from './drop-phases';
import type { OrderStatus, OrderType } from './order-status';

const D = Prisma.Decimal;

export const POS_FEE_KEY = 'order.pos';
export const POS_FEE_LABEL = 'POS Fees';

/** The configured percentage as a Decimal; 0 for unset, non-numeric, negative or > 100. */
export function posFeePercent(
  raw: string | undefined = process.env.POS_FEES_PERCENT,
): Prisma.Decimal {
  const s = (raw ?? '').trim().replace(/%$/, '');
  if (s === '' || !/^\d+(\.\d+)?$/.test(s)) return new D(0);
  const v = new D(s);
  return v.gt(100) ? new D(0) : v;
}

/** `base × percent / 100`, rounded half-up to 2dp — rounded once, at the end. */
export function posFeeAmount(
  base: Prisma.Decimal,
  percent: Prisma.Decimal,
): Prisma.Decimal {
  if (base.lte(0) || percent.lte(0)) return new D(0);
  return base.mul(percent).div(100).toDecimalPlaces(2, D.ROUND_HALF_UP);
}

export interface PosFeeSubject {
  type: OrderType;
  status: OrderStatus;
  financeManaged: boolean;
  callCenterOn?: boolean | null;
  logisticOn?: boolean | null;
}

/**
 * Does this order owe POS Fees when its money settles? Delivered and Payment ON
 * (we hold the COD) — NOTHING else exempts it: not fee-free, not an agency payer.
 * Only a call-center workflow is out (it never holds goods or COD).
 */
export function posFeeApplies(o: PosFeeSubject): boolean {
  if (o.status !== 'delivered' || !o.financeManaged) return false;
  if (o.type === 'call_center') return false;
  return machineType(o.type, phasesOf(o)) !== 'call_center';
}

/**
 * Same rule for an order that has NOT delivered yet — the Estimated Revenue
 * projection (open Payment-ON order) needs the fee that WILL be charged.
 */
export function posFeeAppliesWhenOpen(
  o: Omit<PosFeeSubject, 'status'>,
): boolean {
  return posFeeApplies({ ...o, status: 'delivered' });
}
