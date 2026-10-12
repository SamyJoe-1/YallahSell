"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { RowActionGroup } from "./RowActionGroup";
import type { Column, RowAction } from "./types";
import type { Translate } from "@/lib/i18n";

/**
 * The ≤727px view: cards, not a horizontally-scrolling table.
 *
 * A ten-column admin table on a 390px screen is technically scrollable and
 * practically unusable — the reader loses the row while chasing a column, and
 * the header scrolls out of sight so the values stop meaning anything. A card
 * carries its own labels, so no value is ever orphaned from its column name.
 *
 * Card anatomy, top to bottom:
 *   checkbox (top-start, fixed)   ·   primary value (top-end, accented)
 *   ───────────────────────────── hairline
 *   key: value                    ← one line per remaining column
 *   [action] [action] [action]    ← wraps to one-per-row when it cannot fit
 *
 * Height is deliberately bounded so 1–3 cards fit a phone viewport: the value
 * side truncates rather than wrapping to three lines, and the full text stays
 * available via `title`.
 */

interface Props<Row> {
  rows: Row[];
  columns: Array<Column<Row>>;
  rowKey: (row: Row) => string;
  actions: Array<RowAction<Row>>;
  selectable: boolean;
  selected: Set<string>;
  onToggle: (key: string) => void;
  /** Select/clear every row on the page. Shown only once something is ticked. */
  onToggleAll?: () => void;
  t: Translate;
}

export function MobileCardList<Row>({
  rows,
  columns,
  rowKey,
  actions,
  selectable,
  selected,
  onToggle,
  onToggleAll,
  t,
}: Props<Row>) {
  // `secondary` columns are the ones already hidden on a laptop; showing them
  // on a phone would make the smallest screen the densest one.
  const primary = columns.find((c) => c.primary) ?? columns[0];
  const rest = columns.filter(
    (c) => c !== primary && !c.hideOnCard && !c.secondary,
  );

  const allTicked = rows.length > 0 && rows.every((r) => selected.has(rowKey(r)));
  // The desktop header checkbox has no card equivalent, so the control appears
  // only once a selection exists — it never adds chrome to an untouched list.
  const showSelectAll = selectable && !!onToggleAll && selected.size > 0;

  return (
    // Up to 2 cards per row, each at least 300px; when two 300px cards don't
    // fit the container, the single column fills the full width. The max() makes
    // the minimum at least half the row, so a third column can never appear.
    <ul
      className="grid gap-2.5 p-2.5"
      style={{
        gridTemplateColumns:
          "repeat(auto-fit, minmax(max(280px, calc((100% - 10px) / 2)), 1fr))",
      }}
    >
      {showSelectAll && (
        <li className="sticky top-0 z-10 col-span-full -mx-0.5 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
          <label className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
            <input
              type="checkbox"
              checked={allTicked}
              ref={(el) => {
                if (el) el.indeterminate = !allTicked;
              }}
              onChange={onToggleAll}
              className="h-5 w-5 shrink-0 accent-[var(--color-primary)]"
            />
            <span>{t("table.selectAll")}</span>
          </label>
        </li>
      )}
      {rows.map((row) => {
        const k = rowKey(row);
        const on = selected.has(k);
        return (
          <li
            key={k}
            className={cn(
              "rounded-[var(--radius-lg)] border bg-[var(--surface)] p-3 transition-colors",
              on
                ? "border-primary-500 bg-primary-500/5"
                : "border-[var(--border)]",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              {selectable ? (
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => onToggle(k)}
                  aria-label={t("table.selectRow")}
                  // 20px box + padding clears the 44px touch-target floor
                  // without making the card look like a form.
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primary)]"
                />
              ) : (
                <span />
              )}
              <div className="min-w-0 text-end">
                <p className="truncate text-base font-bold text-primary-600 dark:text-primary-300">
                  {primary?.render(row)}
                </p>
              </div>
            </div>

            <div className="my-2.5 h-px bg-[var(--border)]" />

            <dl className="flex flex-col gap-1.5">
              {rest.map((c) => (
                <div key={c.key} className="flex items-center justify-between gap-3">
                  <dt className="shrink-0 text-[11px] font-semibold tracking-wide text-[var(--text-body)]">
                    {c.label}
                  </dt>
                  {/* `flex justify-end`, not just `text-end`: a cell whose
                      render returns a block-level flex node (the Product cell's
                      thumbnail + title row) ignores `text-align`, so it used to
                      sit hard-left while every inline value hugged the right —
                      the row read as pointing the wrong way. Justifying the dd
                      itself pushes ANY child, inline or flex, to the end.
                      `[&>*]:min-w-0` lets the child's own `truncate` bite. */}
                  <dd className="flex min-w-0 flex-1 items-center justify-end gap-2 overflow-hidden text-end text-sm [&>*]:min-w-0">
                    {c.render(row)}
                  </dd>
                </div>
              ))}
            </dl>

            {actions.length > 0 && (
              // The same welded group as the table cell, stretched to the card
              // width: the buttons divide the row evenly and each keeps the
              // 40px touch height.
              <div className="mt-3 border-t border-[var(--border)] pt-3">
                <RowActionGroup row={row} actions={actions} variant="card" />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
