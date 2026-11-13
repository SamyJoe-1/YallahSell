"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

export interface RankColumn<T> {
  key: string;
  label: string;
  align?: "start" | "end";
  width?: string;
  render: (row: T, index: number) => React.ReactNode;
  /**
   * Value used to draw the in-cell share bar. Return `null` for columns that
   * are not magnitudes — a bar behind an average or a percentage invites the
   * reader to compare two things that do not add up to a whole.
   */
  bar?: (row: T) => number | null;
}

interface Props<T> {
  rows: T[];
  columns: Array<RankColumn<T>>;
  rowKey: (row: T, index: number) => string;
  /** Show the 1/2/3 rank column. */
  ranked?: boolean;
  /** Rows shown before "Show all" appears. */
  limit?: number;
  empty?: string;
  /** Label of the button that reveals the rows past `limit`. */
  moreLabel?: string;
  className?: string;
}

/**
 * Compact ranked table with in-cell share bars.
 *
 * NOT the shared `DataTable`: that component is the interactive list surface —
 * server pagination, sorting, selection, row actions, its own export dialog.
 * These are fixed, already-ranked, already-bounded summaries of the window on
 * screen, and dropping the full grid on top of one would add a second, louder
 * set of controls to a page whose controls are the filter bar.
 *
 * The bar is drawn behind the number rather than as its own column: it costs no
 * horizontal space, and it puts the comparison in the same place the eye is
 * already reading.
 */
export function RankTable<T>({
  rows,
  columns,
  rowKey,
  ranked,
  limit,
  empty = "Nothing in this window.",
  moreLabel,
  className,
}: Props<T>) {
  const [expanded, setExpanded] = React.useState(false);
  // Every row is rendered; the ones past `limit` are only hidden on screen, so the
  // printed page (PDF) carries the WHOLE table, not just the top of it.
  const visible = rows;
  const collapsed = !!limit && !expanded;

  // Bars are scaled per column against the LARGEST value in the whole set, not
  // just the visible page, so expanding the table does not silently rescale
  // every bar the reader has already looked at.
  const maxima = React.useMemo(() => {
    const out: Record<string, number> = {};
    for (const col of columns) {
      if (!col.bar) continue;
      out[col.key] = Math.max(0, ...rows.map((r) => col.bar?.(r) ?? 0));
    }
    return out;
  }, [rows, columns]);

  if (rows.length === 0) {
    return <p className="py-6 text-center text-[12.5px] text-[var(--text-muted)]">{empty}</p>;
  }

  return (
    <div className={className}>
      <div className="cs-scroll-thin -mx-1 overflow-x-auto px-1">
        <table className="w-full min-w-[520px] border-collapse text-[12.5px]">
          <thead>
            <tr className="border-b border-[var(--border)]">
              {ranked && <th className="w-8 pb-2 text-start font-semibold text-[var(--text-muted)]">#</th>}
              {columns.map((c) => (
                <th
                  key={c.key}
                  style={{ width: c.width }}
                  className={cn(
                    "pb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]",
                    c.align === "end" ? "text-end" : "text-start",
                  )}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, i) => (
              <tr
                key={rowKey(row, i)}
                className={cn(
                  "border-b border-[var(--border)]/50 last:border-0 hover:bg-[var(--surface-muted)]/60",
                  collapsed && i >= (limit ?? 0) && "hidden print:table-row",
                )}
              >
                {ranked && (
                  <td className="py-2 pe-1">
                    <RankBadge rank={i + 1} />
                  </td>
                )}
                {columns.map((c) => {
                  const barValue = c.bar?.(row);
                  const max = maxima[c.key] ?? 0;
                  const pct = barValue != null && max > 0 ? (barValue / max) * 100 : 0;
                  return (
                    <td
                      key={c.key}
                      className={cn("relative py-2", c.align === "end" ? "text-end" : "text-start")}
                    >
                      {pct > 0 && (
                        <span
                          aria-hidden
                          className="absolute inset-y-1 end-0 rounded-[3px] bg-primary-500/12 dark:bg-primary-400/15"
                          style={{ width: `${Math.max(pct, 2)}%` }}
                        />
                      )}
                      <span className="relative">{c.render(row, i)}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {limit && rows.length > limit && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-2.5 text-[12px] font-semibold text-primary-600 hover:underline dark:text-primary-300 print:hidden"
        >
          {expanded ? "Show less" : (moreLabel ?? `Show all ${rows.length}`)}
        </button>
      )}
    </div>
  );
}

/** Gold/silver/bronze for the top three, plain number after that. */
function RankBadge({ rank }: { rank: number }) {
  const medal =
    rank === 1
      ? "bg-amber-400/25 text-amber-700 dark:text-amber-300"
      : rank === 2
        ? "bg-neutral-400/25 text-neutral-700 dark:text-neutral-300"
        : rank === 3
          ? "bg-orange-500/20 text-orange-700 dark:text-orange-300"
          : "text-[var(--text-muted)]";
  return (
    <span
      className={cn(
        "inline-flex h-5 w-5 items-center justify-center rounded-full text-[10.5px] font-bold tabular-nums",
        medal,
      )}
    >
      {rank}
    </span>
  );
}
