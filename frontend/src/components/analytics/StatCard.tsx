"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Sparkline } from "@/components/charts";
import { signed } from "@/lib/analytics/format";

export type Tone = "brand" | "success" | "amber" | "violet" | "sky" | "danger";

/**
 * Tinted tile per concept, same treatment as the wallet cards, extended with
 * the two things a report card needs: a period-over-period delta and the trend
 * that produced it.
 */
const TONES: Record<Tone, { tile: string; text: string; stroke: string }> = {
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
  /** Small qualifier after the label ("delivered", "vs shipped"). */
  sub?: string;
  /**
   * Period-over-period change as a FRACTION. `null` renders "no prior period"
   * (there IS a comparison, and it is empty).
   */
  delta?: number | null;
  /**
   * Set false for a card that is not a measurement over time ("Top performer").
   * Printing "no prior period" under a person name answers a question nobody
   * asked, and four cards of it reads as broken data.
   */
  hasDelta?: boolean;
  /**
   * Set when a RISE is bad (returns, cancellations, cost). The delta chip is
   * coloured by outcome, not by sign — a green "+18%" on the return-rate card
   * is the kind of thing that gets a dashboard quietly ignored.
   */
  invertDelta?: boolean;
  tone?: Tone;
  /** Trend for the current window; drawn as the card's sparkline. */
  trend?: number[];
  icon?: React.ReactNode;
  /** One line under the value — the "so what". */
  footnote?: string;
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
  icon,
  footnote,
}: StatCardProps) {
  const t = TONES[tone];
  const up = (delta ?? 0) > 0;
  const good = delta == null ? null : invertDelta ? !up : up;
  const flat = delta != null && Math.abs(delta) < 0.0005;

  return (
    <div
      className={cn(
        "cs-stat-card relative flex flex-col justify-between overflow-hidden rounded-[var(--radius-lg)] p-3.5",
        t.tile,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className={cn("min-w-0 text-xs font-semibold", t.text)}>
          {label}
          {sub && <span className="font-normal text-[var(--text-muted)]"> · {sub}</span>}
        </p>
        {icon && <span className={cn("shrink-0 opacity-20", t.text)}>{icon}</span>}
      </div>

      {/*
        The value gets a ROW OF ITS OWN, with the delta and the sparkline
        below it. Sitting the three side by side fits at 1600px and truncates
        at 1280 — and a KPI card rendering "$1..." is not a smaller version of
        the number, it is the absence of it. `text-[clamp()]` keeps the
        headline proportional to the card instead of to the breakpoint.
      */}
      <p
        className={cn("mt-2 font-display font-extrabold leading-none tabular-nums", t.text)}
        style={{ fontSize: "clamp(19px, 2.1vw, 27px)" }}
      >
        {value}
      </p>

      <div className="mt-2 flex items-end justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
          {hasDelta && (
            <>
              {delta == null ? (
                <span className="text-[11px] font-medium text-[var(--text-muted)]">no prior period</span>
              ) : (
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
              <span className="text-[11px] text-[var(--text-muted)]">vs prev.</span>
            </>
          )}
        </div>

        {trend && trend.length > 1 && (
          <Sparkline
            values={trend}
            color={t.stroke}
            width={72}
            height={28}
            className="hidden shrink-0 opacity-90 sm:block"
          />
        )}
      </div>

      {footnote && <p className="mt-2 text-[11px] leading-snug text-[var(--text-muted)]">{footnote}</p>}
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
