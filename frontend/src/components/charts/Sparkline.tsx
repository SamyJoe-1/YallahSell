"use client";

import * as React from "react";
import { smoothPath, toArea, type Point } from "./primitives";

interface Props {
  values: number[];
  color?: string;
  width?: number;
  height?: number;
  /** Fill under the curve. */
  area?: boolean;
  className?: string;
}

/**
 * The trend line inside a KPI card.
 *
 * Deliberately axis-free and label-free: it answers "which way, and how
 * steadily" in the space of a card footer. Anyone who needs the values reads
 * the chart below it.
 *
 * The domain is the series' own min..max, not 0..max. A metric that oscillates
 * between 71% and 74% is a flat line against a zero baseline, which is exactly
 * the movement a sparkline exists to show.
 */
export function Sparkline({ values, color = "#2563ff", width = 96, height = 30, area = true, className }: Props) {
  const uid = React.useId().replace(/:/g, "");
  if (values.length === 0) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const pad = 2.5;

  const points: Point[] = values.map((v, i) => ({
    x: values.length > 1 ? (i / (values.length - 1)) * width : width / 2,
    y: height - pad - ((v - min) / span) * (height - pad * 2),
  }));
  const d = smoothPath(points);
  const last = points[points.length - 1];

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden
      preserveAspectRatio="none"
    >
      {area && (
        <>
          <defs>
            <linearGradient id={`spark-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.32} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d={toArea(d, points, height)} fill={`url(#spark-${uid})`} />
        </>
      )}
      <path d={d} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last.x} cy={last.y} r={2.2} fill={color} />
    </svg>
  );
}
