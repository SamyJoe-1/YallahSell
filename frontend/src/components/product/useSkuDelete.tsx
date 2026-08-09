"use client";

import * as React from "react";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useI18n } from "@/lib/i18n";

/**
 * One delete confirmation, shared by every "remove this market/merchant row"
 * button on the Markets & SKUs UI (create wizard and edit page alike).
 *
 * AN UNSAVED ROW DELETES INSTANTLY. Nothing under it has an id yet, so there
 * is nothing a database transaction would need to unwind — asking "are you
 * sure?" about a row that only exists in this browser tab is friction with no
 * safety behind it.
 *
 * A SAVED ROW ASKS FIRST. This is deliberately the generic-copy version, not
 * a real blast-radius preview like `ArchiveDialog` gets from
 * `archivePreview` — there is no equivalent preview endpoint for a SKU/market
 * removal yet. Shipping the honest "this might affect orders" copy now and
 * wiring a real count later (once a preview endpoint exists) beats blocking
 * this whole redesign on that endpoint.
 */
export function useSkuDelete() {
  const { t } = useI18n();
  const [pending, setPending] = React.useState<{
    title: React.ReactNode;
    body: React.ReactNode;
    onConfirm: () => void;
  } | null>(null);

  const requestDelete = (
    hasSavedRows: boolean,
    opts: { title: React.ReactNode; body: React.ReactNode; onConfirm: () => void },
  ): void => {
    if (!hasSavedRows) {
      opts.onConfirm();
      return;
    }
    setPending(opts);
  };

  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      onClose={() => setPending(null)}
      onConfirm={async () => pending?.onConfirm()}
      title={pending?.title ?? ""}
      body={pending?.body ?? ""}
      confirmLabel="Delete"
      t={t}
    />
  );

  return { requestDelete, dialog };
}
