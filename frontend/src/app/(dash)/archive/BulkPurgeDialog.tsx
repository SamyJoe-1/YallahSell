"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { controlClass } from "@/components/form/Field";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import type { ArchiveBatchRow } from "@/lib/api/admin";
import {
  purgeBatches,
  purgePreview,
  type BulkArchiveOpSummary,
  type PurgePreview,
} from "@/lib/api/admin-mutations";

/**
 * Delete many archive entries forever — the plural sibling of PurgeDialog.
 *
 * Same obstructions as the single one, adapted to a set:
 *
 *  • It PREVIEWS every selected entry (counts again, per batch) and separates
 *    the ones the database will refuse — a RESTRICT edge, e.g. an order line
 *    still pointing at a SKU. Blocked entries are listed and excluded from the
 *    delete; the rest still go.
 *  • It sums COLLATERAL across the selection so "delete N" that cascades into
 *    far more is visible before the word is typed.
 *  • It still requires DELETE typed out — a multi-select makes this more
 *    dangerous, not less.
 */
type PreviewState =
  | { phase: "loading" }
  | { phase: "ready"; previews: Map<string, PurgePreview>; errors: Map<string, string> };

export function BulkPurgeDialog({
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
  const [typed, setTyped] = React.useState("");
  const [summary, setSummary] = React.useState<BulkArchiveOpSummary | null>(null);
  const [pv, setPv] = React.useState<PreviewState>({ phase: "loading" });

  // Entries that can still be destroyed: not restored (live again, no batch),
  // not already purged.
  const actionable = React.useMemo(
    () => rows.filter((r) => !r.restoredAt && !r.purgedAt),
    [rows],
  );

  React.useEffect(() => {
    if (!open) return;
    setBusy(false);
    setTyped("");
    setSummary(null);
    setPv({ phase: "loading" });

    let alive = true;
    const ids = actionable.map((r) => r.id);
    void Promise.all(
      ids.map((id) =>
        purgePreview(id).then(
          (p) => ({ id, p }),
          (e: unknown) => ({ id, err: friendlyMessage(e).message }),
        ),
      ),
    ).then((results) => {
      if (!alive) return;
      const previews = new Map<string, PurgePreview>();
      const errors = new Map<string, string>();
      for (const r of results) {
        if ("p" in r) previews.set(r.id, r.p);
        else errors.set(r.id, r.err);
      }
      setPv({ phase: "ready", previews, errors });
    });
    return () => {
      alive = false;
    };
  }, [open, actionable]);

  const labelFor = (batchId: string): string =>
    rows.find((r) => r.id === batchId)?.rootLabel ?? `#${batchId.slice(0, 8)}`;

  const ready = pv.phase === "ready" ? pv : null;
  const blockedIds = new Set(
    ready
      ? [...ready.previews.entries()]
          .filter(([, p]) => p.blockers.length > 0)
          .map(([id]) => id)
      : [],
  );
  const deletableIds = actionable
    .map((r) => r.id)
    .filter((id) => !blockedIds.has(id) && !(ready?.errors.has(id) ?? false));

  const totalRows = ready
    ? deletableIds.reduce((n, id) => n + (ready.previews.get(id)?.total ?? 0), 0)
    : 0;
  const collateralRows = ready
    ? deletableIds.reduce(
        (n, id) =>
          n + (ready.previews.get(id)?.collateral.reduce((a, c) => a + c.count, 0) ?? 0),
        0,
      )
    : 0;

  const confirmed = typed === "DELETE";

  const run = async (): Promise<void> => {
    if (deletableIds.length === 0) return;
    setBusy(true);
    try {
      const res = await purgeBatches(deletableIds);
      setSummary(res);
      if (res.failed === 0) {
        notify.success(`${res.totalRows} record(s) permanently deleted.`);
      } else {
        notify.error(`${res.ok} deleted, ${res.failed} refused — see the list.`);
      }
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

  const failedRows = summary?.results.filter((r) => !r.ok) ?? [];
  const blockedList = ready
    ? actionable.filter((r) => blockedIds.has(r.id) || ready.errors.has(r.id))
    : [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      tone="danger"
      title={`Delete ${actionable.length} archive ${actionable.length === 1 ? "entry" : "entries"} forever`}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            {summary ? "Close" : "Cancel"}
          </Button>
          {!summary && (
            <button
              type="button"
              disabled={busy || !ready || deletableIds.length === 0 || !confirmed}
              onClick={() => void run()}
              className="inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] bg-danger px-3 text-xs font-semibold text-white transition-[filter] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {busy && <Spinner />}
              Delete {ready ? totalRows + collateralRows : ""} record(s) forever
            </button>
          )}
        </>
      }
    >
      {summary ? (
        <div className="flex flex-col gap-3">
          <p className="rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-sm text-danger">
            {summary.ok} entr{summary.ok === 1 ? "y" : "ies"} destroyed
            {" "}({summary.totalRows} record{summary.totalRows === 1 ? "" : "s"}).
            The archive rows stay as the audit record of what was deleted.
          </p>
          {failedRows.length > 0 && (
            <ul className="flex flex-col gap-1 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs">
              {failedRows.map((r) => (
                <li key={r.batchId}>
                  <span className="font-medium">{labelFor(r.batchId)}</span>
                  {" — "}
                  {r.error ?? "refused"}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : !ready ? (
        <p className="text-sm text-[var(--text-body)]">Counting what is left…</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-sm text-danger">
            This cannot be undone. {deletableIds.length} entr
            {deletableIds.length === 1 ? "y" : "ies"} will be removed from the
            database permanently — Restore will no longer be possible for them.
          </p>

          {blockedList.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                {blockedList.length} cannot be deleted and will be skipped
              </span>
              <ul className="flex flex-col gap-1 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs">
                {blockedList.map((r) => (
                  <li key={r.id}>
                    <span className="font-medium">{r.rootLabel ?? `#${r.rootId}`}</span>
                    {" — "}
                    {ready.errors.get(r.id) ??
                      ready.previews.get(r.id)?.blockers[0]?.message ??
                      "still referenced"}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {collateralRows > 0 && (
            <p className="rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs text-[var(--text-body)]">
              {collateralRows} extra record(s) will also be destroyed by database
              cascades — these were never archived.
            </p>
          )}

          {deletableIds.length > 0 && (
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                Type DELETE to confirm
              </span>
              <input
                className={controlClass(typed.length > 0 && !confirmed)}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                placeholder="DELETE"
                autoComplete="off"
                data-autofocus
              />
            </label>
          )}
        </div>
      )}
    </Modal>
  );
}
