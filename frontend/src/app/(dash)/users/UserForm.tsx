"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { SelectField, SwitchField, TextField } from "@/components/form/Field";
import { DraftNotice } from "@/components/form/DraftNotice";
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
import { fetchRoleOptions, fetchUser, type AdminUserRow, type RoleChip } from "@/lib/api/admin";

/**
 * Create AND edit a user — a PAGE, not a dialog.
 *
 * The dialog it replaces failed the rule this codebase already applies to
 * products and fee profiles: a modal is for a form you can finish in one
 * sitting without losing the list behind it. This one is not that. It carries
 * identity, contact, status, a primary-role pointer and a membership matrix
 * over every role in the system — and getting the roles wrong is a permissions
 * incident, not a typo. It wants a URL that survives a refresh, can be
 * bookmarked mid-edit, and can be sent to a colleague to check.
 *
 * ONE COMPONENT FOR BOTH MODES. `userId` absent means create. Two files would
 * drift the moment a column is added to one and forgotten in the other, and the
 * whole difference between them is a fetch and a title.
 *
 * THERE IS NO PASSWORD FIELD, and that is deliberate rather than unfinished.
 * An admin typing someone else's password means the credential is known to two
 * people, and from then on the audit trail cannot tell their actions apart. A
 * created user lands in `draft` and completes their own credentials through the
 * existing verification flow. The server rejects a password here too.
 *
 * PRIMARY ROLE vs ROLES is the subtle part. `roles` is the membership set that
 * permissions actually resolve from; `primaryRole` is the single role the JWT
 * carries and the UI labels them with. The primary is always ALSO a member —
 * the server enforces that invariant, and this form mirrors it by auto-ticking
 * the primary in the list.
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
    roleIds: new Set((row.roles ?? []).map((r) => r.id)),
  };
}

export function UserForm({ userId }: { userId?: string }) {
  const { t } = useI18n();
  const router = useAppRouter();
  const isEdit = userId !== undefined;

  const [roles, setRoles] = React.useState<RoleChip[]>([]);
  const [row, setRow] = React.useState<AdminUserRow | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  /** False until create-mode seeding or the edit fetch has settled. */
  const [ready, setReady] = React.useState(!isEdit);

  const form = useEntityForm<UserValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "users",
    successMessage: isEdit ? "User updated" : "User created",
    // Keyed per row, so a half-finished new user and an edit of user 12 can
    // never restore into each other. Expires after an hour.
    draft: { key: isEdit ? `user:${userId}` : "user:new" },
    serverFields: [{ match: /is already registered/i, field: "email" }],
    onSubmit: async (v) => {
      // The primary is always a member — sent explicitly so the client and the
      // server agree rather than relying on the server to repair it.
      const ids = new Set(v.roleIds);
      if (v.primaryRoleId) ids.add(v.primaryRoleId);

      await saveUser({
        ...(userId ? { id: userId } : {}),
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

  // Role options are identical for every user, so they load once per mount
  // rather than riding on every row of the table behind this page.
  React.useEffect(() => {
    fetchRoleOptions()
      .then(setRoles)
      .catch(() => notify.warning("Could not load the role list."));
  }, []);

  /*
    THE RECORD, FETCHED — not handed over by the table.

    This is the whole reason the page needed a new `adminUser(id)` query. A
    modal opened from a row already had that row in memory; a route can be
    reached by URL, refresh, or a link in a chat, and then the id is all there
    is. Seeding from a table row would have made the form work from one entry
    point and silently render blank from every other.
  */
  React.useEffect(() => {
    if (!isEdit) {
      reset(seed(null));
      return;
    }
    let live = true;
    fetchUser(userId)
      .then((u) => {
        if (!live) return;
        setRow(u);
        // `reset` is draft-aware: a live draft for this user wins over the
        // freshly fetched values, and the notice below says so.
        reset(seed(u));
        setReady(true);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setLoadError(e instanceof Error ? e.message : "Could not load this user.");
        setReady(true);
      });
    return () => {
      live = false;
    };
  }, [isEdit, userId, reset]);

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
    if (await form.submit()) router.push("/users");
  };

  if (loadError) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <Link href="/users">
          <Button size="sm" variant="outline" className="mt-3">
            ← {t("page.users")}
          </Button>
        </Link>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-16 animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]"
          />
        ))}
      </div>
    );
  }

  const heading = isEdit
    ? `${row?.firstName ?? ""} ${row?.lastName ?? ""}`.trim() ||
      row?.email ||
      row?.username ||
      "User"
    : "Add user";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{heading}</h1>
          <p className="mt-0.5 text-sm text-[var(--text-body)]">
            {isEdit
              ? "Identity, contact, status and role membership"
              : "New — the account starts in draft and verifies itself"}
          </p>
        </div>
        <Link href="/users">
          <Button size="sm" variant="outline">
            ← {t("page.users")}
          </Button>
        </Link>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <DraftNotice show={form.draftRestored} onDiscard={form.discardDraft} />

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
              // Selecting a primary implies membership; ticking it here keeps
              // the checkbox list honest instead of silently disagreeing.
              const next = new Set(form.values.roleIds);
              if (v) next.add(v);
              form.patch({ primaryRoleId: v, roleIds: next });
            }}
            placeholder="None"
            options={roles.map((r) => ({
              value: r.id,
              label: `${r.name} (${r.scope})`,
            }))}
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
          <p className="mt-3 rounded-[var(--radius-md)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-body)]">
            No password is set here. The account is created and the person sets
            their own credentials through the normal verification flow.
          </p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2">
        <Link href="/users">
          <Button size="sm" variant="outline" disabled={form.busy}>
            {t("common.cancel")}
          </Button>
        </Link>
        <Button size="sm" onClick={() => void save()} disabled={form.busy}>
          {form.busy && <Spinner />}
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}
