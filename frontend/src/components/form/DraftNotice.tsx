"use client";

import * as React from "react";

/**
 * "These values came off your disk, not the server."
 *
 * A restore that happens SILENTLY is worse than no restore. The user opens what
 * they believe is a blank create form, finds it populated, and cannot tell
 * whether they are looking at their own abandoned typing or a real saved
 * record — so they either save something they did not mean to, or clear
 * thirteen fields by hand to be sure. This bar answers both questions in one
 * line and gives them the one-click exit.
 *
 * Rendered at the TOP of the dialog body, above the first field, because it
 * changes how everything below it should be read.
 */
export function DraftNotice({
  show,
  onDiscard,
}: {
  show: boolean;
  onDiscard: () => void;
}) {
  if (!show) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs">
      <span className="font-medium">Restored your unsaved changes.</span>
      <span className="text-[var(--text-body)]">Nothing has been saved yet.</span>
      <button
        type="button"
        onClick={onDiscard}
        className="ms-auto rounded-[var(--radius-sm)] px-2 py-1 font-semibold text-[var(--color-primary)] transition hover:bg-[var(--surface)]"
      >
        Discard
      </button>
    </div>
  );
}
