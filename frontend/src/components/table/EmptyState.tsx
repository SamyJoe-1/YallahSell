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
    <svg width="128" height="128" viewBox="0 0 160 160" fill="none" aria-hidden="true">
      <ellipse cx="80" cy="132" rx="40" ry="7" className="fill-[var(--surface-muted)]" />

      {/* the same isometric crate as the empty state, so "no results" reads
          as a sibling of "no data" rather than an unrelated icon */}
      <g opacity="0.9">
        <path d="M40 78 100 78 100 118 40 118 Z" className="fill-[var(--surface-muted)]" />
        <path d="M100 78 122 66 122 106 100 118 Z" className="fill-[var(--surface-muted)] opacity-70" />
        <path d="M40 78 62 66 122 66 100 78 Z" className="fill-[var(--surface)] stroke-[var(--border)]" strokeWidth="1.5" />
      </g>

      {/* magnifier, searching the empty crate and coming up short */}
      <circle
        cx="88"
        cy="60"
        r="26"
        className="fill-[var(--surface)] stroke-[var(--color-primary)]"
        strokeWidth="6"
      />
      <path
        d="M107 79 L126 98"
        className="stroke-[var(--color-primary)]"
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M77 49 L99 71"
        className="stroke-[var(--color-danger)]"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path
        d="M99 49 L77 71"
        className="stroke-[var(--color-danger)]"
        strokeWidth="4.5"
        strokeLinecap="round"
      />

      <circle cx="132" cy="34" r="4" className="fill-[var(--color-accent)]" opacity="0.7" />
      <circle cx="26" cy="52" r="3" className="fill-[var(--color-accent)]" opacity="0.5" />
    </svg>
  );
}

/**
 * An open crate, empty, viewed from a slight angle — with a soft contact
 * shadow so it sits on the page instead of floating on it. Reads as "nothing
 * has been put here yet" at a glance, in both themes, without a second asset.
 */
function EmptyArt() {
  return (
    <svg width="128" height="128" viewBox="0 0 160 160" fill="none" aria-hidden="true">
      <ellipse cx="80" cy="132" rx="46" ry="8" className="fill-[var(--surface-muted)]" />

      {/* back inner walls, so the crate reads as hollow, not a flat card */}
      <path
        d="M35 74 80 96 80 132 35 110 Z"
        className="fill-[var(--surface-muted)]"
      />
      <path
        d="M125 74 80 96 80 132 125 110 Z"
        className="fill-[var(--surface-muted)] opacity-70"
      />

      {/* front and side faces */}
      <path
        d="M35 74 80 52 125 74 80 96 Z"
        className="fill-[var(--surface)] stroke-[var(--color-primary)]"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M35 74 35 110 80 132 80 96 Z"
        className="fill-[var(--surface)] stroke-[var(--color-primary)]"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M125 74 125 110 80 132 80 96 Z"
        className="fill-[var(--surface-muted)] stroke-[var(--color-primary)]"
        strokeWidth="4"
        strokeLinejoin="round"
      />

      {/* plank seams, so the faces don't read as flat colour fills */}
      <path d="M57 63 57 107 M103 63 103 107" className="stroke-[var(--color-primary)]" strokeWidth="1.5" opacity="0.3" />
      <path d="M52 85 80 101 M108 85 80 101" className="stroke-[var(--color-primary)]" strokeWidth="1.5" opacity="0.3" />

      {/* a lone sheet, mid-fall, the last thing that ever left this crate */}
      <g transform="rotate(-8 129 40)">
        <rect x="110" y="18" width="38" height="26" rx="3" className="fill-[var(--surface)] stroke-[var(--color-accent)]" strokeWidth="2.5" />
        <path d="M117 27h24M117 34h16" className="stroke-[var(--color-accent)]" strokeWidth="2.5" strokeLinecap="round" opacity="0.8" />
      </g>

      <circle cx="27" cy="40" r="4" className="fill-[var(--color-accent)]" opacity="0.6" />
      <circle cx="140" cy="98" r="3" className="fill-[var(--color-primary)]" opacity="0.35" />
    </svg>
  );
}
