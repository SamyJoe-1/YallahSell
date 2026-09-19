"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

interface Props {
  /** `values[row][col]`. `null` renders as an explicitly empty cell. */
  values: Array<Array<number | null>>;
  rowLabels: string[];
  colLabels: string[];
  /** Cell title in the hover card. */
  format?: (n: number) => string;
  /**
   * Overrides the hover-card body with a composite label built from the
   * hovered cell's row/col — e.g. several sub-metrics on one line, each
   * only shown when it has a value. Falls back to `format(value)`.
   */
  cellLabel?: (row: number, col: number) => React.ReactNode;
  /** Base hue for the ramp — one colour, varying in lightness and chroma. */
  color?: string;
  /** Show only every nth column label (dense grids like 24 hours). */
  colLabelStep?: number;
  className?: string;
  ariaLabel?: string;
}

/**
 * Single-hue heat map.
 *
 * One hue, not a rainbow: a red-to-green ramp encodes ORDER in a way people
 * read as GOOD/BAD, which is wrong for "calls per hour" — a busy hour is not a
 * bad hour. Lightness alone is also the only ramp that survives being printed
 * in greyscale, which this page will be.
 *
 * The scale is linear against the maximum and the maximum is shown in the
 * legend, because a heat map without its top value tells you the shape of the
 * data and nothing about its size.
 */
export function HeatMap({
  values,
  rowLabels,
  colLabels,
  format = (n) => n.toLocaleString("en-US"),
  cellLabel,
  color = "#2563ff",
  colLabelStep = 1,
  className,
  ariaLabel,
}: Props) {
  const [hover, setHover] = React.useState<{ r: number; c: number } | null>(null);
  const flat = values.flat().filter((v): v is number => v !== null);
  const max = flat.length > 0 ? Math.max(...flat) : 0;

  /** 0..1 -> a tint of `color`. Kept above 0.06 so a real zero still reads as a cell. */
  const tint = (v: number): string => {
    const ratio = max > 0 ? v / max : 0;
    // Perceptual-ish easing: linear alpha makes the middle of the range mush.
    const alpha = 0.07 + Math.pow(ratio, 0.72) * 0.93;
    return `color-mix(in srgb, ${color} ${(alpha * 100).toFixed(1)}%, transparent)`;
  };

  return (
    <div className={cn("relative", className)}>
      <div className="overflow-x-auto cs-scroll-thin">
        <table
          className="w-full border-separate border-spacing-[2px]"
          role="img"
          aria-label={ariaLabel ?? "Heat map"}
        >
          <thead>
            <tr>
              <th className="w-9" />
              {colLabels.map((label, c) => (
                <th
                  key={label + c}
                  className="pb-1 text-center text-[9.5px] font-medium text-[var(--text-muted)]"
                >
                  {c % colLabelStep === 0 ? label : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {values.map((row, r) => (
              <tr key={rowLabels[r] ?? r}>
                <th className="pe-2 text-end text-[10.5px] font-semibold text-[var(--text-muted)]">
                  {rowLabels[r]}
                </th>
                {row.map((v, c) => (
                  <td
                    key={c}
                    className={cn(
                      "h-6 min-w-[14px] rounded-[3px] transition-transform duration-100",
                      v === null && "bg-[var(--surface-muted)] opacity-40",
                      hover?.r === r && hover?.c === c && "scale-[1.35] ring-2 ring-[var(--ring)]",
                    )}
                    style={v === null ? undefined : { background: tint(v) }}
                    onPointerEnter={() => setHover({ r, c })}
                    onPointerLeave={() => setHover((h) => (h?.r === r && h?.c === c ? null : h))}
                  />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="min-h-[18px] text-[11.5px] text-[var(--text-muted)]">
          {hover ? (
            <>
              <span className="font-semibold text-[var(--text)]">
                {values[hover.r][hover.c] === null
                  ? "—"
                  : cellLabel
                    ? cellLabel(hover.r, hover.c)
                    : format(values[hover.r][hover.c] as number)}
              </span>{" "}
              · {rowLabels[hover.r]} {colLabels[hover.c]}
            </>
          ) : (
            "Hover a cell for its value"
          )}
        </p>
        <div className="flex items-center gap-2 text-[10.5px] text-[var(--text-muted)]">
          <span>0</span>
          <span
            aria-hidden
            className="h-2.5 w-24 rounded-full"
            style={{ background: `linear-gradient(90deg, ${tint(0)}, ${tint(max)})` }}
          />
          <span className="tabular-nums">{format(max)}</span>
        </div>
      </div>
    </div>
  );
}
