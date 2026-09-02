"use client";

import * as React from "react";
import { arcPath } from "./primitives";
import { cn } from "@/lib/cn";

interface Props {
  /** 0..1. */
  value: number;
  label: string;
  /** Rendered in the middle. Defaults to the value as a percentage. */
  display?: string;
  /** Small line under the value (e.g. "target 90%"). */
  caption?: string;
  size?: number;
  /**
   * The two values the colour switches at, ON THE METRIC'S OWN SCALE.
   *
   * Higher-is-better (the default): >= `good` is green, <= `bad` is red.
   * With `invert`, the comparisons flip — <= `good` is green, >= `bad` is red —
   * so the numbers you pass are still read the way you say them out loud
   * ("good is under 18%, bad is over 28%"). An earlier version inverted the
   * VALUE instead of the comparison, which is how a 24% return rate ended up
   * painted green.
   */
  thresholds?: { bad: number; good: number };
  /** The metric is one where LOW is the good outcome (returns, no-answer). */
  invert?: boolean;
  className?: string;
}

const GREEN = "#16a34a";
const AMBER = "#fa9c1b";
const RED = "#ef4444";

/**
 * A 270-degree gauge for a single bounded rate.
 *
 * Colour is threshold-driven rather than decorative: the point of a gauge over
 * a plain number is that it answers "is this OK?" without the reader having to
 * remember the target. `invert` flips the mapping for metrics where low is the
 * good outcome (returns, no-answer rate), which is the mistake this prop
 * exists to prevent — a green 40% return rate would be actively misleading.
 */
export function RadialGauge({
  value,
  label,
  display,
  caption,
  size = 116,
  thresholds = { bad: 0.6, good: 0.85 },
  invert = false,
  className,
}: Props) {
  const clamped = Math.min(1, Math.max(0, value));
  const SWEEP = Math.PI * 1.5; // 270 degrees
  const START = -SWEEP / 2;
  const r = size / 2;
  const rOuter = r - 3;
  const rInner = r - 13;

  const good = invert ? clamped <= thresholds.good : clamped >= thresholds.good;
  const bad = invert ? clamped >= thresholds.bad : clamped <= thresholds.bad;
  // `good` is checked first so a metric whose bands overlap by mistake still
  // resolves to one colour rather than to whichever branch happened to be last.
  const color = good ? GREEN : bad ? RED : AMBER;

  return (
    <div className={cn("flex flex-col items-center text-center", className)}>
      <div className="relative" style={{ width: size, height: size * 0.86 }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label}: ${display ?? `${(clamped * 100).toFixed(1)}%`}`}>
          <path
            d={arcPath(r, r, rOuter, rInner, START, START + SWEEP)}
            fill="var(--surface-muted)"
          />
          {clamped > 0 && (
            <path
              d={arcPath(r, r, rOuter, rInner, START, START + SWEEP * clamped)}
              fill={color}
            />
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-2">
          <span className="font-display text-[19px] font-bold leading-none tabular-nums" style={{ color }}>
            {display ?? `${(clamped * 100).toFixed(1)}%`}
          </span>
          {caption && <span className="mt-1 text-[10px] text-[var(--text-muted)]">{caption}</span>}
        </div>
      </div>
      <p className="-mt-1 text-[11.5px] font-semibold text-[var(--text)]">{label}</p>
    </div>
  );
}
