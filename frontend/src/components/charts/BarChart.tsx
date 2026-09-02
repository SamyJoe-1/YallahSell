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
  type LegendItem,
} from "./primitives";

export interface BarSeries {
  key: string;
  label: string;
  values: number[];
  color?: string;
}

interface Props {
  labels: string[];
  series: BarSeries[];
  height?: number;
  /** Stack the series instead of placing them side by side. */
  stacked?: boolean;
  formatY?: (n: number) => string;
  formatValue?: (n: number) => string;
  legend?: boolean;
  ariaLabel?: string;
}

/**
 * Grouped or stacked column chart.
 *
 * Stacked is the default shape for the order pipeline (delivered / in transit /
 * returned): the interesting quantity there is the total AND the mix, and a
 * grouped chart makes you add three bars by eye to get the total. Grouped is
 * for comparing magnitudes that do not sum to anything meaningful.
 */
export function BarChart({
  labels,
  series,
  height = 260,
  stacked,
  formatY = (n) => n.toLocaleString("en-US"),
  formatValue,
  legend = true,
  ariaLabel,
}: Props) {
  const legendItems: LegendItem[] = series.map((s, i) => ({
    label: s.label,
    color: s.color ?? SERIES[i % SERIES.length],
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
            stacked={stacked}
            formatY={formatY}
            formatValue={formatValue ?? formatY}
            ariaLabel={ariaLabel}
          />
        )}
      </ChartFrame>
      {legend && <Legend items={legendItems} className="mt-3 ps-2" />}
    </div>
  );
}

function Plot({
  width,
  height,
  labels,
  series,
  stacked,
  formatY,
  formatValue,
  ariaLabel,
}: {
  width: number;
  height: number;
  labels: string[];
  series: BarSeries[];
  stacked?: boolean;
  formatY: (n: number) => string;
  formatValue: (n: number) => string;
  ariaLabel?: string;
}) {
  const padding = { top: 12, right: 14, bottom: 22, left: 46 };
  const x0 = padding.left;
  const x1 = Math.max(x0 + 10, width - padding.right);
  const y0 = padding.top;
  const y1 = height - padding.bottom;
  const plotWidth = x1 - x0;
  const count = labels.length;

  const max = stacked
    ? Math.max(0, ...labels.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0)))
    : Math.max(0, ...series.flatMap((s) => s.values));
  const scale = niceTicks(max);

  const slot = count > 0 ? plotWidth / count : plotWidth;
  // Cap the bar width: on a 7-day window a 90px-wide bar reads as a table cell,
  // not a measurement.
  const groupWidth = Math.min(slot * 0.68, stacked ? 46 : 34 * series.length);
  const barWidth = stacked ? groupWidth : groupWidth / series.length;
  const centerFor = (i: number): number => x0 + slot * (i + 0.5);
  const hFor = (v: number): number => (Math.max(0, v) / scale.top) * (y1 - y0);

  const [hover, setHover] = React.useState<number | null>(null);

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
        <YGrid ticks={scale.ticks} top={scale.top} x0={x0} x1={x1} y0={y0} y1={y1} format={formatY} />
        <XLabels
          labels={labels}
          xFor={centerFor}
          y={height - 6}
          maxLabels={Math.max(2, Math.floor(plotWidth / 62))}
        />

        {labels.map((label, i) => {
          const center = centerFor(i);
          let stackTop = y1;
          return (
            <g key={label + i}>
              {hover === i && (
                <rect
                  x={center - slot / 2}
                  y={y0}
                  width={slot}
                  height={y1 - y0}
                  fill="var(--surface-muted)"
                  opacity={0.55}
                  className="print:hidden"
                />
              )}
              {series.map((s, si) => {
                const v = s.values[i] ?? 0;
                const h = hFor(v);
                const color = s.color ?? SERIES[si % SERIES.length];
                const x = stacked
                  ? center - barWidth / 2
                  : center - groupWidth / 2 + si * barWidth;
                const y = stacked ? stackTop - h : y1 - h;
                if (stacked) stackTop -= h;
                // Round only the cap of a stack, so the segments read as one column.
                const radius = Math.min(3, barWidth / 2.5);
                return (
                  <rect
                    key={s.key}
                    x={x + (stacked ? 0 : 1)}
                    y={y}
                    width={Math.max(1, barWidth - (stacked ? 0 : 2))}
                    height={Math.max(v > 0 ? 1 : 0, h)}
                    rx={stacked && si < series.length - 1 ? 0 : radius}
                    fill={color}
                    opacity={hover === null || hover === i ? 1 : 0.45}
                  />
                );
              })}
            </g>
          );
        })}

        {labels.map((label, i) => (
          <rect
            key={`hit-${label}-${i}`}
            x={centerFor(i) - slot / 2}
            y={y0}
            width={slot}
            height={y1 - y0}
            fill="transparent"
            className="print:hidden"
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover((h) => (h === i ? null : h))}
          />
        ))}
      </svg>

      {hover !== null && (
        <ChartTooltip
          x={centerFor(hover)}
          width={width}
          title={labels[hover] ?? ""}
          rows={[
            ...series.map((s, si) => ({
              label: s.label,
              color: s.color ?? SERIES[si % SERIES.length],
              value: formatValue(s.values[hover] ?? 0),
            })),
            ...(stacked && series.length > 1
              ? [
                  {
                    label: "Total",
                    value: formatValue(series.reduce((sum, s) => sum + (s.values[hover] ?? 0), 0)),
                  },
                ]
              : []),
          ]}
        />
      )}
    </>
  );
}
