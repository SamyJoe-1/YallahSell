"use client";

import * as React from "react";
import { pct } from "@/lib/analytics/format";

/** Generic fallback colour rule — for rates that are NOT one of the three named bands below (e.g. answer rate). */
export const BAND = { bad: 0.3, good: 0.7 } as const;

export function bandClass(rate: number, invert = false): string {
  const good = invert ? rate <= BAND.bad : rate >= BAND.good;
  const bad = invert ? rate >= BAND.good : rate <= BAND.bad;
  if (good) return "text-emerald-600 dark:text-emerald-400";
  if (bad) return "text-red-600 dark:text-red-400";
  return "text-amber-600 dark:text-amber-400";
}

/**
 * Named threshold bands for the three rates that must read the SAME on
 * `/reports` and `/insights` (owner's fixed thresholds, on a 0–100 scale):
 *
 *   delivery      <= 45 bad · > 45 and <= 55 warning · > 55 good
 *   rto           <= 45 good · > 45 and <= 55 warning · > 55 bad  (inverted: lower is better)
 *   confirmation  <= 45 bad · > 45 and <= 70 warning · > 70 good
 *
 * Every card / table / chart / tooltip that renders one of these three rates
 * must colour it through {@link rateBandClass} (or the `kind` prop on
 * {@link RateCell}) rather than inventing its own thresholds.
 */
export type RateBandKind = "delivery" | "rto" | "confirmation";

const RATE_BANDS: Record<RateBandKind, { bad: number; good: number; invert: boolean }> = {
  delivery: { bad: 45, good: 55, invert: false },
  rto: { bad: 55, good: 45, invert: true },
  confirmation: { bad: 45, good: 70, invert: false },
};

const GOOD_CLASS = "text-emerald-600 dark:text-emerald-400";
const WARN_CLASS = "text-amber-600 dark:text-amber-400";
const BAD_CLASS = "text-red-600 dark:text-red-400";

/** `fraction` is 0..1 (the values every rate on these pages is stored as). */
export function rateBandClass(kind: RateBandKind, fraction: number): string {
  const pctValue = fraction * 100;
  const { bad, good, invert } = RATE_BANDS[kind];
  if (invert) {
    if (pctValue <= good) return GOOD_CLASS;
    if (pctValue <= bad) return WARN_CLASS;
    return BAD_CLASS;
  }
  if (pctValue <= bad) return BAD_CLASS;
  if (pctValue <= good) return WARN_CLASS;
  return GOOD_CLASS;
}

/** Hex colours for contexts that need a fill/stroke rather than a text class (gauges, chart dots). */
export function rateBandHex(kind: RateBandKind, fraction: number): string {
  const cls = rateBandClass(kind, fraction);
  if (cls === GOOD_CLASS) return "#16a34a";
  if (cls === WARN_CLASS) return "#d97706";
  return "#ef4444";
}

/** `RadialGauge`'s `thresholds`/`invert` props for one of the three named bands. */
export function gaugeThresholds(kind: RateBandKind): { thresholds: { bad: number; good: number }; invert: boolean } {
  const b = RATE_BANDS[kind];
  return { thresholds: { bad: b.bad / 100, good: b.good / 100 }, invert: b.invert };
}

/**
 * A rate with no denominator renders as a dash, never a red 0%.
 *
 * `kind` selects one of the three named bands (delivery / rto / confirmation)
 * when this cell renders one of them; omitted falls back to the generic
 * `BAND` (e.g. answer rate, which has no owner-specified thresholds).
 */
export function RateCell({
  value,
  denom,
  invert,
  kind,
  className,
}: {
  value: number;
  denom: number;
  invert?: boolean;
  kind?: RateBandKind;
  className?: string;
}) {
  if (denom <= 0) {
    return <span className="tabular-nums text-[var(--text-muted)]">—</span>;
  }
  const cls = kind ? rateBandClass(kind, value) : bandClass(value, invert);
  return (
    <span className={`tabular-nums ${cls} ${className ?? ""}`}>
      {pct(value)}
    </span>
  );
}
