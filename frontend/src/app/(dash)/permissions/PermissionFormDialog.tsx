"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { TextField } from "@/components/form/Field";
import { DraftNotice } from "@/components/form/DraftNotice";
import {
  maxLength,
  pattern,
  required,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { savePermission } from "@/lib/api/admin-mutations";
import type { AdminPermissionRow } from "@/lib/api/admin";

interface PermissionValues extends Record<string, unknown> {
  key: string;
  group: string;
  description: string;
}

const SCHEMA: FormSchema<PermissionValues> = {
  key: {
    label: "Key",
    rules: [
      required(),
      pattern(
        /^[a-z0-9-]+\.[a-z0-9-]+$/,
        'in the form "section.action" — e.g. orders.manage',
      ),
      maxLength(120),
    ],
  },
  group: { label: "Group", rules: [required(), maxLength(60)] },
  description: { label: "Description", rules: [maxLength(255)] },
};

const EMPTY: PermissionValues = { key: "", group: "", description: "" };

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

  const form = useEntityForm<PermissionValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "permissions",
    successMessage: row ? "Permission updated" : "Permission created",
    draft: { key: row ? `permission:${row.id}` : "permission:new" },
    serverFields: [{ match: /already exists/i, field: "key" }],
    onSubmit: async (v) => {
      await savePermission({
        ...(row ? { id: row.id } : {}),
        key: v.key.trim(),
        group: v.group.trim(),
        description: v.description.trim() || undefined,
      });
    },
  });

  const { reset } = form;
  React.useEffect(() => {
    if (!open) return;
    reset({
      key: row?.key ?? "",
      group: row?.group ?? "",
      description: row?.description ?? "",
    });
  }, [open, row, reset]);

  const save = async (): Promise<void> => {
    if (await form.submit()) {
      onSaved();
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={form.busy}
      title={row ? row.key : "New permission"}
      description={t("page.permissions")}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={form.busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={form.busy}>
            {form.busy && <Spinner />}
            {t("common.save")}
          </Button>
        </>
      }
    >
      <DraftNotice show={form.draftRestored} onDiscard={form.discardDraft} />

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          {...form.field("key")}
          autoFocus
          wide
          value={form.values.key}
          onChange={(v) =>
            form.setValue("key", v.toLowerCase().replace(/[^a-z0-9.-]/g, ""))
          }
          hint="section.action — the exact string the API guards with"
          maxLength={120}
        />
        <TextField
          {...form.field("group")}
          value={form.values.group}
          onChange={(v) => form.setValue("group", v)}
          hint="Groups the permission matrix by section"
          maxLength={60}
        />
        <TextField
          {...form.field("description")}
          value={form.values.description}
          onChange={(v) => form.setValue("description", v)}
          maxLength={255}
        />
      </div>
    </Modal>
  );
}
