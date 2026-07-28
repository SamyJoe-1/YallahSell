"use client";

import * as React from "react";

/**
 * Row-dialog state, and the reason the 0ms guarantee is structural rather than
 * something each page has to remember.
 *
 * `open(row)` sets BOTH the row and the open flag in the same state update, so
 * the dialog paints on the very next frame — already populated from data the
 * table fetched. There is no `await` anywhere on this path, which is the point:
 * you cannot accidentally make it slow, because there is nothing to make slow.
 *
 * THE BUG THIS DESIGN RULES OUT
 * The natural-looking version is `onClick={async () => { const full = await
 * fetchOne(row.id); setRow(full); setOpen(true); }}`. That is the "click Edit,
 * stare at nothing for 200ms" behaviour — and it is worse than a slow dialog,
 * because the user gets no feedback that the click registered at all and clicks
 * again.
 *
 * `row` is deliberately KEPT after close so the dialog can animate out with its
 * content intact instead of flashing empty on the way.
 */
export interface RowDialog<Row> {
  open: boolean;
  row: Row | null;
  show: (row: Row) => void;
  close: () => void;
}

export function useRowDialog<Row>(): RowDialog<Row> {
  const [state, setState] = React.useState<{ open: boolean; row: Row | null }>({
    open: false,
    row: null,
  });

  const show = React.useCallback((row: Row) => {
    setState({ open: true, row });
  }, []);

  const close = React.useCallback(() => {
    setState((s) => ({ open: false, row: s.row }));
  }, []);

  return { open: state.open, row: state.row, show, close };
}

/**
 * A dialog with no row behind it (create forms). Same instant-open contract.
 */
export function useDialog(): { open: boolean; show: () => void; close: () => void } {
  const [open, setOpen] = React.useState(false);
  return {
    open,
    show: React.useCallback(() => setOpen(true), []),
    close: React.useCallback(() => setOpen(false), []),
  };
}
