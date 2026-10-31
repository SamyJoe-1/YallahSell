"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Pagination } from "./Pagination";

/**
 * PagedTable's server-backed twin: the same header, row and sort-mark styling,
 * but sorting and paging are CONTROLLED — the page asks the API for one sorted
 * page instead of slicing a full result set it does not have.
 *
 * `visibleRows` caps the body height (sticky header, vertical scroll) so a
 * 25-row page reads as a compact panel and the rest scrolls inside it.
 */
export interface ServerColumn<T> {
  key: string;
  label: string;
  align?: "start" | "end";
  width?: string;
  render: (row: T) => React.ReactNode;
  /** Server sort key for this column. Omit to make the header plain text. */
  sortKey?: string;
  secondary?: boolean;
}

export interface ServerSort {
  key: string;
  dir: "ASC" | "DESC";
}

interface Props<T> {
  rows: T[];
  columns: Array<ServerColumn<T>>;
  rowKey: (row: T) => string;
  sort: ServerSort;
  onSortChange: (sort: ServerSort) => void;
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  loading?: boolean;
  noun?: string;
  empty?: string;
  visibleRows?: number;
  minWidth?: number;
  className?: string;
}

/** Row ≈ 2.9rem (two-line cells: a date over a duration, a pill over a note), header ≈ 2rem. */
const ROW_REM = 2.9;
const HEAD_REM = 2;

export function ServerPagedTable<T>({
  rows,
  columns,
  rowKey,
  sort,
  onSortChange,
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  loading,
  noun = "rows",
  empty = "No rows match these filters.",
  visibleRows = 8,
  minWidth = 760,
  className,
}: Props<T>) {
  const toggleSort = (key: string): void => {
    onSortChange(
      sort.key === key
        ? { key, dir: sort.dir === "ASC" ? "DESC" : "ASC" }
        : { key, dir: "DESC" },
    );
  };

  if (!loading && rows.length === 0) {
    return (
      <p className={cn("py-8 text-center text-[12.5px] text-[var(--text-muted)]", className)}>
        {empty}
      </p>
    );
  }

  return (
    <div className={cn(loading && "opacity-60 transition-opacity", className)}>
      <div
        className="cs-scroll-thin -mx-1 overflow-auto px-1"
        style={{ maxHeight: `${HEAD_REM + ROW_REM * visibleRows}rem` }}
      >
        <table className="w-full border-collapse text-[12.5px]" style={{ minWidth }}>
          <thead className="sticky top-0 z-[2] bg-[var(--surface)]">
            <tr className="border-b border-[var(--border)]">
              {columns.map((c) => {
                const active = sort.key === c.sortKey;
                return (
                  <th
                    key={c.key}
                    style={{ width: c.width }}
                    aria-sort={active ? (sort.dir === "ASC" ? "ascending" : "descending") : undefined}
                    className={cn(
                      "py-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]",
                      c.align === "end" ? "text-end" : "text-start",
                      c.secondary && "hidden lg:table-cell",
                    )}
                  >
                    {c.sortKey ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.sortKey!)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-[3px] transition-colors hover:text-[var(--text)]",
                          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                          active && "text-[var(--text)]",
                          c.align === "end" && "flex-row-reverse",
                        )}
                      >
                        {c.label}
                        <SortMark active={active} dir={sort.dir} />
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
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                className="border-b border-[var(--border)]/50 last:border-0 hover:bg-[var(--surface-muted)]/60"
              >
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      "py-2 pe-2 align-top",
                      c.align === "end" ? "text-end" : "text-start",
                      c.secondary && "hidden lg:table-cell",
                    )}
                  >
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        noun={noun}
      />
    </div>
  );
}

function SortMark({ active, dir }: { active: boolean; dir: "ASC" | "DESC" }) {
  return (
    <svg width="9" height="9" viewBox="0 0 12 12" aria-hidden className={cn(!active && "opacity-35")}>
      <path d="M6 2 9 5.5H3z" fill="currentColor" opacity={active && dir === "DESC" ? 0.25 : 1} />
      <path d="M6 10 3 6.5h6z" fill="currentColor" opacity={active && dir === "ASC" ? 0.25 : 1} />
    </svg>
  );
}
