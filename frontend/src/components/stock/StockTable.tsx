"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Pagination } from "@/components/analytics/Pagination";

export interface StockColumn<T> {
  key: string;
  label: string;
  align?: "start" | "end";
  width?: string;
  /** Server sort token. Omit to make the header non-sortable. */
  sortField?: string;
  render: (row: T) => React.ReactNode;
  /** Hide below `lg`. */
  secondary?: boolean;
}

export interface StockSort {
  field: string;
  dir: "ASC" | "DESC";
}

interface Props<T> {
  rows: T[];
  columns: Array<StockColumn<T>>;
  rowKey: (row: T) => string;
  /** Server-driven pagination. */
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  /** Server-driven sort. */
  sort: StockSort;
  onSortChange: (sort: StockSort) => void;
  loading?: boolean;
  empty?: string;
  noun?: string;
  minWidth?: number;
  /** Per-row class (the movement table tints by direction). */
  rowClassName?: (row: T) => string | undefined;
}

/**
 * Server-controlled sortable + paginated table.
 *
 * Distinct from `analytics/PagedTable` (client-side over a bounded array): the
 * stock movement ledger is unbounded, so sort and page are round trips — this
 * component only reflects the state the page owns and emits change events.
 */
export function StockTable<T>({
  rows,
  columns,
  rowKey,
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  sort,
  onSortChange,
  loading,
  empty = "No rows match these filters.",
  noun = "rows",
  minWidth = 720,
  rowClassName,
}: Props<T>) {
  const toggleSort = (field: string): void => {
    onSortChange(
      sort.field === field
        ? { field, dir: sort.dir === "ASC" ? "DESC" : "ASC" }
        : { field, dir: "DESC" },
    );
  };

  return (
    <div>
      <div
        className={cn(
          "cs-scroll-thin -mx-1 overflow-x-auto px-1 transition-opacity",
          loading && "pointer-events-none opacity-50",
        )}
      >
        <table
          className="w-full border-collapse text-[12.5px]"
          style={{ minWidth }}
        >
          <thead>
            <tr className="border-b border-[var(--border)]">
              {columns.map((c) => {
                const active = sort.field === c.sortField;
                return (
                  <th
                    key={c.key}
                    style={{ width: c.width }}
                    aria-sort={
                      active
                        ? sort.dir === "ASC"
                          ? "ascending"
                          : "descending"
                        : undefined
                    }
                    className={cn(
                      "whitespace-nowrap pb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]",
                      c.align === "end" ? "text-end" : "text-start",
                      c.secondary && "hidden lg:table-cell",
                    )}
                  >
                    {c.sortField ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.sortField!)}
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
            {rows.length === 0 && !loading ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="py-10 text-center text-[12.5px] text-[var(--text-muted)]"
                >
                  {empty}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  className={cn(
                    "border-b border-[var(--border)]/50 last:border-0 hover:bg-[var(--surface-muted)]/60",
                    rowClassName?.(row),
                  )}
                >
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={cn(
                        "py-2 align-middle",
                        c.align === "end" ? "text-end" : "text-start",
                        c.secondary && "hidden lg:table-cell",
                      )}
                    >
                      {c.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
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

function SortMark({
  active,
  dir,
}: {
  active: boolean;
  dir: "ASC" | "DESC";
}) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 12 12"
      aria-hidden
      className={cn("shrink-0", !active && "opacity-40")}
    >
      <path
        d="M6 1 9.5 5H2.5z"
        fill="currentColor"
        opacity={active && dir === "DESC" ? 0.2 : 1}
      />
      <path
        d="M6 11 2.5 7h7z"
        fill="currentColor"
        opacity={active && dir === "ASC" ? 0.2 : 1}
      />
    </svg>
  );
}
