"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { XIcon } from "./icons";
import type { Translate } from "@/lib/i18n";

/**
 * What a list shows when it has no rows.
 *
 * "Nothing to show" in grey 12px reads as a broken page. The two states below
 * are genuinely different situations and must not look the same:
 *
 *   FILTERED  — rows exist, the current filter excludes them. The user did
 *               this, and the fix is theirs: clear the filter.
 *   EMPTY     — the table itself has nothing yet. Nothing is wrong; the answer
 *               is to create the first one, or wait for data to arrive.
 *
 * Collapsing both into one message is why people file "the products page is
 * broken" when they simply left a date filter on.
 */
export function EmptyState({
  filtered,
  onClear,
  onCreate,
  createLabel,
  t,
}: {
  filtered: boolean;
  onClear: () => void;
  onCreate?: () => void;
  createLabel?: string;
  t: Translate;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
      {filtered ? <NoMatchArt /> : <EmptyArt />}

      <h3 className="mt-5 text-base font-semibold">
        {t(filtered ? "empty.filteredTitle" : "empty.title")}
      </h3>
      <p className="mt-1.5 max-w-sm text-sm text-[var(--text-body)]">
        {t(filtered ? "empty.filteredBody" : "empty.body")}
      </p>

      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {filtered && (
          <Button size="sm" variant="danger" onClick={onClear}>
            <XIcon />
            {t("table.clearAll")}
          </Button>
        )}
        {!filtered && onCreate && createLabel && (
          <Button size="sm" onClick={onCreate}>
            {createLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Inline SVG, not an image file: it inherits `currentColor` and the theme
 * tokens, so it is correct in light and dark without shipping two assets — and
 * it costs no request on a page that already made one for its data.
 */
function NoMatchArt() {
  return (
    <svg width="104" height="104" viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <circle cx="60" cy="60" r="52" className="fill-[var(--surface-muted)]" />
      <circle
        cx="53"
        cy="53"
        r="24"
        className="stroke-[var(--color-primary)]"
        strokeWidth="5"
        fill="none"
        opacity="0.9"
      />
      <path
        d="M71 71 L88 88"
        className="stroke-[var(--color-primary)]"
        strokeWidth="6"
        strokeLinecap="round"
      />
      {/* the "no match" slash through the lens */}
      <path
        d="M44 44 L62 62"
        className="stroke-[var(--color-danger)]"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M62 44 L44 62"
        className="stroke-[var(--color-danger)]"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="97" cy="30" r="5" className="fill-[var(--color-accent)]" opacity="0.7" />
      <circle cx="22" cy="92" r="3.5" className="fill-[var(--color-accent)]" opacity="0.5" />
    </svg>
  );
}

function EmptyArt() {
  return (
    <svg width="104" height="104" viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <circle cx="60" cy="60" r="52" className="fill-[var(--surface-muted)]" />
      {/* an open, empty tray */}
      <path
        d="M28 52 h64 a4 4 0 0 1 4 4 v26 a6 6 0 0 1 -6 6 H30 a6 6 0 0 1 -6 -6 V56 a4 4 0 0 1 4 -4 z"
        className="fill-[var(--surface)] stroke-[var(--color-primary)]"
        strokeWidth="4"
      />
      <path
        d="M24 68 h22 a4 4 0 0 1 4 4 a4 4 0 0 0 4 4 h12 a4 4 0 0 0 4 -4 a4 4 0 0 1 4 -4 h22"
        className="stroke-[var(--color-primary)]"
        strokeWidth="4"
        fill="none"
        strokeLinejoin="round"
      />
      {/* the sheets that would have been in it */}
      <rect x="42" y="26" width="36" height="20" rx="3" className="fill-[var(--color-accent)]" opacity="0.35" />
      <rect x="48" y="34" width="24" height="4" rx="2" className="fill-[var(--color-accent)]" opacity="0.8" />
      <circle cx="96" cy="32" r="5" className="fill-[var(--color-accent)]" opacity="0.6" />
      <circle cx="24" cy="94" r="3.5" className="fill-[var(--color-primary)]" opacity="0.4" />
    </svg>
  );
}
