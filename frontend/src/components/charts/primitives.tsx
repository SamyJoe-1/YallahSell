"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Chart primitives — measurement, scales, path maths, shared chrome.
 *
 * WHY HAND-ROLLED SVG AND NOT A CHART LIBRARY: adding one is a dependency
 * decision that belongs to the owner (CLAUDE.md §2.4), and the realistic
 * candidates cost 90-450KB of client JS for a dashboard whose charts are a
 * dozen polylines. These render as plain SVG — vector in print (which is how
 * the PDF export works at all), themed by the same CSS variables as the rest
 * of the app, and with no runtime between the data and the DOM.
 */

/* -- palette --------------------------------------------------------------- */

/**
 * Series colours. Ordered so the first four — the ones most charts actually
 * use — stay distinguishable for the common colour-vision deficiencies, and
 * so that no two adjacent entries differ only in lightness.
 */
export const SERIES = [
  "#2563ff", // brand blue
  "#16a34a", // green
  "#fa9c1b", // amber
  "#8b5cf6", // violet
  "#0ea5e9", // sky
  "#ef4444", // red
  "#14b8a6", // teal
  "#ec4899", // pink
] as const;

/** Semantic colours for the order pipeline, used across all three pages. */
export const STATUS_COLOR = {
  delivered: "#16a34a",
  shipped: "#0ea5e9",
  confirmed: "#2563ff",
  pending: "#fa9c1b",
  returned: "#ef4444",
  cancelled: "#94a3b8",
} as const;

/* -- measurement ----------------------------------------------------------- */

/**
 * Width of the element the chart draws into.
 *
 * Charts render nothing until this is known. The alternative — guessing a width
 * and correcting after mount — makes every chart on the page visibly jump on
 * first paint, and in a print job it can freeze the wrong guess into the PDF.
 */
export function useMeasure<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = React.useRef<T>(null);
  const [width, setWidth] = React.useState(0);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Measure synchronously first so the chart appears on the same frame the
    // element does, then keep in sync with container resizes.
    setWidth(el.clientWidth);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      // Sub-pixel resize noise would otherwise rebuild every path 60x/second.
      setWidth((prev) => (Math.abs(prev - w) > 0.5 ? w : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return [ref, width];
}

/* -- scales ---------------------------------------------------------------- */

/**
 * Axis ticks on human numbers (1, 2, 2.5, 5, 10 x 10^n).
 *
 * An axis labelled 0 / 3,847 / 7,694 is technically correct and unreadable;
 * people compare bars against round numbers, so the domain is widened to the
 * next round step rather than clamped to the data.
 */
export function niceTicks(max: number, count = 4): { ticks: number[]; top: number } {
  if (!Number.isFinite(max) || max <= 0) return { ticks: [0, 1], top: 1 };
  const rough = max / count;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
  return { ticks, top };
}

/* -- path maths ------------------------------------------------------------ */

export interface Point {
  x: number;
  y: number;
}

/**
 * Monotone cubic interpolation (Fritsch-Carlson).
 *
 * Plain Catmull-Rom smoothing overshoots: a series that dips to zero gets drawn
 * curving BELOW zero, and a revenue chart that dips negative on a slow Sunday
 * is a chart nobody trusts again. This variant is guaranteed not to introduce
 * extrema the data does not have.
 */
export function smoothPath(points: Point[]): string {
  const n = points.length;
  if (n === 0) return "";
  if (n === 1) return `M ${points[0].x} ${points[0].y}`;
  if (n === 2) return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;

  const dx: number[] = [];
  const dy: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(points[i + 1].x - points[i].x);
    dy.push(points[i + 1].y - points[i].y);
    slope.push(dx[i] === 0 ? 0 : dy[i] / dx[i]);
  }

  const m: number[] = [slope[0]];
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) {
      m.push(0); // a local extremum: flatten, never overshoot through it
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      m.push((w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i]));
    }
  }
  m.push(slope[n - 2]);

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const c1x = points[i].x + dx[i] / 3;
    const c1y = points[i].y + (m[i] * dx[i]) / 3;
    const c2x = points[i + 1].x - dx[i] / 3;
    const c2y = points[i + 1].y - (m[i + 1] * dx[i]) / 3;
    d += ` C ${c1x.toFixed(2)} ${c1y.toFixed(2)}, ${c2x.toFixed(2)} ${c2y.toFixed(2)}, ${points[i + 1].x.toFixed(2)} ${points[i + 1].y.toFixed(2)}`;
  }
  return d;
}

export function linePath(points: Point[]): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" ");
}

/** Close a line down to the baseline so it can be filled as an area. */
export function toArea(d: string, points: Point[], baseline: number): string {
  if (points.length === 0) return "";
  const first = points[0];
  const last = points[points.length - 1];
  return `${d} L ${last.x.toFixed(2)} ${baseline} L ${first.x.toFixed(2)} ${baseline} Z`;
}

/** SVG arc for a donut/gauge segment, angles in radians clockwise from 12 o'clock. */
export function arcPath(
  cx: number,
  cy: number,
  rOuter: number,
  rInner: number,
  start: number,
  end: number,
): string {
  const big = end - start > Math.PI ? 1 : 0;
  const p = (r: number, a: number): string =>
    `${(cx + r * Math.sin(a)).toFixed(2)} ${(cy - r * Math.cos(a)).toFixed(2)}`;
  return [
    `M ${p(rOuter, start)}`,
    `A ${rOuter} ${rOuter} 0 ${big} 1 ${p(rOuter, end)}`,
    `L ${p(rInner, end)}`,
    `A ${rInner} ${rInner} 0 ${big} 0 ${p(rInner, start)}`,
    "Z",
  ].join(" ");
}

/* -- shared chrome --------------------------------------------------------- */

/**
 * Sizing wrapper: measures, reserves the height so nothing reflows, and hands
 * the width down. `children` is a render prop rather than an element because
 * every chart needs the measured width to compute its geometry.
 */
export function ChartFrame({
  height,
  className,
  children,
}: {
  height: number;
  className?: string;
  children: (width: number) => React.ReactNode;
}) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  return (
    <div ref={ref} className={cn("relative w-full", className)} style={{ height }}>
      {width > 0 ? children(width) : null}
    </div>
  );
}

export interface LegendItem {
  label: string;
  color: string;
  /** Dashed swatch — used for the "previous period" comparison series. */
  dashed?: boolean;
}

export function Legend({
  items,
  className,
  trailing,
}: {
  items: LegendItem[];
  className?: string;
  /** Extra content at the end of the row (e.g. a "Total / Average" summary). */
  trailing?: React.ReactNode;
}) {
  return (
    <ul className={cn("flex flex-wrap items-center gap-x-4 gap-y-1.5", className)}>
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
          <span
            aria-hidden
            className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
            style={
              it.dashed
                ? { border: `1.5px dashed ${it.color}`, background: "transparent" }
                : { background: it.color }
            }
          />
          <span className="font-medium">{it.label}</span>
        </li>
      ))}
      {trailing && (
        <li className="ms-auto flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
          {trailing}
        </li>
      )}
    </ul>
  );
}

export interface TooltipRow {
  label: string;
  value: string;
  color?: string;
}

/**
 * Hover card. HTML rather than SVG `<text>`: it gets real font metrics, real
 * wrapping and the app's own type scale, and it can sit above the chart's
 * clipping without fighting the viewBox.
 *
 * `x` is clamped so the card never leaves the chart on the first or last point.
 */
export function ChartTooltip({
  x,
  width,
  title,
  rows,
}: {
  x: number;
  width: number;
  title: string;
  rows: TooltipRow[];
}) {
  const CARD = 176;
  const left = Math.min(Math.max(x - CARD / 2, 4), Math.max(width - CARD - 4, 4));
  return (
    <div
      className="pointer-events-none absolute top-1 z-10 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)]/95 px-3 py-2 shadow-lg backdrop-blur-md print:hidden"
      style={{ left, width: CARD }}
    >
      <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {title}
      </p>
      <ul className="space-y-0.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-3 text-[12px]">
            <span className="flex min-w-0 items-center gap-1.5">
              {r.color && (
                <span
                  aria-hidden
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: r.color }}
                />
              )}
              <span className="truncate text-[var(--text-muted)]">{r.label}</span>
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-[var(--text)]">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal grid lines + y labels, shared by the line and bar charts. */
export function YGrid({
  ticks,
  top,
  x0,
  x1,
  y0,
  y1,
  format,
}: {
  ticks: number[];
  top: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  format: (n: number) => string;
}) {
  return (
    <g aria-hidden>
      {ticks.map((t) => {
        const y = y1 - (t / top) * (y1 - y0);
        return (
          <g key={t}>
            <line
              x1={x0}
              x2={x1}
              y1={y}
              y2={y}
              stroke="var(--border)"
              strokeWidth={1}
              strokeDasharray={t === 0 ? undefined : "3 4"}
              opacity={t === 0 ? 0.9 : 0.55}
            />
            <text
              x={x0 - 8}
              y={y + 3.5}
              textAnchor="end"
              className="fill-[var(--text-muted)] text-[10px] tabular-nums"
            >
              {format(t)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/**
 * X labels, thinned so they never collide.
 *
 * A 90-day axis has room for maybe eight labels; drawing all 90 at 6px or
 * rotating them 90 degrees are both ways of saying "unreadable". Every nth is
 * kept, with the last always shown, because the end of the window is the tick
 * people look for.
 */
export function XLabels({
  labels,
  xFor,
  y,
  maxLabels,
}: {
  labels: string[];
  xFor: (i: number) => number;
  y: number;
  maxLabels: number;
}) {
  const step = Math.max(1, Math.ceil(labels.length / maxLabels));
  return (
    <g aria-hidden>
      {labels.map((label, i) => {
        const isLast = i === labels.length - 1;
        if (i % step !== 0 && !isLast) return null;
        // Drop a kept label that would collide with the always-drawn last one.
        if (!isLast && labels.length - 1 - i < step / 2) return null;
        return (
          <text
            key={label + i}
            x={xFor(i)}
            y={y}
            textAnchor="middle"
            className="fill-[var(--text-muted)] text-[10px]"
          >
            {label}
          </text>
        );
      })}
    </g>
  );
}

/**
 * Pointer tracking for a plot area: reports the nearest series index.
 *
 * One transparent rect over the whole plot, not a hit area per point. With 90
 * points and 4 series that is 360 listeners versus one, and the invisible
 * per-point targets are what make hovering a dense chart feel like it is
 * ignoring you between the dots.
 */
export function useHoverIndex(
  count: number,
  plotWidth: number,
): {
  index: number | null;
  handlers: {
    onPointerMove: (e: React.PointerEvent<SVGRectElement>) => void;
    onPointerLeave: () => void;
  };
} {
  const [index, setIndex] = React.useState<number | null>(null);

  const onPointerMove = React.useCallback(
    (e: React.PointerEvent<SVGRectElement>) => {
      if (count === 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const rel = e.clientX - rect.left;
      const step = count > 1 ? plotWidth / (count - 1) : plotWidth;
      const i = Math.round(rel / step);
      setIndex(Math.min(count - 1, Math.max(0, i)));
    },
    [count, plotWidth],
  );

  return {
    index,
    handlers: { onPointerMove, onPointerLeave: () => setIndex(null) },
  };
}
