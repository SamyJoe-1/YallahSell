"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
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
  t,
}: Props<Row>) {
  // `secondary` columns are the ones already hidden on a laptop; showing them
  // on a phone would make the smallest screen the densest one.
  const primary = columns.find((c) => c.primary) ?? columns[0];
  const rest = columns.filter(
    (c) => c !== primary && !c.hideOnCard && !c.secondary,
  );

  return (
    <ul className="flex flex-col gap-2.5 p-2.5">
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
                  <dt className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
                    {c.label}
                  </dt>
                  <dd className="min-w-0 flex-1 truncate text-end text-sm">
                    {c.render(row)}
                  </dd>
                </div>
              ))}
            </dl>

            {actions.length > 0 && (
              // flex-wrap with grow: the buttons share one row while they fit,
              // and each takes a full row once they don't — no breakpoint
              // guessing, the content decides.
              <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                {actions.map((a) => {
                  const off = a.disabled?.(row) ?? false;
                  return (
                    <button
                      key={a.key}
                      type="button"
                      disabled={off}
                      onClick={() => a.onSelect(row)}
                      className={cn(
                        "inline-flex h-9 min-w-[7rem] flex-1 items-center justify-center gap-1.5",
                        "rounded-[var(--radius-md)] text-xs font-semibold transition-colors disabled:opacity-40",
                        a.tone === "danger"
                          ? "bg-danger/10 text-danger active:bg-danger/20"
                          : a.tone === "warning"
                            ? "bg-warning/10 text-warning active:bg-warning/20"
                            : a.tone === "success"
                              ? "bg-success/10 text-success active:bg-success/20"
                              : "bg-[var(--surface-muted)] text-[var(--text)] active:bg-[var(--border)]",
                      )}
                    >
                      {a.icon}
                      {a.label}
                    </button>
                  );
                })}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
