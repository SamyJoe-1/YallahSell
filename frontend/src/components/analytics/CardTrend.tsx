"use client";

import * as React from "react";
import {
  ChartFrame,
  ChartTooltip,
  smoothPath,
  toArea,
  useHoverIndex,
  type Point,
} from "@/components/charts/primitives";

export interface CardTrendPoint {
  /** Bucket label — a day, an ISO week number, a month name or a year. */
  label: string;
  value: number;
}

/**
 * The interactive sparkline inside a KPI card.
 *
 * It plots the SAME buckets that sum to the card's headline number, so hovering
 * a point answers "which day / week / month made up this total, and how much".
 * No axes, no legend — the card's headline is the scale.
 *
 * Baseline is `min(0, …)`: Margin Profit can dip negative on a bad window and
 * the area must not be drawn hanging below an implied zero it never had.
 */
export function CardTrend({
  data,
  color,
  format,
  height = 60,
}: {
  data: CardTrendPoint[];
  color: string;
  format: (n: number) => string;
  height?: number;
}) {
  if (data.length < 2) {
    return <div style={{ height }} aria-hidden />;
  }

  return (
    <ChartFrame height={height}>
      {(width) => (
        <Plot data={data} color={color} format={format} width={width} height={height} />
      )}
    </ChartFrame>
  );
}

function Plot({
  data,
  color,
  format,
  width,
  height,
}: {
  data: CardTrendPoint[];
  color: string;
  format: (n: number) => string;
  width: number;
  height: number;
}) {
  const pad = { top: 6, right: 3, bottom: 4, left: 3 };
  const x0 = pad.left;
  const x1 = Math.max(x0 + 10, width - pad.right);
  const y0 = pad.top;
  const y1 = height - pad.bottom;
  const plotWidth = x1 - x0;
  const count = data.length;

  const values = data.map((d) => d.value);
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values, lo + 1);
  const span = hi - lo || 1;

  const xFor = (i: number): number =>
    count > 1 ? x0 + (i / (count - 1)) * plotWidth : x0 + plotWidth / 2;
  const yFor = (v: number): number => y1 - ((v - lo) / span) * (y1 - y0);

  const points: Point[] = values.map((v, i) => ({ x: xFor(i), y: yFor(v) }));
  const d = smoothPath(points);
  const uid = React.useId().replace(/:/g, "");

  const { index, handlers } = useHoverIndex(count, plotWidth);

  return (
    <>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Trend for this metric"
        className="overflow-visible"
      >
        <defs>
          <linearGradient id={`ct-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.24} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>

        <path d={toArea(d, points, y1)} fill={`url(#ct-${uid})`} />
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {index !== null && (
          <g aria-hidden className="print:hidden">
            <line
              x1={xFor(index)}
              x2={xFor(index)}
              y1={y0}
              y2={y1}
              stroke="var(--border-strong, var(--border))"
              strokeWidth={1}
            />
            <circle cx={xFor(index)} cy={yFor(values[index])} r={3.5} fill={color} />
          </g>
        )}

        <rect
          x={x0}
          y={0}
          width={plotWidth}
          height={height}
          fill="transparent"
          {...handlers}
        />
      </svg>

      {index !== null && (
        <ChartTooltip
          x={xFor(index)}
          width={width}
          title={data[index].label}
          rows={[{ label: "Value", value: format(values[index]), color }]}
        />
      )}
    </>
  );
}
