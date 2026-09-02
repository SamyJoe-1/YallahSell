"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { bandOf, type Band } from "@/lib/analytics/agents";

const BAND_STYLE: Record<Band, { text: string; bar: string; chip: string }> = {
  over: {
    text: "text-emerald-600 dark:text-emerald-400",
    bar: "bg-emerald-500",
    chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  on: {
    text: "text-primary-600 dark:text-primary-300",
    bar: "bg-primary-500",
    chip: "bg-primary-500/15 text-primary-700 dark:text-primary-300",
  },
  near: {
    text: "text-amber-600 dark:text-amber-400",
    bar: "bg-amber-500",
    chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  under: {
    text: "text-red-600 dark:text-red-400",
    bar: "bg-red-500",
    chip: "bg-red-500/15 text-red-700 dark:text-red-300",
  },
};

/**
 * Attainment against quota: a bar clipped at 100% plus the number.
 *
 * The BAR STOPS AT THE QUOTA and overflow is shown as a separate tick past the
 * line, so 100% is a fixed, comparable position down the whole column. A bar
 * scaled to the largest performer instead would move the "made quota" mark from
 * row to row, and the one thing this column has to answer at a glance is who is
 * over the line.
 */
export function AttainmentCell({
  actual,
  target,
  compact,
}: {
  actual: number;
  target: number;
  /** Drop the actual/target caption — for dense grids. */
  compact?: boolean;
}) {
  const ratio = target > 0 ? actual / target : 0;
  const style = BAND_STYLE[bandOf(ratio)];
  const filled = Math.min(1, ratio);
  const over = Math.min(1, Math.max(0, ratio - 1));

  return (
    <div className="flex min-w-[104px] flex-col items-end gap-1">
      <span className={cn("text-[12.5px] font-bold tabular-nums", style.text)}>
        {(ratio * 100).toFixed(0)}%
      </span>
      <span
        className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
        role="img"
        aria-label={`${(ratio * 100).toFixed(0)}% of target`}
      >
        <span className={cn("absolute inset-y-0 start-0 rounded-full", style.bar)} style={{ width: `${filled * 100}%` }} />
        {over > 0 && (
          // Overflow drawn as a lighter overlay on the last stretch, so beating
          // quota by 40% looks different from beating it by 2%.
          <span
            className={cn("absolute inset-y-0 end-0 rounded-full opacity-45", style.bar)}
            style={{ width: `${Math.max(over * 60, 6)}%` }}
          />
        )}
      </span>
      {!compact && (
        <span className="text-[10.5px] tabular-nums text-[var(--text-muted)]">
          {actual.toLocaleString("en-US")} / {target.toLocaleString("en-US")}
        </span>
      )}
    </div>
  );
}

/** The band as a word — used where a bar would be noise (the detail grid). */
export function BandChip({ actual, target }: { actual: number; target: number }) {
  const ratio = target > 0 ? actual / target : 0;
  const band = bandOf(ratio);
  const label = band === "over" ? "Over" : band === "on" ? "On target" : band === "near" ? "Near" : "Under";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-1.5 py-px text-[10.5px] font-bold",
        BAND_STYLE[band].chip,
      )}
    >
      {label}
    </span>
  );
}
