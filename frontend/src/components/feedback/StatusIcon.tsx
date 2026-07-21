"use client";

import * as React from "react";
import type { NotifyType } from "@/lib/notify";

/**
 * Animated status glyph — the ring sweeps in, then the mark draws itself.
 *
 * Pure inline SVG with `stroke-dasharray` line-drawing: no icon font, no
 * animation library, no dependency. Each glyph is a couple of paths, so the
 * whole set costs less than the request that would fetch one icon sprite.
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
        strokeWidth={3.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle
          className="cs-icon-ring"
          cx="26"
          cy="26"
          r="23"
          strokeOpacity={0.35}
        />
        {type === "success" && (
          <path className="cs-icon-mark" d="M15 27.5 L22.5 34.5 L37 19" />
        )}
        {type === "error" && (
          <>
            <path className="cs-icon-mark" d="M18 18 L34 34" />
            <path
              className="cs-icon-mark cs-icon-mark--2"
              d="M34 18 L18 34"
            />
          </>
        )}
        {type === "warning" && (
          <>
            <path className="cs-icon-mark" d="M26 15 L26 29" />
            <path
              className="cs-icon-mark cs-icon-mark--dot"
              d="M26 36.5 L26 36.6"
            />
          </>
        )}
        {type === "info" && (
          <>
            <path className="cs-icon-mark" d="M26 24 L26 37" />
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
