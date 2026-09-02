"use client";

import * as React from "react";
import { arcPath, SERIES } from "./primitives";
import { cn } from "@/lib/cn";

export interface Slice {
  label: string;
  value: number;
  color?: string;
}

interface Props {
  data: Slice[];
  size?: number;
  /** Headline drawn in the hole — usually the total. */
  centerValue?: string;
  centerLabel?: string;
  format?: (n: number) => string;
  className?: string;
  ariaLabel?: string;
}

/**
 * Donut with an inline legend that doubles as the value table.
 *
 * The legend carries the number and the share, so the chart never has to place
 * labels on slivers — the classic pie-chart failure where 2% categories fight
 * over the same 12 pixels. Hovering a slice or its legend row highlights both.
 */
export function DonutChart({
  data,
  size = 180,
  centerValue,
  centerLabel,
  format = (n) => n.toLocaleString("en-US"),
  className,
  ariaLabel,
}: Props) {
  const [hover, setHover] = React.useState<number | null>(null);
  const total = data.reduce((sum, d) => sum + Math.max(0, d.value), 0);
  const r = size / 2;
  const rOuter = r - 4;
  const rInner = r * 0.62;

  /**
   * Cumulative start angles, built with a reduce rather than a counter mutated
   * inside `map`: the render must be able to run twice and produce the same
   * geometry, and a variable that survives the map does not guarantee that.
   */
  const slices = data.reduce<
    Array<Slice & { share: number; start: number; end: number; color: string }>
  >((acc, d, i) => {
    const share = total > 0 ? Math.max(0, d.value) / total : 0;
    const start = acc.length > 0 ? acc[acc.length - 1].start + acc[acc.length - 1].share * Math.PI * 2 : 0;
    const sweep = share * Math.PI * 2;
    acc.push({
      ...d,
      share,
      start,
      // A hairline gap between slices, but never one wide enough to swallow a
      // sliver — a 0.3% category has to stay visible as something.
      end: start + Math.max(sweep - (sweep > 0.05 ? 0.012 : 0), 0.002),
      color: d.color ?? SERIES[i % SERIES.length],
    });
    return acc;
  }, []);

  return (
    <div className={cn("flex flex-wrap items-center gap-5", className)}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={ariaLabel ?? "Distribution"}
        >
          {total === 0 && (
            <circle cx={r} cy={r} r={(rOuter + rInner) / 2} fill="none" stroke="var(--border)" strokeWidth={rOuter - rInner} />
          )}
          {slices.map((s, i) => (
            <path
              key={s.label}
              d={arcPath(r, r, hover === i ? rOuter + 3 : rOuter, rInner, s.start, s.end)}
              fill={s.color}
              opacity={hover === null || hover === i ? 1 : 0.35}
              className="transition-opacity duration-150"
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover((h) => (h === i ? null : h))}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-display text-lg font-bold leading-none tabular-nums text-[var(--text)]">
            {hover !== null ? format(slices[hover].value) : (centerValue ?? format(total))}
          </span>
          <span className="mt-1 max-w-[70%] truncate text-[10.5px] font-medium text-[var(--text-muted)]">
            {hover !== null ? slices[hover].label : (centerLabel ?? "Total")}
          </span>
        </div>
      </div>

      <ul className="min-w-[150px] flex-1 space-y-1.5">
        {slices.map((s, i) => (
          <li
            key={s.label}
            className={cn(
              "flex items-center gap-2 rounded-[var(--radius-xs)] px-1.5 py-1 text-[12px] transition-colors",
              hover === i && "bg-[var(--surface-muted)]",
            )}
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover((h) => (h === i ? null : h))}
          >
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: s.color }} />
            <span className="min-w-0 flex-1 truncate text-[var(--text-muted)]">{s.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-[var(--text)]">{format(s.value)}</span>
            <span className="w-11 shrink-0 text-end text-[11px] tabular-nums text-[var(--text-muted)]">
              {(s.share * 100).toFixed(1)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
