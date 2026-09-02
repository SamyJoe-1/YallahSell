"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

export const PAGE_SIZES = [10, 25, 50, 100] as const;

interface Props {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  /** What is being counted, for the "1–25 of 360 rows" line. */
  noun?: string;
}

/**
 * Windowed page numbers with first/last always present:
 * `1 … 4 5 6 … 20`. Never a bare Prev/Next pair — on a 15-page table that is
 * fourteen clicks to reach the end, and it hides how much table there even is.
 */
function pageWindow(page: number, pageCount: number): Array<number | "gap"> {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const out: Array<number | "gap"> = [1];
  const from = Math.max(2, page - 1);
  const to = Math.min(pageCount - 1, page + 1);
  if (from > 2) out.push("gap");
  for (let p = from; p <= to; p++) out.push(p);
  if (to < pageCount - 1) out.push("gap");
  out.push(pageCount);
  return out;
}

export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  noun = "rows",
}: Props) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pageCount);
  const from = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const to = Math.min(total, current * pageSize);

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[var(--border)]/60 pt-2.5 print:hidden">
      <div className="flex items-center gap-3">
        <p className="text-[11.5px] text-[var(--text-muted)]">
          <span className="font-semibold tabular-nums text-[var(--text)]">
            {from.toLocaleString("en-US")}–{to.toLocaleString("en-US")}
          </span>{" "}
          of <span className="tabular-nums">{total.toLocaleString("en-US")}</span> {noun}
        </p>
        <label className="flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
          <span className="hidden sm:inline">Rows</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="h-7 rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface)] px-1.5 text-[11.5px] font-semibold text-[var(--text)] focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
          >
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>

      <nav className="flex items-center gap-1" aria-label="Pagination">
        <Step
          label="Previous page"
          disabled={current <= 1}
          onClick={() => onPageChange(current - 1)}
          dir="prev"
        />
        {pageWindow(current, pageCount).map((p, i) =>
          p === "gap" ? (
            <span key={`gap-${i}`} aria-hidden className="px-1 text-[11.5px] text-[var(--text-muted)]">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              aria-current={p === current ? "page" : undefined}
              onClick={() => onPageChange(p)}
              className={cn(
                "h-7 min-w-[28px] rounded-[var(--radius-xs)] px-1.5 text-[11.5px] font-semibold tabular-nums transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
                p === current
                  ? "bg-primary-600 text-white shadow-sm"
                  : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]",
              )}
            >
              {p}
            </button>
          ),
        )}
        <Step
          label="Next page"
          disabled={current >= pageCount}
          onClick={() => onPageChange(current + 1)}
          dir="next"
        />
      </nav>
    </div>
  );
}

function Step({
  label,
  disabled,
  onClick,
  dir,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  dir: "prev" | "next";
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex h-7 w-7 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-colors",
        "hover:bg-[var(--surface-muted)] hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        "disabled:pointer-events-none disabled:opacity-35",
      )}
    >
      {/* Mirrors in RTL with the rest of the layout — the arrow means
          "backwards through the list", not "left". */}
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden
        className={dir === "prev" ? "rtl:rotate-180" : "rotate-180 rtl:rotate-0"}
      >
        <path d="M15 6 9 12l6 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}
