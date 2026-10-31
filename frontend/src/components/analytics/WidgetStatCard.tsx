"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import type { Tone } from "./StatCard";

/**
 * StatCard's sibling for Operation Performance: the SAME tinted tile, label
 * row and headline number, but the bottom of the card holds 1–5 small coloured
 * widgets instead of a trend line. Kept as its own component (not a StatCard
 * prop) because the trend chart and the widget grid compete for the same space
 * and a card is one or the other.
 */
const TONES: Record<Tone, { tile: string; text: string }> = {
  brand: { tile: "bg-primary-50 dark:bg-primary-500/10", text: "text-primary-700 dark:text-primary-300" },
  success: { tile: "bg-emerald-50 dark:bg-emerald-500/10", text: "text-emerald-700 dark:text-emerald-300" },
  amber: { tile: "bg-amber-50 dark:bg-amber-500/10", text: "text-amber-700 dark:text-amber-300" },
  violet: { tile: "bg-violet-50 dark:bg-violet-500/10", text: "text-violet-700 dark:text-violet-300" },
  sky: { tile: "bg-sky-50 dark:bg-sky-500/10", text: "text-sky-700 dark:text-sky-300" },
  danger: { tile: "bg-red-50 dark:bg-red-500/10", text: "text-red-700 dark:text-red-300" },
};

export type WidgetTone = "secondary" | "primary" | "success" | "warning" | "danger" | "info";

const WIDGET_TONES: Record<WidgetTone, { box: string; text: string; dot: string }> = {
  secondary: {
    box: "border-neutral-300/60 bg-white/70 dark:border-neutral-500/30 dark:bg-white/5",
    text: "text-neutral-600 dark:text-neutral-300",
    dot: "bg-neutral-400",
  },
  primary: {
    box: "border-primary-200 bg-white/70 dark:border-primary-400/25 dark:bg-primary-500/10",
    text: "text-primary-700 dark:text-primary-300",
    dot: "bg-primary-500",
  },
  success: {
    box: "border-emerald-200 bg-white/70 dark:border-emerald-400/25 dark:bg-emerald-500/10",
    text: "text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  warning: {
    box: "border-amber-200 bg-white/70 dark:border-amber-400/25 dark:bg-amber-500/10",
    text: "text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  danger: {
    box: "border-red-200 bg-white/70 dark:border-red-400/25 dark:bg-red-500/10",
    text: "text-red-700 dark:text-red-300",
    dot: "bg-red-500",
  },
  info: {
    box: "border-sky-200 bg-white/70 dark:border-sky-400/25 dark:bg-sky-500/10",
    text: "text-sky-700 dark:text-sky-300",
    dot: "bg-sky-500",
  },
};

export interface CardWidget {
  key: string;
  label: string;
  value: string;
  /** One short muted line under the value — a rate, a count. */
  sub?: string;
  tone: WidgetTone;
  /** Replaces the tone dot — e.g. the spinning "still working on it" mark. */
  icon?: React.ReactNode;
  /** Spell the number out on hover (the exact count behind an average). */
  title?: string;
}

export function WidgetStatCard({
  label,
  sub,
  value,
  tone = "brand",
  widgets,
}: {
  label: string;
  sub?: string;
  value: string;
  tone?: Tone;
  widgets: CardWidget[];
}) {
  const t = TONES[tone];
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
      <span
        className={cn("font-display font-extrabold leading-none tabular-nums", t.text)}
        style={{ fontSize: "clamp(19px, 2.1vw, 27px)" }}
      >
        {value}
      </span>
      <div className="mt-1 grid grid-cols-2 gap-1.5">
        {widgets.map((w) => {
          const wt = WIDGET_TONES[w.tone];
          return (
            <div
              key={w.key}
              title={w.title}
              className={cn("flex min-w-0 flex-col gap-0.5 rounded-[var(--radius-sm)] border px-2.5 py-1.5", wt.box)}
            >
              <span className={cn("flex min-w-0 items-center gap-1.5 text-[11px] font-semibold", wt.text)}>
                {w.icon ?? <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", wt.dot)} />}
                <span className="truncate">{w.label}</span>
              </span>
              <span className={cn("text-[15px] font-bold leading-tight tabular-nums", wt.text)}>
                {w.value}
              </span>
              {w.sub && (
                <span className="truncate text-[10.5px] text-[var(--text-muted)]">{w.sub}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * The "in progress" mark for the Active widget: a slow-turning arc. Honours
 * reduced motion (static arc) — a spinner is decoration, not information.
 */
export function WorkingIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden
      className={cn("size-3 shrink-0 motion-safe:animate-spin [animation-duration:1.6s]", className)}
    >
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M8 2a6 6 0 0 1 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
