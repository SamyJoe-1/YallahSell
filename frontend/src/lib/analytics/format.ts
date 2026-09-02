/**
 * Number formatting for reports.
 *
 * All formatters are locale-pinned to `en-US` rather than the browser locale.
 * A report is a document people compare side by side and paste into a sheet;
 * having the same figure read `1,240.50` on one machine and `1.240,50` on the
 * next makes those comparisons silently wrong.
 */

const INT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const DEC1 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const MONEY = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const MONEY_2 = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function num(n: number): string {
  return INT.format(Math.round(n));
}

export function money(n: number, cents = false): string {
  return `$${cents ? MONEY_2.format(n) : MONEY.format(Math.round(n))}`;
}

/** `$1.24M`, `$18.4k` — for KPI headlines, where width is the constraint. */
export function moneyCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `$${DEC1.format(n / 1_000_000)}M`;
  if (abs >= 10_000) return `$${DEC1.format(n / 1_000)}k`;
  return money(n);
}

export function compact(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${DEC1.format(n / 1_000_000)}M`;
  if (abs >= 10_000) return `${DEC1.format(n / 1_000)}k`;
  return num(n);
}

/**
 * `pct(0.4213)` → `42.1%`. Takes a FRACTION, never an already-scaled number.
 *
 * The "<0.1%" floor is tested against the SCALED value. Testing the fraction
 * instead — which an earlier version did — meant everything under 5% collapsed
 * to "<0.1%", so a 1.0% checkout-abandonment rate was reported as effectively
 * zero. A formatter that rounds a real number away is worse than no formatter.
 */
export function pct(fraction: number, digits = 1): string {
  if (!Number.isFinite(fraction)) return "—";
  const value = fraction * 100;
  const floor = Math.pow(10, -digits);
  if (value > 0 && value < floor) return `<${floor.toFixed(digits)}%`;
  if (value < 0 && value > -floor) return `>-${floor.toFixed(digits)}%`;
  return `${value.toFixed(digits)}%`;
}

/** Safe ratio — returns 0 rather than NaN/Infinity on an empty denominator. */
export function ratio(a: number, b: number): number {
  return b > 0 ? a / b : 0;
}

/**
 * Period-over-period delta as a fraction. `null` when the baseline is zero:
 * "+∞%" and "+100%" are both lies when you went from nothing to something, and
 * the card renders "new" instead.
 */
export function delta(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}

export function signed(fraction: number, digits = 1): string {
  const s = (fraction * 100).toFixed(digits);
  return `${fraction > 0 ? "+" : ""}${s}%`;
}

/** Minutes as `4m 12s` — call-centre handling times. */
export function duration(minutes: number): string {
  const total = Math.round(minutes * 60);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${`${s}`.padStart(2, "0")}s` : `${s}s`;
}
