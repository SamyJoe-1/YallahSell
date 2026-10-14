"use client";

import * as React from "react";
import type { Translate } from "@/lib/i18n";
import { FilterGlyph } from "./icons";

/**
 * Mobile search — its own sheet, separate from the filter panel.
 *
 * Search is the one filter people reach for constantly, and burying it behind
 * "Filters → scroll → the first field" costs three taps for the most common
 * action on the screen. It gets its own button and its own sheet.
 *
 * Slides from the TOP and autofocuses: the keyboard takes the bottom half of a
 * phone the instant the field focuses, so a bottom sheet would place the input
 * under the keyboard it just summoned.
 */
export function SearchSheet({
  open,
  value,
  onClose,
  onSubmit,
  onFilters,
  t,
}: {
  open: boolean;
  value: string;
  onClose: () => void;
  onSubmit: (q: string) => void;
  /** Swap this sheet for the full filter panel. Omitted ⇒ no button. */
  onFilters?: () => void;
  t: Translate;
}) {
  const [q, setQ] = React.useState(value);
  const ref = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (open) {
      setQ(value);
      // A frame's delay: focusing inside the same tick the element mounts is
      // ignored by iOS Safari, which requires the node to be laid out first.
      const id = requestAnimationFrame(() => ref.current?.focus());
      return () => cancelAnimationFrame(id);
    }
  }, [open, value]);

  if (!open) return null;

  const submit = (): void => {
    onSubmit(q.trim());
    onClose();
  };

  return (
    <>
      <div
        className="fixed inset-0 z-[90] bg-black/40 cs-tbl-scrim"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("table.search")}
        // Start beside the desktop sidebar (--cs-shell-inset), never under it.
        style={{ insetInlineStart: "var(--cs-shell-inset, 0px)" }}
        className="fixed inset-x-0 top-0 z-[91] border-b border-[var(--border)] bg-[var(--surface)] p-3 shadow-xl cs-tbl-sheet"
      >
        <div className="flex items-center gap-2">
          {onFilters && (
            <button
              type="button"
              onClick={onFilters}
              aria-label={t("table.filters")}
              title={t("table.filters")}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[8px] border border-[var(--border)] text-[var(--text-body)] active:bg-[var(--surface-muted)] [&_svg]:!h-[20px] [&_svg]:!w-[20px]"
            >
              <FilterGlyph />
            </button>
          )}
          <input
            ref={ref}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
              if (e.key === "Escape") onClose();
            }}
            placeholder={t("table.search")}
            className="h-11 min-w-0 flex-1 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-base focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
          />
          <button
            type="button"
            onClick={submit}
            className="h-11 rounded-[var(--radius-md)] bg-primary-600 px-4 text-sm font-semibold text-white active:bg-primary-700"
          >
            {t("table.apply")}
          </button>
        </div>
      </div>
    </>
  );
}
