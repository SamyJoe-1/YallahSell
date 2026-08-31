"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import type { RowAction } from "./types";

/**
 * The ACTIONS cell — one segmented group of solid buttons.
 *
 * Deliberately NOT tinted text on a transparent background: a coloured word
 * with no filled body reads as a link, and a row full of links is a row where
 * nothing looks clickable in particular. Every action here is a real button
 * with a solid tone (blue = edit, green = restore/approve, red = destructive,
 * grey = neutral), and the buttons are welded into a single bordered pill so a
 * row's actions read as ONE control, not as three floating widgets.
 *
 * Both the desktop table and the mobile card render this exact component, so
 * the tone vocabulary can never drift between the two.
 */

const TONE: Record<NonNullable<RowAction<unknown>["tone"]>, string> = {
  primary:
    "bg-primary-600 text-white hover:bg-primary-500 active:bg-primary-700 focus-visible:outline-primary-600",
  success:
    "bg-success text-white hover:brightness-110 active:brightness-95 focus-visible:outline-success",
  warning:
    "bg-warning text-primary-950 hover:brightness-110 active:brightness-95 focus-visible:outline-warning",
  danger:
    "bg-danger text-white hover:brightness-110 active:brightness-95 focus-visible:outline-danger",
  info:
    "bg-info text-white hover:brightness-110 active:brightness-95 focus-visible:outline-info",
  secondary:
    "bg-[var(--surface-muted)] text-[var(--text)] hover:brightness-95 active:brightness-90 focus-visible:outline-neutral-400 dark:hover:bg-[#1c2a39]",
  default:
    "bg-neutral-500 text-white hover:bg-neutral-400 active:bg-neutral-600 focus-visible:outline-neutral-500",
};

interface Props<Row> {
  row: Row;
  actions: Array<RowAction<Row>>;
  /**
   * `row` — compact, icon-only until `lg` (a dense table cannot spend 90px per
   * action). `card` — mobile, every button labelled and sharing the width.
   */
  variant: "row" | "card";
}

export function RowActionGroup<Row>({ row, actions, variant }: Props<Row>) {
  const visible = actions.filter((a) => !a.hidden?.(row));
  if (visible.length === 0) return null;
  const card = variant === "card";

  return (
    <div
      className={cn(
        // overflow-hidden + a single outer radius is what makes N buttons look
        // like one control; the hairline dividers are drawn by the children.
        "inline-flex items-stretch overflow-hidden rounded-[var(--radius-md)] shadow-[var(--shadow-xs)] ring-1 ring-black/10 dark:ring-white/10",
        card && "flex w-full",
      )}
      role="group"
    >
      {visible.map((a) => {
        const off = a.disabled?.(row) ?? false;
        return (
          <button
            key={a.key}
            type="button"
            disabled={off}
            onClick={() => a.onSelect(row)}
            title={a.label}
            aria-label={a.label}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 font-semibold transition-[filter,background-color] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2",
              // Logical border: the seam sits between buttons in LTR and RTL
              // alike, and the last button never draws a trailing line.
              "border-e border-black/15 last:border-e-0 dark:border-white/15",
              "disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:brightness-100",
              // Compact on the desktop row; the mobile card keeps a 36px
              // target, which is the floor a thumb can hit reliably.
              card
                ? "h-9 flex-1 px-2.5 text-[11px]"
                : "h-7 gap-1 px-2 text-[11px] leading-none",
              TONE[a.tone ?? "default"],
            )}
          >
            {a.icon}
            <span className={card ? undefined : "hidden lg:inline"}>
              {a.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
