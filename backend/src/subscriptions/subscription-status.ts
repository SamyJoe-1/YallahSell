import { Prisma } from '../prisma/catalog/generated';

/**
 * Pure rules of agency subscriptions (131) — no I/O, fully unit-tested.
 *
 * Dates are `YYYY-MM-DD` strings in UTC (a subscription is a calendar date, not
 * an instant) so no timezone can shift an expiry by a day.
 */

export type ChargeStatus = 'due' | 'submitted' | 'paid' | 'rejected' | 'void';
export type SubPeriod = 'monthly' | 'yearly' | 'manual';

/**
 * The ONLY legal charge edges.
 *   due       → submitted   the agency claims it paid
 *   submitted → paid        staff approve the claim
 *   submitted → rejected    staff reject it (a fresh `due` is created beside it)
 *   due       → paid        staff record a payment received outside the claim flow
 *   due|submitted → void    the subscription was closed
 * `paid`, `rejected` and `void` are terminal.
 */
const EDGES: Readonly<Record<ChargeStatus, readonly ChargeStatus[]>> = {
  due: ['submitted', 'paid', 'void'],
  submitted: ['paid', 'rejected', 'void'],
  paid: [],
  rejected: [],
  void: [],
};

export function canMove(from: ChargeStatus, to: ChargeStatus): boolean {
  return EDGES[from].includes(to);
}

/** Open = still needs a decision; at most ONE per subscription (uq_asc_open). */
export const isOpen = (s: ChargeStatus): boolean => s === 'due' || s === 'submitted';

export const YMD = /^\d{4}-\d{2}-\d{2}$/;

export function parseYmd(v: string): Date {
  if (!YMD.test(v)) throw new Error(`bad date ${v}`);
  const d = new Date(`${v}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || toYmd(d) !== v) throw new Error(`bad date ${v}`);
  return d;
}

export function toYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Calendar addition that clamps the day (31 Jan + 1 month = 28/29 Feb), never rolls into March. */
export function addMonths(ymd: string, months: number): string {
  const d = parseYmd(ymd);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth() + months;
  const day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return toYmd(new Date(Date.UTC(y, m, Math.min(day, last))));
}

export function addPeriod(ymd: string, period: SubPeriod): string {
  if (period === 'monthly') return addMonths(ymd, 1);
  if (period === 'yearly') return addMonths(ymd, 12);
  throw new Error('manual periods have no automatic length');
}

/** Whole days from `today` to `expires` (negative = expired). */
export function daysLeft(expires: string, today: string): number {
  return Math.round((parseYmd(expires).getTime() - parseYmd(today).getTime()) / 86_400_000);
}

/** Approval extends from the LATER of the old expiry and today, never from the past. */
export function nextExpiry(oldExpiry: string, today: string, period: SubPeriod): string {
  const from = daysLeft(oldExpiry, today) >= 0 ? oldExpiry : today;
  return addPeriod(from, period);
}

/** Can the agency submit a payment claim? Open charge is `due` and expiry is ≤ 7 days away (or past). */
export function canPay(chargeStatus: ChargeStatus | null, left: number): boolean {
  return chargeStatus === 'due' && left <= 7;
}

/**
 * The notification stage for `left` days: 1 = 7 days, 2 = 3 days, 3 = expiry
 * day, 4 = expired. 0 = nothing to say yet. Monotonic, so a stage fires once.
 */
export function stageFor(left: number): 0 | 1 | 2 | 3 | 4 {
  if (left < 0) return 4;
  if (left === 0) return 3;
  if (left <= 3) return 2;
  if (left <= 7) return 1;
  return 0;
}

/** USD at the stored rate, half-up 2dp — the same rule as every other `toBase`. */
export function toBase(amountSrc: Prisma.Decimal, rate: Prisma.Decimal): Prisma.Decimal {
  return rate.isZero()
    ? amountSrc.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    : amountSrc.div(rate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}
