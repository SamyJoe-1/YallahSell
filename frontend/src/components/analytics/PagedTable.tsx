"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Pagination } from "./Pagination";

export interface PagedColumn<T> {
  key: string;
  label: string;
  align?: "start" | "end";
  width?: string;
  render: (row: T, absoluteIndex: number) => React.ReactNode;
  /**
   * Value the column sorts on. Omit to make the column unsortable — a header
   * that looks clickable and does nothing is worse than a plain one.
   */
  sortValue?: (row: T) => number | string;
  /** Magnitude behind the cell, drawn as a share bar. Never for rates. */
  bar?: (row: T) => number | null;
  /** Hide below `lg` — the columns a phone can live without. */
  secondary?: boolean;
}

export interface SortState {
  key: string;
  dir: "asc" | "desc";
}

interface Props<T> {
  rows: T[];
  columns: Array<PagedColumn<T>>;
  rowKey: (row: T) => string;
  /** Initial sort; the table owns it from then on. */
  defaultSort?: SortState;
  defaultPageSize?: number;
  /** Show the running row number (1-based, across pages). */
  numbered?: boolean;
  noun?: string;
  empty?: string;
  /** Sticky first column on horizontal scroll — the row's identity. */
  stickyFirst?: boolean;
  /**
   * Anything that changes which rows exist. Page resets to 1 when it changes:
   * being left on page 9 of a result set that now has 2 pages shows an empty
   * table and reads as "the filter broke".
   */
  resetKey?: string;
  /**
   * Minimum table width before the container scrolls horizontally. A ten-column
   * scorecard squeezed into 600px is unreadable in a way a scrollbar is not, so
   * wide tables overflow rather than crushing every number.
   */
  minWidth?: number;
  className?: string;
}

/**
 * Sortable, paginated table.
 *
 * Distinct from `RankTable` (fixed top-N summaries) and from the app's
 * `DataTable` (the server-backed list surface with selection and row actions).
 * This one is for a bounded-but-large client-side result set — the agent x day
 * grid is 12 agents x 30 days = 360 rows, which is far too many to dump and far
 * too few to justify a server round trip.
 *
 * Sorting and paging are LOCAL state on purpose: they are a way of reading the
 * current result, not part of what the report says, so they do not belong in
 * the URL beside the filters that define it.
 */
export function PagedTable<T>({
  rows,
  columns,
  rowKey,
  defaultSort,
  defaultPageSize = 10,
  numbered,
  noun = "rows",
  empty = "No rows match these filters.",
  stickyFirst,
  resetKey = "",
  minWidth = 640,
  className,
}: Props<T>) {
  const [sort, setSort] = React.useState<SortState | null>(defaultSort ?? null);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(defaultPageSize);

  /**
   * Filters changed underneath us — go back to the first page.
   *
   * Done DURING RENDER against a remembered key, not in an effect. React's
   * documented "adjusting state when a prop changes" pattern: an effect would
   * paint page 9 of a two-page result first and correct it on the next frame,
   * which is a visible flash of an empty table every time a filter moves.
   */
  const [lastReset, setLastReset] = React.useState(resetKey);
  if (lastReset !== resetKey) {
    setLastReset(resetKey);
    setPage(1);
  }

  const changePageSize = (size: number): void => {
    setPageSize(size);
    // Row 200 is on page 8 at 25/page and does not exist at 100/page.
    setPage(1);
  };

  const sorted = React.useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const factor = sort.dir === "asc" ? 1 : -1;
    // Copy before sorting: `rows` is a memo owned by the caller, and sorting it
    // in place mutates the array every other panel on the page is reading.
    return [...rows].sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * factor;
      return String(av).localeCompare(String(bv)) * factor;
    });
  }, [rows, sort, columns]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const current = Math.min(page, pageCount);
  const start = (current - 1) * pageSize;
  const visible = sorted.slice(start, start + pageSize);

  const toggleSort = (key: string): void => {
    setSort((prev) =>
      prev?.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : // First click on a new column sorts DESCENDING: every sortable column
          // here is a performance figure, and "who is top" is the question.
          { key, dir: "desc" },
    );
    setPage(1);
  };

  if (rows.length === 0) {
    return <p className={cn("py-8 text-center text-[12.5px] text-[var(--text-muted)]", className)}>{empty}</p>;
  }

  return (
    <div className={className}>
      <div className="cs-scroll-thin -mx-1 overflow-x-auto px-1">
        <table className="w-full border-collapse text-[12.5px]" style={{ minWidth }}>
          <thead>
            <tr className="border-b border-[var(--border)]">
              {numbered && (
                <th className="w-9 pb-2 text-start text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  #
                </th>
              )}
              {columns.map((c, i) => {
                const active = sort?.key === c.key;
                const sticky = stickyFirst && i === 0 && !numbered;
                return (
                  <th
                    key={c.key}
                    style={{ width: c.width }}
                    aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "pb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]",
                      c.align === "end" ? "text-end" : "text-start",
                      c.secondary && "hidden lg:table-cell",
                      sticky && "sticky start-0 z-[1] bg-[var(--surface)]",
                    )}
                  >
                    {c.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-[3px] transition-colors hover:text-[var(--text)]",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                          active && "text-[var(--text)]",
                          c.align === "end" && "flex-row-reverse",
                        )}
                      >
                        {c.label}
                        <SortMark active={active} dir={sort?.dir} />
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {visible.map((row, i) => (
              <tr
                key={rowKey(row)}
                className="group border-b border-[var(--border)]/50 last:border-0 hover:bg-[var(--surface-muted)]/60"
              >
                {numbered && (
                  <td className="py-2 pe-1 text-[11px] tabular-nums text-[var(--text-muted)]">
                    {start + i + 1}
                  </td>
                )}
                {columns.map((c, ci) => {
                  const barValue = c.bar?.(row);
                  // Bars scale against the WHOLE result set, not the page, so
                  // turning to page 2 does not rescale every bar the reader has
                  // already calibrated their eye against.
                  const max = barValue == null ? 0 : maxOf(c, rows);
                  const width = barValue != null && max > 0 ? (barValue / max) * 100 : 0;
                  const sticky = stickyFirst && ci === 0 && !numbered;
                  return (
                    <td
                      key={c.key}
                      className={cn(
                        "relative py-2",
                        c.align === "end" ? "text-end" : "text-start",
                        c.secondary && "hidden lg:table-cell",
                        sticky &&
                          "sticky start-0 z-[1] bg-[var(--surface)] group-hover:bg-[var(--surface-muted)]",
                      )}
                    >
                      {width > 0 && (
                        <span
                          aria-hidden
                          className="absolute inset-y-1 end-0 rounded-[3px] bg-primary-500/12 dark:bg-primary-400/15"
                          style={{ width: `${Math.max(width, 2)}%` }}
                        />
                      )}
                      <span className="relative">{c.render(row, start + i)}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination
        page={current}
        pageSize={pageSize}
        total={sorted.length}
        onPageChange={setPage}
        onPageSizeChange={changePageSize}
        noun={noun}
      />
    </div>
  );
}

/**
 * Column maxima, cached per (column, rows) pair. Recomputing `Math.max` over
 * 360 rows inside every cell of every render is the kind of quiet O(n*m) that
 * only shows up once the window is a quarter instead of a month.
 */
const maxCache = new WeakMap<object, Map<string, number>>();
function maxOf<T>(col: PagedColumn<T>, rows: T[]): number {
  if (!col.bar) return 0;
  let perRows = maxCache.get(rows as unknown as object);
  if (!perRows) {
    perRows = new Map();
    maxCache.set(rows as unknown as object, perRows);
  }
  const hit = perRows.get(col.key);
  if (hit !== undefined) return hit;
  const value = Math.max(0, ...rows.map((r) => col.bar?.(r) ?? 0));
  perRows.set(col.key, value);
  return value;
}

function SortMark({ active, dir }: { active: boolean; dir?: "asc" | "desc" }) {
  return (
    <svg width="9" height="9" viewBox="0 0 12 12" aria-hidden className={cn(!active && "opacity-35")}>
      <path
        d="M6 2 9 5.5H3z"
        fill="currentColor"
        opacity={active && dir === "desc" ? 0.25 : 1}
      />
      <path
        d="M6 10 3 6.5h6z"
        fill="currentColor"
        opacity={active && dir === "asc" ? 0.25 : 1}
      />
    </svg>
  );
}
