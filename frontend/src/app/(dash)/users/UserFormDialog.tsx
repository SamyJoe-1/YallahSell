"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { SelectField, SwitchField, TextField } from "@/components/form/Field";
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

  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [countryCode, setCountryCode] = React.useState("");
  const [status, setStatus] = React.useState("draft");
  const [twoFactorEmail, setTwoFactorEmail] = React.useState(true);
  const [primaryRoleId, setPrimaryRoleId] = React.useState("");
  const [roleIds, setRoleIds] = React.useState<Set<string>>(new Set());

  const [roles, setRoles] = React.useState<RoleChip[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    setFieldErrors({});
    setFirstName(row?.firstName ?? "");
    setLastName(row?.lastName ?? "");
    setEmail(row?.email ?? "");
    setPhone(row?.phone ?? "");
    setCountryCode(row?.countryCode ?? "");
    setStatus(row?.status ?? "draft");
    setTwoFactorEmail(row?.twoFactorEmail ?? true);
    // The row carries the membership set, so the checkboxes populate from
    // memory — no fetch, no empty first frame.
    const held = new Set((row?.roles ?? []).map((r) => r.id));
    setRoleIds(held);
    setPrimaryRoleId(row?.roles?.[0]?.id ?? "");
  }, [open, row]);

  // Role options are identical for every user, so they are fetched once when
  // the dialog first opens rather than shipped on every row of the table.
  React.useEffect(() => {
    if (!open || roles.length > 0) return;
    fetchRoleOptions()
      .then(setRoles)
      .catch(() => setError("Could not load the role list."));
  }, [open, roles.length]);

  const toggleRole = (id: string): void =>
    setRoleIds((s) => {
      const n = new Set(s);
      if (n.has(id)) {
        // Removing the primary would break the invariant the server enforces,
        // so the primary pointer clears with it rather than dangling.
        n.delete(id);
        if (primaryRoleId === id) setPrimaryRoleId("");
      } else {
        n.add(id);
      }
      return n;
    });

  const save = async (): Promise<void> => {
    const e: Record<string, string> = {};
    if (!firstName.trim()) e.firstName = "Required";
    if (!lastName.trim()) e.lastName = "Required";
    // Mirrors the server's column: VARCHAR(191) UNIQUE. The shape check is
    // deliberately loose — the authority on "is this deliverable" is the
    // verification email, not a regex.
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) e.email = "A valid email";
    setFieldErrors(e);
    if (Object.keys(e).length) return;

    setBusy(true);
    setError(null);
    try {
      // The primary is always a member — sent explicitly so the client and the
      // server agree rather than relying on the server to repair it.
      const ids = new Set(roleIds);
      if (primaryRoleId) ids.add(primaryRoleId);

      await saveUser({
        ...(row ? { id: row.id } : {}),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim().toLowerCase(),
        phone: phone.trim() || undefined,
        countryCode: countryCode.trim().toUpperCase() || undefined,
        status,
        twoFactorEmail,
        primaryRoleId: primaryRoleId || undefined,
        roleIds: [...ids],
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={isEdit ? `${row.firstName ?? ""} ${row.lastName ?? ""}`.trim() || row.email || "User" : "New user"}
      description={t("page.users")}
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
          label="First name"
          required
          autoFocus
          value={firstName}
          onChange={setFirstName}
          error={fieldErrors.firstName}
          maxLength={120}
        />
        <TextField
          label="Last name"
          required
          value={lastName}
          onChange={setLastName}
          error={fieldErrors.lastName}
          maxLength={120}
        />
        <TextField
          label="Email"
          required
          wide
          mode="email"
          value={email}
          onChange={setEmail}
          error={fieldErrors.email}
          maxLength={191}
        />
        <TextField label="Phone" mode="tel" value={phone} onChange={setPhone} maxLength={32} />
        <TextField
          label="Country"
          value={countryCode}
          onChange={(v) => setCountryCode(v.toUpperCase().slice(0, 2))}
          hint="ISO code, e.g. MA"
          maxLength={2}
        />

        <SelectField
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            { value: "draft", label: "Draft — has not verified yet" },
            { value: "active", label: "Active" },
            { value: "suspended", label: "Suspended" },
            { value: "banned", label: "Banned" },
          ]}
        />
        <SelectField
          label="Primary role"
          value={primaryRoleId}
          onChange={(v) => {
            setPrimaryRoleId(v);
            // Selecting a primary implies membership; ticking it here keeps the
            // checkbox list honest instead of silently disagreeing with it.
            if (v) setRoleIds((s) => new Set(s).add(v));
          }}
          placeholder="None"
          options={roles.map((r) => ({ value: r.id, label: `${r.name} (${r.scope})` }))}
          hint="Carried in the token and shown as “signed in as”"
        />

        <div className="flex flex-col gap-2 sm:col-span-2">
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
                  checked={roleIds.has(r.id)}
                  onChange={() => toggleRole(r.id)}
                  className="h-3.5 w-3.5 accent-[var(--color-primary)]"
                />
                <span>{r.name}</span>
                {r.id === primaryRoleId && (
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
          value={twoFactorEmail}
          onChange={setTwoFactorEmail}
          hint="Sends a one-time code on every sign-in"
        />
      </div>

      {!isEdit && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-[var(--surface-2)] px-3 py-2 text-xs text-[var(--text-body)]">
          No password is set here. The account is created and the person sets
          their own credentials through the normal verification flow.
        </p>
      )}

      {error && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
