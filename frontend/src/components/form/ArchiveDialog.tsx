"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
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
  /**
   * The PREVIEW's failure, and only that.
   *
   * It stays inline because it replaces content that should have been on this
   * screen — without the blast radius there is nothing here to read, and the
   * Archive button is disabled anyway. The confirm's failure toasts instead:
   * the dialog is still up and still explains itself, so the reason belongs
   * where every other failed mutation puts it.
   */
  const [previewError, setPreviewError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open || !id) return;
    let cancelled = false;
    setPreview(null);
    setPreviewError(null);
    setBusy(false);
    setLoading(true);
    archivePreview(entity, id)
      .then((p) => {
        if (!cancelled) setPreview(p);
      })
      .catch((e: unknown) => {
        if (!cancelled) setPreviewError(friendlyMessage(e).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, id, entity]);

  const confirm = async (): Promise<void> => {
    if (!id) return;
    setBusy(true);
    try {
      await archiveEntity(entity, id);
      notify.success(
        `${preview?.label ?? name ?? "Record"} archived — restore it from the Archive section.`,
      );
      onDone();
      onClose();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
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

      {previewError && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {previewError}
        </p>
      )}
    </Modal>
  );
}
