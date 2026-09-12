"use client";

import * as React from "react";
import { pct } from "@/lib/analytics/format";

/** One colour rule for every rate on the real-data report pages. */
export const BAND = { bad: 0.3, good: 0.7 } as const;

export function bandClass(rate: number, invert = false): string {
  const good = invert ? rate <= BAND.bad : rate >= BAND.good;
  const bad = invert ? rate >= BAND.good : rate <= BAND.bad;
  if (good) return "text-emerald-600 dark:text-emerald-400";
  if (bad) return "text-red-600 dark:text-red-400";
  return "text-amber-600 dark:text-amber-400";
}

/** A rate with no denominator renders as a dash, never a red 0%. */
export function RateCell({
  value,
  denom,
  invert,
  className,
}: {
  value: number;
  denom: number;
  invert?: boolean;
  className?: string;
}) {
  if (denom <= 0) {
    return <span className="tabular-nums text-[var(--text-muted)]">—</span>;
  }
  return (
    <span className={`tabular-nums ${bandClass(value, invert)} ${className ?? ""}`}>
      {pct(value)}
    </span>
  );
}
