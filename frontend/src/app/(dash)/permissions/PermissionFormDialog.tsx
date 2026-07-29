"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { TextField } from "@/components/form/Field";
import { savePermission } from "@/lib/api/admin-mutations";
import type { AdminPermissionRow } from "@/lib/api/admin";

/**
 * Permission create/edit.
 *
 * `key` stays editable here, unlike a role key — a permission is referenced by
 * its string in `@Permissions('x.y')` decorators, so renaming one is a real
 * (and occasionally correct) migration rather than something to forbid. The
 * hint says what it costs.
 */
export function PermissionFormDialog({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: AdminPermissionRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [key, setKey] = React.useState("");
  const [group, setGroup] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    setKey(row?.key ?? "");
    setGroup(row?.group ?? "");
    setDescription(row?.description ?? "");
  }, [open, row]);

  const save = async (): Promise<void> => {
    if (!/^[a-z0-9-]+\.[a-z0-9-]+$/.test(key.trim())) {
      setError('Key must look like "section.action" — e.g. orders.manage');
      return;
    }
    if (!group.trim()) {
      setError("Group is required.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await savePermission({
        ...(row ? { id: row.id } : {}),
        key: key.trim(),
        group: group.trim(),
        description: description.trim() || undefined,
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.error"));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      title={row ? row.key : "New permission"}
      description={t("page.permissions")}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={busy}>
            {busy && <Spinner />}
            {t("common.save")}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Key"
          required
          autoFocus
          wide
          value={key}
          onChange={(v) => setKey(v.toLowerCase().replace(/[^a-z0-9.-]/g, ""))}
          hint="section.action — the exact string the API guards with"
          maxLength={120}
        />
        <TextField
          label="Group"
          required
          value={group}
          onChange={setGroup}
          hint="Groups the permission matrix by section"
          maxLength={60}
        />
        <TextField
          label="Description"
          value={description}
          onChange={setDescription}
          maxLength={255}
        />
      </div>
      {error && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
