/**
 * Phase switches of a PRIVATE drop-shipping profile. Pure — no Prisma, no I/O.
 *
 * A private (`public = 0`) profile with `operation = 'dropshipping'` may turn the
 * call-centre phase or the logistics phase off for one marketer. The order keeps
 * `type = 'drop_shipping'` (platform stock, platform settlement) — only the
 * WORKFLOW and the fee legs follow the switches.
 *
 * ▲ A drop-shipping order with NO profile is the default product and is
 *   untouched by anything in this file: both phases on, fees from
 *   `country_fees`. Every function here returns the old answer for that case.
 */
import { Prisma } from '../prisma/catalog/generated';
import type { OrderType } from './order-status';

export interface DropPhases {
  callCenterOn: boolean;
  logisticOn: boolean;
}

export const BOTH_ON: DropPhases = { callCenterOn: true, logisticOn: true };

/**
 * The switches of an order row / apply context. Rows that predate 098 (or specs
 * building a bare context) carry neither field, which reads as both ON.
 */
export function phasesOf(o: {
  callCenterOn?: boolean | null;
  logisticOn?: boolean | null;
}): DropPhases {
  return {
    callCenterOn: o.callCenterOn ?? true,
    logisticOn: o.logisticOn ?? true,
  };
}

export interface DropProfileRef extends DropPhases {
  id: number;
}

/**
 * The three `orders` columns a private profile stamps at creation. With no
 * profile it yields the column defaults, so the INSERT is byte-equivalent to
 * the pre-098 one.
 */
export function dropColumns(p: DropProfileRef | null): {
  dropProfileId: number | null;
  callCenterOn: boolean;
  logisticOn: boolean;
} {
  return p
    ? { dropProfileId: p.id, callCenterOn: p.callCenterOn, logisticOn: p.logisticOn }
    : { dropProfileId: null, callCenterOn: true, logisticOn: true };
}

/** At least one phase must run — an order with neither has nothing to do. */
export function phasesValid(p: DropPhases): boolean {
  return p.callCenterOn || p.logisticOn;
}

/**
 * Which type's STATE MACHINE (edges, stock point, billing point) this order
 * walks. Everything that is not the workflow — stock pool, settlement maths,
 * dispatch sub-stage, labels — keeps using the REAL type.
 *
 *   both on          drop_shipping   (unchanged)
 *   logistics only   logistic        pending → wfd, no call centre
 *   call centre only call_center     ends at confirmed, no goods
 */
export function machineType(type: OrderType, p: DropPhases): OrderType {
  if (type !== 'drop_shipping') return type;
  if (p.callCenterOn && p.logisticOn) return 'drop_shipping';
  if (p.logisticOn) return 'logistic';
  if (p.callCenterOn) return 'call_center';
  throw new Error('A drop-shipping order needs at least one phase switched on');
}

/** Does a call-centre-only drop-shipping order move goods or money? No. */
export function holdsGoodsAndMoney(p: DropPhases): boolean {
  return p.logisticOn;
}

type Details = Record<string, Record<string, string>> | null | undefined;

export interface ProfileLegs {
  /** Replaces `country_fees.delivery_fee`. */
  deliveryFee: string;
  /** Replaces `country_fees.rto_fee`. */
  rtoFee: string;
  /** Replaces `country_fees.callcenter_fee`. */
  callcenterFee: string;
}

/** Sum decimal strings exactly (Decimal, never doubles). Absent key = 0. */
function sum(group: Record<string, string>, keys: readonly string[]): string {
  return keys
    .reduce((s, k) => s.add(new Prisma.Decimal(group[k] ?? '0')), new Prisma.Decimal(0))
    .toString();
}

/**
 * The three settlement legs of a private profile — the fees EACH OUTCOME
 * charges, using the same triggers `fee-options.ts` documents for service
 * profiles. Key absent = not charged, and a switched-off phase charges nothing
 * even if a stale amount is still stored in the document.
 *
 *   delivered → delivery leg    = logistic / order.delivered + order.fulfilled
 *               call-centre leg = call_center / order.confirmed + order.handling
 *   returned  → RTO leg         = logistic / order.returned + order.fulfilled
 *                                 + order.rto_unpacking
 *               (no call-centre leg on a return — owner: the call centre is
 *                paid on delivery only)
 *
 * Fulfillment is billed on delivered OR returned, so it sits in both legs.
 */
export function profileLegs(details: Details, p: DropPhases): ProfileLegs {
  const cc = details?.call_center ?? {};
  const lg = details?.logistic ?? {};
  return {
    callcenterFee: p.callCenterOn
      ? sum(cc, ['order.confirmed', 'order.handling'])
      : '0',
    deliveryFee: p.logisticOn
      ? sum(lg, ['order.delivered', 'order.fulfilled'])
      : '0',
    rtoFee: p.logisticOn
      ? sum(lg, ['order.returned', 'order.fulfilled', 'order.rto_unpacking'])
      : '0',
  };
}
