"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { SelectField, TextField } from "@/components/form/Field";
import { DraftNotice } from "@/components/form/DraftNotice";
import {
  maxLength,
  required,
  slug,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { saveRole } from "@/lib/api/admin-mutations";
import { type AdminRoleRow } from "@/lib/api/admin";

interface RoleValues extends Record<string, unknown> {
  name: string;
  key: string;
  scope: string;
  description: string;
}

const SCHEMA: FormSchema<RoleValues> = {
  name: { label: "Name", rules: [required(), maxLength(120)] },
  key: { label: "Key", rules: [required(), slug(), maxLength(120)] },
  scope: { label: "Scope", rules: [required()] },
  description: { label: "Description", rules: [maxLength(255)] },
};

/**
 * Role create/edit — IDENTITY ONLY. Name, key, scope, description.
 *
 * The permission matrix used to live in here too, and moved to its own route
 * (`/roles/[id]/permissions`, warning-toned action on the list) for the same
 * reason the Users edit page split off its Access tab: granting or revoking
 * every permission a role carries is a different kind of action — and a
 * different blast radius — than fixing a typo in its description, and the two
 * belong behind separate clicks rather than one save button that does both.
 *
 * `permissionIds` is never sent from here (not even `[]`) — `saveRole` treats
 * an ABSENT `permissionIds` as "leave the grants alone"; an empty array would
 * be read as "revoke everything", which this dialog must never do.
 *
 * `key` is DISABLED on edit. Code and seeds reference roles by key, so renaming
 * one silently detaches every reference — the server refuses it too; this makes
 * the refusal visible before the click.
 */
export function RoleFormDialog({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: AdminRoleRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = row !== null;

  const form = useEntityForm<RoleValues>({
    initial: { name: "", key: "", scope: "admin", description: "" },
    schema: SCHEMA,
    source: "roles",
    successMessage: isEdit ? "Role updated" : "Role created",
    draft: { key: row ? `role:${row.id}` : "role:new" },
    serverFields: [{ match: /role key .* is taken/i, field: "key" }],
    onSubmit: async (v) => {
      await saveRole({
        ...(row ? { id: row.id } : {}),
        name: v.name.trim(),
        key: v.key.trim(),
        scope: v.scope,
        description: v.description.trim() || undefined,
      });
    },
  });

  const { reset } = form;
  React.useEffect(() => {
    if (!open) return;
    reset({
      name: row?.name ?? "",
      key: row?.key ?? "",
      scope: row?.scope ?? "admin",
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
      title={isEdit ? row.name : "New role"}
      description={t("page.roles")}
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
          {...form.field("name")}
          autoFocus
          value={form.values.name}
          onChange={(v) => form.setValue("name", v)}
          maxLength={120}
        />
        <TextField
          {...form.field("key")}
          value={form.values.key}
          onChange={(v) =>
            form.setValue("key", v.toLowerCase().replace(/[^a-z0-9-]/g, "-"))
          }
          disabled={isEdit}
          hint={isEdit ? "Permanent — code references it" : "lowercase-with-dashes"}
          maxLength={120}
        />
        <SelectField
          {...form.field("scope")}
          value={form.values.scope}
          onChange={(v) => form.setValue("scope", v)}
          options={[
            { value: "admin", label: "Admin dashboard" },
            { value: "user", label: "Seller dashboard" },
          ]}
        />
        <TextField
          {...form.field("description")}
          value={form.values.description}
          onChange={(v) => form.setValue("description", v)}
          maxLength={255}
        />
      </div>

      {!isEdit && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-body)]">
          Starts with no permissions. Grant them from the role's Permissions page after
          it&apos;s created.
        </p>
      )}
    </Modal>
  );
}
