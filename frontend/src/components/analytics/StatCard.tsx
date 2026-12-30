"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { CardTrend } from "./CardTrend";
import { signed } from "@/lib/analytics/format";

export type Tone = "brand" | "success" | "amber" | "violet" | "sky" | "danger";

/**
 * Tinted tile per concept. The headline number carries its period-over-period
 * delta INLINE beside it, and the whole freed bottom of the card is an
 * interactive trend chart whose buckets sum to that number.
 */
export const TONES: Record<Tone, { tile: string; text: string; stroke: string }> = {
  brand: { tile: "bg-primary-50 dark:bg-primary-500/10", text: "text-primary-700 dark:text-primary-300", stroke: "#2563ff" },
  success: { tile: "bg-emerald-50 dark:bg-emerald-500/10", text: "text-emerald-700 dark:text-emerald-300", stroke: "#16a34a" },
  amber: { tile: "bg-amber-50 dark:bg-amber-500/10", text: "text-amber-700 dark:text-amber-300", stroke: "#fa9c1b" },
  violet: { tile: "bg-violet-50 dark:bg-violet-500/10", text: "text-violet-700 dark:text-violet-300", stroke: "#8b5cf6" },
  sky: { tile: "bg-sky-50 dark:bg-sky-500/10", text: "text-sky-700 dark:text-sky-300", stroke: "#0ea5e9" },
  danger: { tile: "bg-red-50 dark:bg-red-500/10", text: "text-red-700 dark:text-red-300", stroke: "#ef4444" },
};

export interface StatCardProps {
  label: string;
  value: string;
  /** Small qualifier after the label. Keep it very short. */
  sub?: string;
  /** Period-over-period change as a FRACTION. `null` = no prior period. */
  delta?: number | null;
  /** Hide the delta chip entirely (a card that is not a measurement over time). */
  hasDelta?: boolean;
  /** Set when a RISE is bad (returns, cost) — the chip is coloured by outcome. */
  invertDelta?: boolean;
  tone?: Tone;
  /** The bucket values for this metric — drawn as the card's interactive chart. */
  trend?: number[];
  /** Bucket labels aligned to `trend`. Missing entries fall back to the index. */
  trendLabels?: string[];
  /** Formats a bucket value in the chart tooltip. */
  format?: (n: number) => string;
  /**
   * One muted line under the chart. `/reports` omits it (the owner's spec:
   * numbers, not sentences); the mock sibling pages still pass their "so what".
   */
  footnote?: string;
  /** Small muted text on the value's own line. */
  beside?: string;
  /** The lift line shown directly under the value (revenue cards). */
  lift?: React.ReactNode;
}

export function StatCard({
  label,
  value,
  sub,
  delta,
  hasDelta = true,
  invertDelta,
  tone = "brand",
  trend,
  trendLabels,
  format = (n) => n.toLocaleString("en-US"),
  footnote,
  beside,
  lift,
}: StatCardProps) {
  const t = TONES[tone];
  const up = (delta ?? 0) > 0;
  const good = delta == null ? null : invertDelta ? !up : up;
  const flat = delta != null && Math.abs(delta) < 0.0005;

  const points = React.useMemo(
    () =>
      (trend ?? []).map((v, i) => ({
        label: trendLabels?.[i] ?? String(i + 1),
        value: v,
      })),
    [trend, trendLabels],
  );

  return (
    <div
      className={cn(
        "cs-stat-card relative flex flex-col gap-2 overflow-hidden rounded-[var(--radius-lg)] p-3.5",
        t.tile,
      )}
    >
      <p className={cn("min-w-0 text-xs font-semibold", t.text)}>
        {label}
        {sub && <span className="font-normal text-[var(--text-muted)]"> · {sub}</span>}
      </p>

      {/*
        Value and delta on ONE line — the "did it go up" answer sits against the
        number it is about, not two rows below it.
      */}
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span
          className={cn("font-display font-extrabold leading-none tabular-nums", t.text)}
          style={{ fontSize: "clamp(19px, 2.1vw, 27px)" }}
        >
          {value}
        </span>
        {beside && <span className="min-w-0 flex-1 text-[11px] leading-tight text-[var(--text-muted)]">{beside}</span>}
        {hasDelta && delta != null && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[11px] font-bold tabular-nums",
              flat
                ? "bg-neutral-500/12 text-[var(--text-muted)]"
                : good
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-500/15 text-red-700 dark:text-red-300",
            )}
          >
            {!flat && <Arrow up={up} />}
            {signed(delta)}
          </span>
        )}
      </div>

      {lift && <div className="-mt-1">{lift}</div>}

      {trend && trend.length > 1 && (
        <CardTrend data={points} color={t.stroke} format={format} />
      )}

      {footnote && (
        <p className="text-[11px] leading-snug text-[var(--text-muted)]">{footnote}</p>
      )}
    </div>
  );
}

function Arrow({ up }: { up: boolean }) {
  return (
    <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden className={up ? "" : "rotate-180"}>
      <path d="M6 2.5 10 8H2z" fill="currentColor" />
    </svg>
  );
}
