"use client";

import * as React from "react";
import type { NotifyType } from "@/lib/notify";

/**
 * Animated status glyph — a faint static halo sits there instantly, a BOLD
 * ring sweeps around it, then the mark draws itself like a pen stroke and
 * settles with a small elastic overshoot.
 *
 * EVERY SHAPE CARRIES `pathLength={1}`, AND THAT IS LOAD-BEARING.
 *
 * `stroke-dashoffset` line-drawing only looks like drawing when the dash
 * pattern matches the path's REAL length. This file previously hardcoded
 * `stroke-dasharray: 60` for every path — but the checkmark's tip segment is
 * ~10.3 user units long and the ring's circumference is ~144.5. With a dash of
 * 60 on a 10.3-unit path, the stroke is hidden only while the offset is above
 * ~50, so it snapped fully visible within the first 17% of its animation and
 * then sat frozen for the other 83%. Four shapes each doing that, on staggered
 * delays, is not an animation — it is four still frames shown in sequence,
 * which is exactly how it looked.
 *
 * `pathLength="1"` renormalises each shape's length to 1 for dash maths, so a
 * single `stroke-dasharray: 1` + `dashoffset: 1 -> 0` rule draws ANY of them
 * perfectly linearly across its whole duration, whatever its real geometry.
 * One rule, no per-path measuring, no dead time.
 *
 * THE CHECKMARK IS ONE PATH, not two. A tick is a single continuous pen
 * stroke that turns a corner; splitting it into two paths on two delays put a
 * visible seam and a stall at the elbow. `stroke-linejoin="round"` carries the
 * corner.
 *
 * Modelled on SweetAlert2's own icon, read from their shipped CSS: their ring
 * is solid and fully opaque while it reveals (not a faint low-alpha fade), and
 * their checkmark overshoots its final size before springing back — that
 * overcorrection, not duration, is what makes a reveal read as alive. We use
 * SVG stroke-drawing rather than their background-coloured masking divs, whose
 * trick needs an opaque backdrop to hide against and would seam against our
 * translucent glass surfaces; the overshoot is applied as a scale on the mark
 * group instead, timed to blend into the end of the draw.
 *
 * Pure inline SVG: no icon font, no animation library, no dependency.
 *
 * Motion respects `prefers-reduced-motion` (handled in globals.css, which
 * zeroes the animation) — an error notice that spins at someone with a
 * vestibular disorder is a bug, not a flourish.
 */
const COLOR: Record<NotifyType, string> = {
  error: "var(--color-danger)",
  success: "var(--color-success)",
  info: "var(--color-info)",
  warning: "var(--color-warning)",
};

export function statusColor(type: NotifyType): string {
  return COLOR[type];
}

export function StatusIcon({
  type,
  size = 44,
}: {
  type: NotifyType;
  /** Outer diameter in px. */
  size?: number;
}) {
  const color = COLOR[type];
  return (
    <span
      className="cs-status-icon relative grid shrink-0 place-items-center rounded-full"
      style={{
        width: size,
        height: size,
        background: `color-mix(in srgb, ${color} 12%, transparent)`,
      }}
      aria-hidden
    >
      <svg
        viewBox="0 0 52 52"
        width={size}
        height={size}
        fill="none"
        stroke={color}
        strokeWidth={3.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* The halo: present INSTANTLY, unanimated — a faint backdrop the
            bold sweep below draws itself on top of, exactly the way
            SweetAlert2's icon border is fully solid from frame one. */}
        <circle
          cx="26"
          cy="26"
          r="23"
          strokeOpacity={0.16}
          strokeWidth={2.4}
        />
        {/* The sweep: full-opacity, high-contrast, and slow enough to
            actually be seen — this IS the "circle drawing itself". */}
        <circle className="cs-icon-ring" cx="26" cy="26" r="23" pathLength={1} />

        {type === "success" && (
          <g className="cs-icon-mark-group">
            {/* ONE continuous stroke through the elbow — a tick is drawn in a
                single pen movement, and two paths on two delays stalled at
                the corner. */}
            <path
              className="cs-icon-mark"
              d="M15 27.5 L22.5 34.5 L37 19"
              pathLength={1}
            />
          </g>
        )}
        {type === "error" && (
          <g className="cs-icon-mark-group cs-icon-mark-group--snap">
            {/* An X genuinely IS two strokes, so it keeps two paths — drawn
                simultaneously (see `--snap` in globals.css), the way
                SweetAlert2 animates its x-mark as a single unit. */}
            <path className="cs-icon-mark" d="M18 18 L34 34" pathLength={1} />
            <path
              className="cs-icon-mark cs-icon-mark--2"
              d="M34 18 L18 34"
              pathLength={1}
            />
          </g>
        )}
        {type === "warning" && (
          <>
            <path className="cs-icon-mark" d="M26 15 L26 29" pathLength={1} />
            <path
              className="cs-icon-mark cs-icon-mark--dot"
              d="M26 36.5 L26 36.6"
            />
          </>
        )}
        {type === "info" && (
          <>
            <path className="cs-icon-mark" d="M26 24 L26 37" pathLength={1} />
            <path
              className="cs-icon-mark cs-icon-mark--dot"
              d="M26 16.5 L26 16.6"
            />
          </>
        )}
      </svg>
    </span>
  );
}
