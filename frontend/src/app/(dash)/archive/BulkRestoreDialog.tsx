"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import type { ArchiveBatchRow } from "@/lib/api/admin";
import {
  restoreBatches,
  type BulkArchiveOpSummary,
} from "@/lib/api/admin-mutations";

/**
 * Restore many archive entries at once — the plural sibling of the single-row
 * RestoreDialog in page.tsx.
 *
 * The selected batches are UNRELATED (different sections, different owners), so
 * the server replays them one at a time and reports each outcome. This dialog
 * therefore does two things the single one does not:
 *
 *  • It drops rows that are already restored or purged BEFORE sending — a
 *    selection made in the "Everything" state view will contain them, and
 *    asking the server to restore a purged batch is just noise.
 *  • It shows a per-batch result. "7 restored, 1 skipped: <reason>" is the
 *    honest summary when the batches don't share a fate.
 */
export function BulkRestoreDialog({
  open,
  rows,
  onClose,
  onDone,
}: {
  open: boolean;
  rows: ArchiveBatchRow[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [summary, setSummary] = React.useState<BulkArchiveOpSummary | null>(null);

  // Reset when the dialog is re-opened with a fresh selection.
  React.useEffect(() => {
    if (open) {
      setBusy(false);
      setSummary(null);
    }
  }, [open]);

  // Only entries that can still be replayed. A restored batch is live again; a
  // purged one has nothing left.
  const actionable = rows.filter((r) => !r.restoredAt && !r.purgedAt);
  const skipped = rows.length - actionable.length;

  const run = async (): Promise<void> => {
    if (actionable.length === 0) return;
    setBusy(true);
    try {
      const res = await restoreBatches(actionable.map((r) => r.id));
      setSummary(res);
      if (res.failed === 0) {
        notify.success(`${res.totalRows} record(s) restored across ${res.ok} entr${res.ok === 1 ? "y" : "ies"}.`);
      } else {
        notify.error(`${res.ok} restored, ${res.failed} could not be — see the list.`);
      }
      onDone();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  const failedRows = summary?.results.filter((r) => !r.ok) ?? [];
  const labelFor = (batchId: string): string =>
    rows.find((r) => r.id === batchId)?.rootLabel ?? `#${batchId.slice(0, 8)}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={`Restore ${actionable.length} archive ${actionable.length === 1 ? "entry" : "entries"}`}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            {summary ? "Close" : "Cancel"}
          </Button>
          {!summary && (
            <Button
              size="sm"
              onClick={() => void run()}
              disabled={busy || actionable.length === 0}
            >
              {busy && <Spinner />}
              Restore {actionable.length} entr{actionable.length === 1 ? "y" : "ies"}
            </Button>
          )}
        </>
      }
    >
      {summary ? (
        <div className="flex flex-col gap-3">
          <p className="rounded-[var(--radius-md)] bg-success/10 px-3 py-2 text-sm text-success">
            {summary.ok} entr{summary.ok === 1 ? "y" : "ies"} restored
            {" "}({summary.totalRows} record{summary.totalRows === 1 ? "" : "s"}).
          </p>
          {failedRows.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                {failedRows.length} could not be restored
              </span>
              <ul className="flex flex-col gap-1 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs">
                {failedRows.map((r) => (
                  <li key={r.batchId}>
                    <span className="font-medium">{labelFor(r.batchId)}</span>
                    {" — "}
                    {r.error ?? "refused"}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-[var(--text-body)]">
            Each entry brings back exactly the records its delete removed —
            records archived by any other action are untouched. The entries are
            replayed independently; one that is refused (a still-archived parent)
            does not stop the rest.
          </p>
          {skipped > 0 && (
            <p className="rounded-[var(--radius-md)] bg-[var(--surface-muted,var(--surface-card))] px-3 py-2 text-xs text-[var(--text-muted)]">
              {skipped} selected entr{skipped === 1 ? "y is" : "ies are"} already
              restored or deleted for good and will be ignored.
            </p>
          )}
          <ul className="max-h-56 divide-y divide-[var(--border)] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)]">
            {actionable.map((r) => (
              <li
                key={r.id}
                className="flex items-center justify-between px-3 py-1.5 text-xs"
              >
                <span className="flex flex-col">
                  <span className="text-[var(--text-body)]">
                    {r.rootLabel ?? `#${r.rootId}`}
                  </span>
                  <span className="uppercase tracking-wide text-[10px] text-[var(--text-muted)]">
                    {r.rootType}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{r.totalRows}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}
