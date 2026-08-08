"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { SelectField, SwitchField, TextField } from "@/components/form/Field";
import {
  email as emailRule,
  exactLength,
  maxLength,
  required,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { notify } from "@/lib/notify";
import { saveUser } from "@/lib/api/admin-mutations";
import { fetchRoleOptions, type AdminUserRow, type RoleChip } from "@/lib/api/admin";

/**
 * User create/edit — identity, status and role membership.
 *
 * THERE IS NO PASSWORD FIELD, and that is deliberate rather than unfinished.
 * An admin typing someone else's password means the credential is known to two
 * people, and from then on the audit trail cannot tell their actions apart. A
 * created user lands in `draft` and completes their own credentials through the
 * existing verification flow. The server rejects a password here too.
 *
 * PRIMARY ROLE vs ROLES is the subtle part of this form. `roles` is the
 * membership set that permissions actually resolve from; `primaryRole` is the
 * single role the JWT carries and the UI labels them with. The primary is
 * always ALSO a member — the server enforces that invariant, and this form
 * mirrors it by auto-ticking the primary in the list.
 */

interface UserValues extends Record<string, unknown> {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  countryCode: string;
  status: string;
  twoFactorEmail: boolean;
  primaryRoleId: string;
  roleIds: Set<string>;
}

const SCHEMA: FormSchema<UserValues> = {
  firstName: { label: "First name", rules: [required(), maxLength(120)] },
  lastName: { label: "Last name", rules: [required(), maxLength(120)] },
  // Mirrors the server's column: VARCHAR(191) UNIQUE. The shape check is
  // deliberately loose — the authority on "is this deliverable" is the
  // verification email, not a regex.
  email: { label: "Email", rules: [required(), emailRule(), maxLength(191)] },
  phone: { label: "Phone", rules: [maxLength(32)] },
  countryCode: { label: "Country", rules: [exactLength(2)] },
  status: { label: "Status", rules: [] },
  twoFactorEmail: { label: "Email two-factor", rules: [] },
  primaryRoleId: { label: "Primary role", rules: [] },
  roleIds: { label: "Roles", rules: [] },
};

const EMPTY: UserValues = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  countryCode: "",
  status: "draft",
  twoFactorEmail: true,
  primaryRoleId: "",
  roleIds: new Set(),
};

function seed(row: AdminUserRow | null): UserValues {
  if (!row) return { ...EMPTY, roleIds: new Set() };
  return {
    firstName: row.firstName ?? "",
    lastName: row.lastName ?? "",
    email: row.email ?? "",
    phone: row.phone ?? "",
    countryCode: row.countryCode ?? "",
    status: row.status ?? "draft",
    twoFactorEmail: row.twoFactorEmail ?? true,
    primaryRoleId: row.roles?.[0]?.id ?? "",
    // The row carries the membership set, so the checkboxes populate from
    // memory — no fetch, no empty first frame.
    roleIds: new Set((row.roles ?? []).map((r) => r.id)),
  };
}

export function UserFormDialog({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: AdminUserRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = row !== null;
  const [roles, setRoles] = React.useState<RoleChip[]>([]);

  const form = useEntityForm<UserValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "users",
    successMessage: isEdit ? "User updated" : "User created",
    serverFields: [{ match: /is already registered/i, field: "email" }],
    onSubmit: async (v) => {
      // The primary is always a member — sent explicitly so the client and the
      // server agree rather than relying on the server to repair it.
      const ids = new Set(v.roleIds);
      if (v.primaryRoleId) ids.add(v.primaryRoleId);

      await saveUser({
        ...(row ? { id: row.id } : {}),
        firstName: v.firstName.trim(),
        lastName: v.lastName.trim(),
        email: v.email.trim().toLowerCase(),
        phone: v.phone.trim() || undefined,
        countryCode: v.countryCode.trim().toUpperCase() || undefined,
        status: v.status,
        twoFactorEmail: v.twoFactorEmail,
        primaryRoleId: v.primaryRoleId || undefined,
        roleIds: [...ids],
      });
    },
  });

  const { reset } = form;
  React.useEffect(() => {
    if (open) reset(seed(row));
  }, [open, row, reset]);

  // Role options are identical for every user, so they are fetched once when
  // the dialog first opens rather than shipped on every row of the table.
  React.useEffect(() => {
    if (!open || roles.length > 0) return;
    fetchRoleOptions()
      .then(setRoles)
      .catch(() => notify.warning("Could not load the role list."));
  }, [open, roles.length]);

  const toggleRole = (id: string): void => {
    const next = new Set(form.values.roleIds);
    if (next.has(id)) {
      // Removing the primary would break the invariant the server enforces,
      // so the primary pointer clears with it rather than dangling.
      next.delete(id);
      form.patch({
        roleIds: next,
        ...(form.values.primaryRoleId === id ? { primaryRoleId: "" } : {}),
      });
      return;
    }
    next.add(id);
    form.setValue("roleIds", next);
  };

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
      size="lg"
      title={isEdit ? `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || row.email || "User" : "New user"}
      description={t("page.users")}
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
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          {...form.field("firstName")}
          autoFocus
          value={form.values.firstName}
          onChange={(v) => form.setValue("firstName", v)}
          maxLength={120}
        />
        <TextField
          {...form.field("lastName")}
          value={form.values.lastName}
          onChange={(v) => form.setValue("lastName", v)}
          maxLength={120}
        />
        <TextField
          {...form.field("email")}
          wide
          mode="email"
          value={form.values.email}
          onChange={(v) => form.setValue("email", v)}
          maxLength={191}
        />
        <TextField
          {...form.field("phone")}
          mode="tel"
          value={form.values.phone}
          onChange={(v) => form.setValue("phone", v)}
          maxLength={32}
        />
        <TextField
          {...form.field("countryCode")}
          value={form.values.countryCode}
          onChange={(v) =>
            form.setValue("countryCode", v.toUpperCase().slice(0, 2))
          }
          hint="ISO code, e.g. MA"
          maxLength={2}
        />

        <SelectField
          {...form.field("status")}
          value={form.values.status}
          onChange={(v) => form.setValue("status", v)}
          options={[
            { value: "draft", label: "Draft — has not verified yet" },
            { value: "active", label: "Active" },
            { value: "suspended", label: "Suspended" },
            { value: "banned", label: "Banned" },
          ]}
        />
        <SelectField
          {...form.field("primaryRoleId")}
          value={form.values.primaryRoleId}
          onChange={(v) => {
            // Selecting a primary implies membership; ticking it here keeps the
            // checkbox list honest instead of silently disagreeing with it.
            const next = new Set(form.values.roleIds);
            if (v) next.add(v);
            form.patch({ primaryRoleId: v, roleIds: next });
          }}
          placeholder="None"
          options={roles.map((r) => ({ value: r.id, label: `${r.name} (${r.scope})` }))}
          hint="Carried in the token and shown as “signed in as”"
        />

        <div className="flex flex-col gap-2 sm:col-span-2" data-field="roleIds">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
            Roles
            <span className="ml-1 font-normal normal-case text-[var(--text-muted)]">
              — permissions are the UNION of every role held
            </span>
          </span>
          <div className="grid gap-1 rounded-[var(--radius-md)] border border-[var(--border)] p-3 sm:grid-cols-2">
            {roles.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={form.values.roleIds.has(r.id)}
                  onChange={() => toggleRole(r.id)}
                  className="h-3.5 w-3.5 accent-[var(--color-primary)]"
                />
                <span>{r.name}</span>
                {r.id === form.values.primaryRoleId && (
                  <span className="rounded bg-[var(--color-primary)] px-1 text-[9px] font-bold text-white">
                    PRIMARY
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>

        <SwitchField
          label="Email two-factor"
          wide
          value={form.values.twoFactorEmail}
          onChange={(v) => form.setValue("twoFactorEmail", v)}
          hint="Sends a one-time code on every sign-in"
        />
      </div>

      {!isEdit && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--text-body)]">
          No password is set here. The account is created and the person sets
          their own credentials through the normal verification flow.
        </p>
      )}
    </Modal>
  );
}
