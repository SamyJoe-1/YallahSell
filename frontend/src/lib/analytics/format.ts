/**
 * Number formatting for reports.
 *
 * All formatters are locale-pinned to `en-US` rather than the browser locale.
 * A report is a document people compare side by side and paste into a sheet;
 * having the same figure read `1,240.50` on one machine and `1.240,50` on the
 * next makes those comparisons silently wrong.
 */

import { symbolLabel } from "@/lib/currency";

const INT = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const DEC1 = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const MONEY = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
/** Exact money: no decimals when whole, up to 2 when they exist (3,219.5 / 71.83 / 655). */
const MONEY_EXACT = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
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

/**
 * Currency-aware money, for the pages wired to real data where the figure is
 * NOT always USD.
 *
 * The owner's rule: report in the order's own local currency, and only fall
 * back to USD when a selection spans more than one. The backend resolves which,
 * and hands the frontend the amount, the ISO code AND the display glyph
 * (`country.currencySymbol` — the same source orders / catalog / landing use).
 *
 * ALWAYS prefer that glyph. `CURRENCY_PREFIX` is only a last-resort fallback for
 * the rare call site that still has a bare code and no symbol; it is NOT a
 * second source of truth — do not extend it, fix the data instead.
 */
const CURRENCY_PREFIX: Record<string, string> = {
  USD: "$",
  EUR: "€",
  GBP: "£",
  TRY: "₺",
};

export function currencyPrefix(code: string): string {
  return CURRENCY_PREFIX[code?.toUpperCase()] ?? code;
}

/**
 * The glyph goes AFTER the amount, one space: `1,240 ر.س`, `1.2M ₺`, `84 $`.
 * (Owner's call — a single rule beats "prefix for $/€, suffix for the rest".)
 */
export function fmtMoney(
  value: number | string,
  currency = "USD",
  opts: { compact?: boolean; cents?: boolean; exact?: boolean; symbol?: string | null } = {},
): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(n)) return "—";
  const sym = symbolLabel(
    (opts.symbol && opts.symbol !== currency
      ? opts.symbol
      : currencyPrefix(currency)
    ).trim(),
  );
  if (opts.compact) {
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return `${DEC1.format(n / 1_000_000)}M ${sym}`;
    if (abs >= 10_000) return `${DEC1.format(n / 1_000)}k ${sym}`;
  }
  if (opts.exact && !opts.cents) return `${MONEY_EXACT.format(n)} ${sym}`;
  return `${(opts.cents ? MONEY_2 : MONEY).format(
    opts.cents ? n : Math.round(n),
  )} ${sym}`;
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

/** Minutes as `4m 12s` — call-center handling times. */
export function duration(minutes: number): string {
  const total = Math.round(minutes * 60);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return m > 0 ? `${m}m ${`${s}`.padStart(2, "0")}s` : `${s}s`;
}

/**
 * Seconds as the largest two units that matter: `45s`, `12m 30s`, `3h 12m`,
 * `2d 4h`. Operation Performance spans a 10-second call-center handle and a
 * two-week return, so one fixed unit would read as `0.0d` or `1209600s`.
 * `null` (nothing measured) is a dash, never `0s`.
 */
export function fmtSeconds(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return "—";
  const t = Math.max(0, Math.round(seconds));
  const d = Math.floor(t / 86_400);
  const h = Math.floor((t % 86_400) / 3_600);
  const m = Math.floor((t % 3_600) / 60);
  const s = t % 60;
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`;
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
  if (m > 0) return s > 0 ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

/**
 * Lift as a fraction of the PRIMARY price. `revenue` is the final-price total,
 * `lift` the part of it above the primary, so primary = revenue - lift.
 * Returns null when there is no primary to divide by.
 */
export function liftFraction(lift: number | string, revenue: number | string): number | null {
  const primary = Number(revenue) - Number(lift);
  return Number.isFinite(primary) && primary > 0 ? Number(lift) / primary : null;
}
