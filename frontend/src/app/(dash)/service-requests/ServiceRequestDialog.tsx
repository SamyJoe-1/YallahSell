"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/form/Field";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { updateServiceRequest } from "@/lib/api/admin-mutations";
import type { AdminServiceRequestRow } from "@/lib/api/admin";

/**
 * The one write the Services Requests screen makes: a status transition and/or
 * an internal follow-up note. Opens instantly, pre-filled from the row the
 * table already fetched (see `useRowDialog`) — no read on this path.
 *
 * The form body is its own component, remounted per row via `key`, so its
 * initial state comes straight from `useState(() => …)` — no prop→state sync in
 * an effect. `note` is sent only when it actually changed, so saving a status
 * move alone never rewrites an existing note.
 */
export function ServiceRequestDialog({
  open,
  onClose,
  row,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  row: AdminServiceRequestRow | null;
  onDone: () => void;
}) {
  const { t } = useI18n();

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={t("sr.dialog.title")}
      description={row ? `${row.name} · ${row.phone}` : undefined}
    >
      {row && (
        <Form key={row.id} row={row} onClose={onClose} onDone={onDone} />
      )}
    </Modal>
  );
}

function Form({
  row,
  onClose,
  onDone,
}: {
  row: AdminServiceRequestRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [status, setStatus] = React.useState(row.status);
  const [note, setNote] = React.useState(row.note ?? "");
  const [busy, setBusy] = React.useState(false);

  const dirty = status !== row.status || note !== (row.note ?? "");

  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await updateServiceRequest({
        id: row.id,
        status: status !== row.status ? status : undefined,
        note: note !== (row.note ?? "") ? note : undefined,
      });
      notify.success(t("sr.dialog.saved"));
      onDone();
      onClose();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <SelectField
        label={t("sr.dialog.status")}
        value={status}
        onChange={setStatus}
        options={[
          { value: "new", label: t("sr.status.new") },
          { value: "contacted", label: t("sr.status.contacted") },
          { value: "closed", label: t("sr.status.closed") },
        ]}
      />
      <TextField
        label={t("sr.dialog.note")}
        value={note}
        onChange={setNote}
        multiline
        rows={4}
        maxLength={1000}
        placeholder={t("sr.dialog.notePlaceholder")}
      />
      <div className="mt-1 flex justify-end gap-2">
        <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button
          size="sm"
          variant="primary"
          onClick={() => void save()}
          disabled={busy || !dirty}
        >
          {busy && <Spinner />}
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}
