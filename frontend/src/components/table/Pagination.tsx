"use client";

import type { MessageKey, Translate } from "@/lib/i18n";

import * as React from "react";
import { cn } from "@/lib/cn";
import type { PageInfo } from "./types";

/**
 * Build the page-button list with a gap.
 *
 * Rendering 400 buttons is not a design choice, it is an absence of one: the
 * row wraps to five lines and nothing on it is findable. The window keeps the
 * FIRST page, a band around the CURRENT page, and the LAST pages — the three
 * places anyone actually navigates to — and elides the rest.
 *
 * Returns numbers and "…" markers; the ellipsis carries its index so React
 * keys stay unique when both gaps are present.
 */
export function pageWindow(
  current: number,
  total: number,
  span = 1,
): Array<number | "gapL" | "gapR"> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);

  const out: Array<number | "gapL" | "gapR"> = [1];
  const start = Math.max(2, current - span);
  const end = Math.min(total - 1, current + span);

  // A gap that would hide exactly one page is pointless — "1 … 3" is wider
  // than "1 2 3" and tells the reader less.
  if (start > 3) out.push("gapL");
  else for (let i = 2; i < start; i += 1) out.push(i);

  for (let i = start; i <= end; i += 1) out.push(i);

  if (end < total - 2) out.push("gapR");
  else for (let i = end + 1; i < total; i += 1) out.push(i);

  out.push(total);
  return out;
}

/**
 * A sliding window of exactly `size` pages, clamped to the ends.
 *
 * Mobile shows no ellipsis, no jump-to select and no range summary — just
 * `‹ 3 4 5 6 7 ›` with the current page live. On page 4 of 40 that is 3–7, not
 * 1–5: the window follows you, so Next never scrolls the numbers out from under
 * the thumb that is tapping them.
 */
export function slidingWindow(
  current: number,
  total: number,
  size = 5,
): number[] {
  if (total <= size) return Array.from({ length: total }, (_, i) => i + 1);
  const half = Math.floor(size / 2);
  const start = Math.min(Math.max(1, current - half), total - size + 1);
  return Array.from({ length: size }, (_, i) => start + i);
}

interface Props {
  info: PageInfo;
  onPage: (page: number) => void;
  onPerPage: (n: number) => void;
  t: Translate;
  perPageOptions?: number[];
  /** ≤727px: window of 5, no summary, no jump-to, no page-size select. */
  mobile?: boolean;
  /** With `mobile`: small buttons, for a list inside a block. */
  compact?: boolean;
}

/**
 * One line: range summary, page buttons, jump-to select, page size.
 *
 * On a phone the summary and the controls stack, but the control row itself
 * never wraps — it scrolls horizontally instead. A pagination row that reflows
 * moves the Next button somewhere new on every page, which is precisely the
 * button a user is clicking repeatedly.
 */
export function Pagination({
  info,
  onPage,
  onPerPage,
  t,
  perPageOptions = [10, 25, 50, 100],
  mobile = false,
  compact = false,
}: Props) {
  const { page, totalPages, total, from, to } = info;
  const items = React.useMemo(
    () => pageWindow(page, totalPages),
    [page, totalPages],
  );
  const mobileItems = React.useMemo(
    () => slidingWindow(page, totalPages),
    [page, totalPages],
  );

  const btn =
    "inline-flex h-8 min-w-8 items-center justify-center rounded-[var(--radius-sm)] px-2 text-sm " +
    "transition-colors disabled:opacity-40 disabled:pointer-events-none";

  if (mobile) {
    const mBtn = cn(
      "inline-flex items-center justify-center transition-colors disabled:opacity-40 disabled:pointer-events-none",
      compact ? "h-7 min-w-7 rounded-[var(--radius-sm)] text-xs" : "h-10 min-w-10 rounded-[var(--radius-md)] text-sm",
    );
    return (
      <div className={cn("flex items-center justify-center border-t border-[var(--border)]", compact ? "gap-1 pt-2" : "gap-1.5 px-3 py-3")}>
        <button
          type="button"
          className={cn(mBtn, "px-3 active:bg-[var(--surface-muted)]")}
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          aria-label={t("table.prev")}
        >
          ‹
        </button>
        {mobileItems.map((p) => (
          <button
            key={p}
            type="button"
            aria-current={p === page ? "page" : undefined}
            className={cn(
              mBtn,
              p === page
                ? "bg-primary-600 font-bold text-white"
                : "active:bg-[var(--surface-muted)]",
            )}
            onClick={() => onPage(p)}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          className={cn(mBtn, "px-3 active:bg-[var(--surface-muted)]")}
          onClick={() => onPage(page + 1)}
          disabled={page >= totalPages}
          aria-label={t("table.next")}
        >
          ›
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 border-t border-[var(--border)] px-4 py-3 md:flex-row md:items-center md:justify-between">
      <p className="text-xs text-[var(--text-body)]">
        {total === 0
          ? t("table.empty")
          : t("table.range", { from, to, total })}
      </p>

      <div className="flex items-center gap-1 overflow-x-auto md:overflow-visible">
        <button
          type="button"
          className={cn(btn, "hover:bg-[var(--surface-muted)]")}
          onClick={() => onPage(page - 1)}
          disabled={page <= 1}
          aria-label={t("table.prev")}
        >
          ‹
        </button>

        {items.map((it, i) =>
          typeof it === "number" ? (
            <button
              key={it}
              type="button"
              aria-current={it === page ? "page" : undefined}
              className={cn(
                btn,
                it === page
                  ? "bg-primary-600 font-semibold text-white"
                  : "hover:bg-[var(--surface-muted)]",
              )}
              onClick={() => onPage(it)}
            >
              {it}
            </button>
          ) : (
            <span
              key={`${it}-${i}`}
              aria-hidden="true"
              className="px-1 text-sm text-[var(--text-body)]/60"
            >
              …
            </span>
          ),
        )}

        <button
          type="button"
          className={cn(btn, "hover:bg-[var(--surface-muted)]")}
          onClick={() => onPage(page + 1)}
          disabled={page >= totalPages}
          aria-label={t("table.next")}
        >
          ›
        </button>

        {/* Jump-to. Once the window elides pages, the elided ones are
            unreachable by clicking — this is how you get to page 43. */}
        {totalPages > 7 && (
          <select
            className="ms-2 h-8 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
            value={page}
            onChange={(e) => onPage(Number(e.target.value))}
            aria-label={t("table.goToPage")}
          >
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
              <option key={p} value={p}>
                {t("table.pageN", { n: p })}
              </option>
            ))}
          </select>
        )}

        <select
          className="ms-1 h-8 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2 text-xs"
          value={info.perPage}
          onChange={(e) => onPerPage(Number(e.target.value))}
          aria-label={t("table.perPage")}
        >
          {perPageOptions.map((n) => (
            <option key={n} value={n}>
              {t("table.perPageN", { n })}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
