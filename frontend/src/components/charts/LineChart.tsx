"use client";

import * as React from "react";
import {
  ChartFrame,
  ChartTooltip,
  Legend,
  SERIES,
  XLabels,
  YGrid,
  niceTicks,
  smoothPath,
  toArea,
  useHoverIndex,
  type LegendItem,
  type Point,
} from "./primitives";

export interface LineSeries {
  key: string;
  label: string;
  values: number[];
  color?: string;
  /** Fill under the curve. Use on at most one or two series. */
  area?: boolean;
  /** Dashed stroke — the comparison ("previous period") series. */
  dashed?: boolean;
  /** Plot against the right-hand axis instead of the left. */
  axis?: "left" | "right";
  /** Per-series value formatter for the tooltip. */
  format?: (n: number, index: number) => string;
}

interface Props {
  labels: string[];
  series: LineSeries[];
  height?: number;
  /** Left-axis tick formatter. */
  formatY?: (n: number) => string;
  /** Right-axis tick formatter, when any series opts into `axis: "right"`. */
  formatY2?: (n: number) => string;
  /** Straight segments instead of monotone curves. */
  straight?: boolean;
  legend?: boolean;
  /** Extra content at the end of the legend row (e.g. a "Total / Average" summary for the active series). */
  legendTrailing?: React.ReactNode;
  ariaLabel?: string;
}

/**
 * Multi-series line / area chart with an optional secondary axis.
 *
 * Dual axes exist because the pair everyone asks for first — revenue and order
 * count — differ by three orders of magnitude, and on one axis the order line
 * is a flat wire along the bottom. They are drawn with the series colour on
 * each axis label so nobody has to guess which scale a line belongs to.
 */
export function LineChart({
  labels,
  series,
  height = 260,
  formatY = (n) => n.toLocaleString("en-US"),
  formatY2,
  straight,
  legend = true,
  legendTrailing,
  ariaLabel,
}: Props) {
  const legendItems: LegendItem[] = series.map((s, i) => ({
    label: s.label,
    color: s.color ?? SERIES[i % SERIES.length],
    dashed: s.dashed,
  }));

  return (
    <div>
      <ChartFrame height={height}>
        {(width) => (
          <Plot
            width={width}
            height={height}
            labels={labels}
            series={series}
            formatY={formatY}
            formatY2={formatY2}
            straight={straight}
            ariaLabel={ariaLabel}
          />
        )}
      </ChartFrame>
      {legend && <Legend items={legendItems} className="mt-3 ps-2" trailing={legendTrailing} />}
    </div>
  );
}

function Plot({
  width,
  height,
  labels,
  series,
  formatY,
  formatY2,
  straight,
  ariaLabel,
}: {
  width: number;
  height: number;
  labels: string[];
  series: LineSeries[];
  formatY: (n: number) => string;
  formatY2?: (n: number) => string;
  straight?: boolean;
  ariaLabel?: string;
}) {
  const hasRight = series.some((s) => s.axis === "right");
  const padding = { top: 12, right: hasRight ? 46 : 14, bottom: 22, left: 46 };
  const x0 = padding.left;
  const x1 = Math.max(x0 + 10, width - padding.right);
  const y0 = padding.top;
  const y1 = height - padding.bottom;
  const plotWidth = x1 - x0;
  const count = labels.length;

  const left = series.filter((s) => s.axis !== "right");
  const right = series.filter((s) => s.axis === "right");

  const maxOf = (list: LineSeries[]): number =>
    Math.max(0, ...list.flatMap((s) => s.values.filter(Number.isFinite)));
  const leftScale = niceTicks(maxOf(left));
  const rightScale = niceTicks(maxOf(right));

  const xFor = (i: number): number => (count > 1 ? x0 + (i / (count - 1)) * plotWidth : x0 + plotWidth / 2);
  const yFor = (v: number, axis: "left" | "right"): number => {
    const top = axis === "right" ? rightScale.top : leftScale.top;
    return y1 - (Math.max(0, v) / top) * (y1 - y0);
  };

  const { index, handlers } = useHoverIndex(count, plotWidth);
  const uid = React.useId().replace(/:/g, "");

  return (
    <>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel ?? series.map((s) => s.label).join(", ")}
        className="overflow-visible"
      >
        <defs>
          {series.map((s, i) => {
            const color = s.color ?? SERIES[i % SERIES.length];
            return (
              <linearGradient key={s.key} id={`fill-${uid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={color} stopOpacity={0.02} />
              </linearGradient>
            );
          })}
        </defs>

        <YGrid ticks={leftScale.ticks} top={leftScale.top} x0={x0} x1={x1} y0={y0} y1={y1} format={formatY} />

        {hasRight && formatY2 && (
          <g aria-hidden>
            {rightScale.ticks.map((t) => (
              <text
                key={t}
                x={x1 + 8}
                y={y1 - (t / rightScale.top) * (y1 - y0) + 3.5}
                textAnchor="start"
                className="text-[10px] tabular-nums"
                fill={right[0]?.color ?? SERIES[1]}
                opacity={0.75}
              >
                {formatY2(t)}
              </text>
            ))}
          </g>
        )}

        <XLabels
          labels={labels}
          xFor={xFor}
          y={height - 6}
          maxLabels={Math.max(2, Math.floor(plotWidth / 62))}
        />

        {series.map((s, i) => {
          const color = s.color ?? SERIES[i % SERIES.length];
          const axis = s.axis ?? "left";
          const points: Point[] = s.values.map((v, idx) => ({ x: xFor(idx), y: yFor(v, axis) }));
          const d = straight
            ? points.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ")
            : smoothPath(points);
          return (
            <g key={s.key}>
              {s.area && <path d={toArea(d, points, y1)} fill={`url(#fill-${uid}-${s.key})`} />}
              <path
                d={d}
                fill="none"
                stroke={color}
                strokeWidth={s.dashed ? 1.75 : 2.25}
                strokeDasharray={s.dashed ? "5 4" : undefined}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={s.dashed ? 0.7 : 1}
              />
              {/* A single-point window has no line to see — draw the dot. */}
              {points.length === 1 && <circle cx={points[0].x} cy={points[0].y} r={4} fill={color} />}
            </g>
          );
        })}

        {index !== null && (
          <g aria-hidden className="print:hidden">
            <line x1={xFor(index)} x2={xFor(index)} y1={y0} y2={y1} stroke="var(--border-strong, var(--border))" strokeWidth={1} />
            {series.map((s, i) => {
              const v = s.values[index];
              if (!Number.isFinite(v)) return null;
              return (
                <circle
                  key={s.key}
                  cx={xFor(index)}
                  cy={yFor(v, s.axis ?? "left")}
                  r={4}
                  fill="var(--surface)"
                  stroke={s.color ?? SERIES[i % SERIES.length]}
                  strokeWidth={2.5}
                />
              );
            })}
          </g>
        )}

        <rect
          x={x0}
          y={y0}
          width={plotWidth}
          height={y1 - y0}
          fill="transparent"
          className="print:hidden"
          {...handlers}
        />
      </svg>

      {index !== null && (
        <ChartTooltip
          x={xFor(index)}
          width={width}
          title={labels[index] ?? ""}
          rows={series.map((s, i) => ({
            label: s.label,
            color: s.color ?? SERIES[i % SERIES.length],
            value: (s.format ?? formatY)(s.values[index] ?? 0, index),
          }))}
        />
      )}
    </>
  );
}
