"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { archiveEntity, archivePreview, type DeletePreview } from "@/lib/api/admin-mutations";

/**
 * The one delete confirmation, for every section.
 *
 * WHY IT ASKS THE SERVER BEFORE ASKING THE USER
 * Deleting a country is not deleting a row — it takes down that country's
 * offers, SKUs, lanes, fees, and any product left with no market. A dialog
 * saying "Are you sure?" is a lie by omission when the real answer is "this
 * archives 341 records". So the dialog opens, fetches the preview, and shows
 * the actual blast radius before the button becomes usable.
 *
 * This is also the ONLY place the word "delete" appears next to an irreversible
 * tone — because it is not irreversible. Nothing is hard-deleted; the record
 * moves to Archive and can be restored as the exact batch this action creates.
 * The copy says "Archive" for that reason, and says where it went.
 */
export interface ArchiveDialogProps {
  open: boolean;
  onClose: () => void;
  /** EntityKey — "country", "product", "role", … */
  entity: string;
  id: string | null;
  /** Fallback label while the preview loads. */
  name?: string | null;
  onDone: () => void;
}

export function ArchiveDialog({
  open,
  onClose,
  entity,
  id,
  name,
  onDone,
}: ArchiveDialogProps) {
  const { t } = useI18n();
  const [preview, setPreview] = React.useState<DeletePreview | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open || !id) return;
    let cancelled = false;
    setPreview(null);
    setError(null);
    setBusy(false);
    setLoading(true);
    archivePreview(entity, id)
      .then((p) => {
        if (!cancelled) setPreview(p);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : t("common.error"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, id, entity, t]);

  const confirm = async (): Promise<void> => {
    if (!id) return;
    setBusy(true);
    setError(null);
    try {
      await archiveEntity(entity, id);
      onDone();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.error"));
      setBusy(false);
    }
  };

  // Rows the cascade will touch, biggest first — the number that matters is the
  // one most likely to surprise, so it should not be at the bottom of a list.
  const steps = (preview?.steps ?? [])
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count);

  const blocked = Boolean(preview?.blocked);

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      tone="danger"
      title={`Archive ${preview?.label ?? name ?? ""}`.trim()}
      description="This can be undone from the Archive section."
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => void confirm()}
            // Disabled until the preview says what will happen. Letting someone
            // confirm before the blast radius has loaded defeats the dialog.
            disabled={busy || loading || blocked || !preview}
          >
            {busy && <Spinner />}
            {preview ? `Archive ${preview.total} record(s)` : "Archive"}
          </Button>
        </>
      }
    >
      {loading && (
        <p className="text-sm text-[var(--text-body)]">Checking what this affects…</p>
      )}

      {blocked && (
        <p className="rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs text-warning">
          {preview?.blocked}
        </p>
      )}

      {preview && !blocked && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-[var(--text-body)]">
            This archives <strong>{preview.total}</strong> record
            {preview.total === 1 ? "" : "s"}. Nothing is permanently deleted —
            restoring the entry in Archive brings back exactly these records.
          </p>
          {steps.length > 0 && (
            <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
              {steps.map((s) => (
                <li
                  key={s.table}
                  className="flex items-center justify-between px-3 py-1.5 text-xs"
                >
                  <span className="text-[var(--text-body)]">{s.label}</span>
                  <span className="font-semibold tabular-nums">{s.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
