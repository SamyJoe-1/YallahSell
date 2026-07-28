"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Modal, Spinner } from "@/components/ui/Modal";
import type { Translate } from "@/lib/i18n";

/**
 * Destructive confirmation.
 *
 * THERE IS NOTHING TO LOAD BEFORE THIS OPENS. Everything it shows — what is
 * being deleted, and the warning — comes from the row the table already has.
 * A delete button that spins before asking the question is spending a round
 * trip to render a sentence it already knew.
 *
 * The wait belongs AFTER confirm, and only then: `busy` disables both buttons
 * and puts a spinner in the destructive one, so the dialog stays up until the
 * server has actually answered. Closing optimistically on click would show
 * "deleted" for a row the API then refused.
 *
 * SYNCHRONOUS vs QUEUED
 * `onConfirm` returning a resolved promise means the delete is DONE. If the
 * work is handed to Kafka instead, resolve as soon as the event is accepted and
 * say so in `successNote` — "queued" and "deleted" are different promises to
 * the user, and a queued job that fails later must not have been reported as
 * finished. What must never happen is a fire-and-forget that resolves before
 * anything is durable.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel,
  tone = "danger",
  t,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  title: React.ReactNode;
  body: React.ReactNode;
  confirmLabel?: string;
  tone?: "danger" | "default";
  t: Translate;
}) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setBusy(false);
      setError(null);
    }
  }, [open]);

  const run = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      // The dialog STAYS OPEN on failure, holding the context the user needs
      // to decide what to do. Closing and firing a toast throws away the one
      // screen that explains what they were doing.
      setError(e instanceof Error ? e.message : t("common.error"));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="sm"
      tone={tone}
      title={title}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            variant={tone === "danger" ? "danger" : "primary"}
            onClick={() => void run()}
            disabled={busy}
            data-autofocus
          >
            {busy && <Spinner />}
            {confirmLabel ?? t("act.delete")}
          </Button>
        </>
      }
    >
      <p className="text-sm text-[var(--text-body)]">{body}</p>
      {error && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
