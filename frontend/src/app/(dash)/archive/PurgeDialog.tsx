"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { controlClass } from "@/components/form/Field";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import type { useRowDialog } from "@/components/table/useRowDialog";
import type { ArchiveBatchRow } from "@/lib/api/admin";
import {
  purgeBatch,
  purgePreview,
  type PurgePreview,
} from "@/lib/api/admin-mutations";

/**
 * Force delete — the only irreversible action in this dashboard.
 *
 * It is deliberately the most obstructive dialog in the product, and each
 * obstruction answers a specific way this goes wrong:
 *
 *  • It COUNTS AGAIN before asking. The archive's receipt was written when the
 *    delete ran; rows may have been restored or re-archived since. Showing a
 *    stale number and then destroying a different set is the worst possible
 *    version of a confirmation.
 *
 *  • It shows COLLATERAL separately. A purge also takes whatever the database's
 *    own ON DELETE CASCADE reaches — a product's collection memberships, a
 *    user's sessions. Nothing stamped those rows, so no other screen in the app
 *    knows they are about to vanish. "Delete 8 rows" that deletes 40 is not
 *    informed consent.
 *
 *  • It reports BLOCKERS as sentences, before anything runs. A RESTRICT
 *    constraint discovered mid-transaction is a rolled-back purge and a driver
 *    error; discovered here it is "3 rows in product_skus still reference this".
 *
 *  • It requires the word DELETE typed out. Everything above can be skimmed;
 *    this cannot be clicked through by muscle memory.
 */
export function PurgeDialog({
  dialog,
  onDone,
}: {
  dialog: ReturnType<typeof useRowDialog<ArchiveBatchRow>>;
  onDone: () => void;
}) {
  const row = dialog.row;
  // Every piece of dialog state carries the batch it belongs to, and anything
  // whose id does not match the open row is ignored. That is what replaces the
  // usual "reset five useStates when the dialog opens" effect — which fires a
  // second render before the first has painted, and, worse, leaves a window in
  // which the PREVIOUS row's confirmation text is still typed in. On this
  // dialog that window is a purge of the wrong batch.
  const [state, setState] = React.useState<{
    id: string;
    preview?: PurgePreview;
    /**
     * The PREVIEW's failure only. Without a count there is nothing on this
     * screen to read and the delete button is disabled, so the reason replaces
     * the missing content. A refused DELETE toasts instead — the dialog is
     * still up, still showing what was about to happen.
     */
    previewError?: string;
    done?: number;
  } | null>(null);
  const [typed, setTyped] = React.useState<{ id: string; text: string }>({
    id: "",
    text: "",
  });
  const [busy, setBusy] = React.useState(false);

  const current = row && state?.id === row.id ? state : null;
  const preview = current?.preview ?? null;
  const previewError = current?.previewError ?? null;
  const done = current?.done ?? null;
  const confirmed = row !== null && typed.id === row.id && typed.text === "DELETE";

  React.useEffect(() => {
    if (!dialog.open || !row) return;
    const id = row.id;
    let alive = true;
    purgePreview(id)
      .then((p) => {
        if (alive) setState({ id, preview: p });
      })
      .catch((e: unknown) => {
        if (alive) {
          setState({ id, previewError: friendlyMessage(e).message });
        }
      });
    return () => {
      alive = false;
    };
  }, [dialog.open, row]);

  const blocked = (preview?.blockers.length ?? 0) > 0;
  const collateral = preview?.collateral ?? [];
  const collateralRows = collateral.reduce((n, c) => n + c.count, 0);

  const run = async (): Promise<void> => {
    if (!row) return;
    const id = row.id;
    setBusy(true);
    try {
      const res = await purgeBatch(id);
      setState({ id, done: res.total });
      notify.success(`${res.total} record(s) permanently deleted.`);
      onDone();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, {
        title: "The delete was refused",
        reference: reference ?? undefined,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={dialog.open}
      onClose={dialog.close}
      busy={busy}
      size="lg"
      title={`Delete ${row?.rootLabel ?? ""} forever`.trim()}
      description={row?.rootType}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={dialog.close} disabled={busy}>
            {done === null ? "Cancel" : "Close"}
          </Button>
          {done === null && (
            <button
              type="button"
              disabled={busy || blocked || !preview || !confirmed}
              onClick={() => void run()}
              className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] bg-danger px-3 text-xs font-semibold text-white transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy && <Spinner />}
              Delete {preview ? preview.total + collateralRows : ""} record(s) forever
            </button>
          )}
        </>
      }
    >
      {done !== null ? (
        <p className="rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-sm text-danger">
          {done} record(s) destroyed. The archive entry stays as the audit record
          of what was deleted, by whom, and when.
        </p>
      ) : !preview ? (
        <p className="text-sm text-[var(--text-body)]">Counting what is left…</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-sm text-danger">
            This cannot be undone. These rows are removed from the database
            permanently — Restore will no longer be possible for this entry.
          </p>

          {blocked && (
            <ul className="flex flex-col gap-1 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs">
              {preview.blockers.map((b) => (
                <li key={`${b.table}.${b.column}`}>{b.message}</li>
              ))}
            </ul>
          )}

          <Section title="Rows in this archive entry" rows={preview.steps} />

          {collateral.length > 0 && (
            <Section
              title="Also destroyed by database cascades"
              hint="These were never archived — the database removes them with their parent."
              rows={collateral}
            />
          )}

          {!blocked && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                Type DELETE to confirm
              </span>
              <input
                // Outlined red once they have typed something that is not the
                // word — an empty box is not a mistake, a wrong one is.
                className={controlClass(
                  typed.id === row?.id && typed.text.length > 0 && !confirmed,
                )}
                value={typed.id === row?.id ? typed.text : ""}
                onChange={(e) => setTyped({ id: row?.id ?? "", text: e.target.value })}
                placeholder="DELETE"
                autoComplete="off"
                data-autofocus
              />
            </label>
          )}
        </div>
      )}

      {previewError && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {previewError}
        </p>
      )}
    </Modal>
  );
}

function Section({
  title,
  hint,
  rows,
}: {
  title: string;
  hint?: string;
  rows: Array<{ table: string; label: string; count: number }>;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {title}
      </span>
      {hint && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}
      <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
        {rows.map((r) => (
          <li
            key={r.table}
            className="flex items-center justify-between px-3 py-1.5 text-xs"
          >
            <span className="text-[var(--text-body)]" title={r.table}>
              {r.label}
            </span>
            <span className="font-semibold tabular-nums">{r.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
