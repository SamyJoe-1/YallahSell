"use client";

import * as React from "react";
import { SERIES } from "./primitives";
import { cn } from "@/lib/cn";

export interface FunnelStage {
  label: string;
  value: number;
  color?: string;
  /** Optional note shown under the stage name (e.g. "call centre"). */
  hint?: string;
}

/**
 * Conversion funnel, drawn as proportional horizontal bars.
 *
 * Not the trapezoid shape people expect from a "funnel": in a trapezoid the
 * eye compares AREAS, which are quadratic in the value, so a stage that keeps
 * 50% looks like it kept about 70%. Bars are read on one axis and are honest.
 *
 * Every stage carries two ratios because they answer different questions:
 * step conversion (how much this hand-off leaks) and overall conversion (what
 * survives end to end).
 */
export function FunnelChart({
  stages,
  format = (n) => n.toLocaleString("en-US"),
  className,
}: {
  stages: FunnelStage[];
  format?: (n: number) => string;
  className?: string;
}) {
  const top = stages[0]?.value ?? 0;

  return (
    <ol className={cn("space-y-2.5", className)}>
      {stages.map((stage, i) => {
        const prev = i === 0 ? stage.value : stages[i - 1].value;
        const stepRate = prev > 0 ? stage.value / prev : 0;
        const overall = top > 0 ? stage.value / top : 0;
        const color = stage.color ?? SERIES[i % SERIES.length];
        const drop = i === 0 ? 0 : prev - stage.value;

        return (
          <li key={stage.label}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="flex items-baseline gap-2 text-[12.5px] font-semibold text-[var(--text)]">
                <span
                  aria-hidden
                  className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[9.5px] font-bold text-white"
                  style={{ background: color }}
                >
                  {i + 1}
                </span>
                {stage.label}
                {stage.hint && (
                  <span className="text-[11px] font-normal text-[var(--text-muted)]">{stage.hint}</span>
                )}
              </span>
              <span className="shrink-0 font-display text-[13px] font-bold tabular-nums text-[var(--text)]">
                {format(stage.value)}
              </span>
            </div>

            <div className="relative h-7 w-full overflow-hidden rounded-[var(--radius-sm)] bg-[var(--surface-muted)]">
              <div
                className="h-full rounded-[var(--radius-sm)] transition-[width] duration-500 ease-[var(--ease-out)]"
                style={{
                  width: `${Math.max(overall * 100, stage.value > 0 ? 1.5 : 0)}%`,
                  background: `linear-gradient(90deg, ${color}, ${color}cc)`,
                }}
              />
              <span className="absolute inset-y-0 end-2.5 flex items-center text-[11px] font-semibold tabular-nums text-[var(--text-muted)]">
                {(overall * 100).toFixed(1)}% of entry
              </span>
            </div>

            {i > 0 && (
              <p className="mt-1 flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--text)]">{(stepRate * 100).toFixed(1)}%</span>
                <span>from previous step</span>
                <span aria-hidden>·</span>
                <span className="text-danger">-{format(drop)} lost</span>
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
