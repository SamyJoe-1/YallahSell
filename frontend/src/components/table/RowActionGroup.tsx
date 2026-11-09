"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { RowActionMenu } from "./RowActionMenu";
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

/**
 * Base classes every segment shares — the logical seam between buttons (LTR and
 * RTL alike, last child never draws a trailing line) and the flex centering.
 * Exported so `RowActionMenu`'s "Options" trigger welds into the same pill.
 */
export const ROW_ACTION_SEGMENT =
  "inline-flex items-center justify-center gap-1.5 font-semibold transition-[filter,background-color] " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 " +
  "border-e border-black/15 last:border-e-0 dark:border-white/15";

export function RowActionGroup<Row>({ row, actions, variant }: Props<Row>) {
  const visible = actions.filter((a) => !a.hidden?.(row));
  if (visible.length === 0) return null;
  const card = variant === "card";

  // `menu` actions collapse into one "Options" trigger; the rest stay as their
  // own buttons. The trigger sits in the MIDDLE of the pill — after the plain
  // actions (View), before the destructive ones (Delete) — so "Options" reads
  // as the centre of gravity and the red button stays pinned to the edge where
  // a mis-click is least likely.
  const pinned = visible.filter((a) => !a.menu && a.beforeMenu);
  const inline = visible.filter((a) => !a.menu && !a.beforeMenu);
  const menu = visible.filter((a) => a.menu);
  const splitAt = (() => {
    const i = inline.findIndex((a) => a.tone === "danger" || a.afterMenu);
    return i === -1 ? inline.length : i;
  })();
  const leading = [...pinned, ...inline.slice(0, splitAt)];
  const trailing = inline.slice(splitAt);

  const renderBtn = (a: RowAction<Row>) => {
    const off = a.disabled?.(row) ?? false;
    // Default hover text is the label; a disabled row can override it to say
    // WHY (e.g. "Under review").
    const hint = a.title?.(row) ?? a.label;
    return (
      <button
        key={a.key}
        type="button"
        // NOT the native `disabled` attribute: a disabled button receives no
        // pointer events, so its `title` tooltip never shows — and the tooltip
        // is the whole point of an off row here. `aria-disabled` plus an
        // onClick guard keeps it inert while still hoverable.
        aria-disabled={off || undefined}
        onClick={() => {
          if (off) return;
          a.onSelect(row);
        }}
        title={hint}
        aria-label={hint}
        className={cn(
          ROW_ACTION_SEGMENT,
          off && "cursor-not-allowed opacity-45 hover:brightness-100",
          // Compact on the desktop row; the mobile card keeps a 36px target,
          // which is the floor a thumb can hit reliably.
          card ? "h-9 flex-1 px-2.5 text-[11px]" : "h-7 gap-1 px-2 text-[11px] leading-none",
          TONE[a.tone ?? "default"],
        )}
      >
        {a.icon}
        <span className={card ? undefined : "hidden lg:inline"}>{a.label}</span>
      </button>
    );
  };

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
      {leading.map(renderBtn)}

      {menu.length > 0 && (
        <RowActionMenu
          row={row}
          actions={menu}
          variant={variant}
          triggerClassName={ROW_ACTION_SEGMENT}
        />
      )}

      {trailing.map(renderBtn)}
    </div>
  );
}
