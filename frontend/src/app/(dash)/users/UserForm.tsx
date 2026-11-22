"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { SelectField, SwitchField, TextField, FieldShell } from "@/components/form/Field";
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
import { adminSetUserPassword, saveUser, setUserPermissionOverrides } from "@/lib/api/admin-mutations";
import {
  fetchRoleOptions,
  fetchUser,
  fetchUserPermissionOverrides,
  type AdminUserRow,
  type RoleChip,
} from "@/lib/api/admin";
import { fetchUserProfile, type UserProfile } from "@/lib/api/profile";
import { PhoneField } from "@/components/orders/PhoneField";
import { checkPhone } from "@/lib/api/auth";
import { GraphQLError } from "@/lib/graphql";
import {
  INVALID_PHONE,
  sanitizePhoneInput,
  splitForField,
  usePhoneCheck,
} from "@/lib/phone/usePhoneCheck";
import { WORLD_DIAL_CODES } from "@/lib/world-dial-codes";
import { Select, type SelectOption } from "@/components/ui/Select";
import { COUNTRIES } from "@/lib/countries";

const COUNTRY_OPTIONS: SelectOption[] = COUNTRIES.map((c) => ({
  value: c.code,
  label: c.name,
}));
import { ProfileInformation } from "@/components/profile/ProfileInformation";
import { PermissionOverridesPanel, RolesMultiSelect } from "./UserAccessPanel";
import { FeeWaiverButton } from "./FeeWaiverDialog";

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
 *
 * EDIT MODE ALSO CARRIES THE PROFILE. `/users/[id]/information` used to be a
 * separate route over `ProfileInformation` (avatar, handle, socials, store
 * name) with its own save. It is rendered here instead, above the Access
 * card, so editing someone is one page and one URL rather than two tabs a
 * click apart. It keeps ITS OWN save button and mutation (`saveProfile`) —
 * unifying the two into one submit would mean guessing which of two mutations
 * that both touch `firstName`/`email`/etc. wins, which is a question for the
 * backend contract, not a frontend merge. Create mode has no profile to
 * embed yet (the account does not exist), so it keeps the identity fields
 * inline instead.
 */

interface UserValues extends Record<string, unknown> {
  firstName: string;
  lastName: string;
  email: string;
  phoneCode: string;
  phoneNumber: string;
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
  phoneCode: { label: "Phone code", rules: [] },
  phoneNumber: { label: "Phone", rules: [maxLength(30)] },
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
  phoneCode: "",
  phoneNumber: "",
  countryCode: "",
  status: "draft",
  twoFactorEmail: true,
  primaryRoleId: "",
  roleIds: new Set(),
};

/** Split a stored phone like "+96612345678" into code + number. Falls back to
 *  countryCode (ISO-3166 alpha-2) to auto-select the dial code for legacy data
 *  that was stored without a "+" prefix. */
function splitPhone(
  stored: string,
  countryCode?: string | null,
): { code: string; number: string } {
  const sorted = [...WORLD_DIAL_CODES].sort(
    (a, b) => b.phoneCode.length - a.phoneCode.length,
  );
  if (stored.startsWith("+")) {
    const digits = stored.slice(1);
    for (const c of sorted) {
      if (digits.startsWith(c.phoneCode)) {
        return { code: c.phoneCode, number: digits.slice(c.phoneCode.length) };
      }
    }
    return { code: "", number: digits };
  }
  const fallback = countryCode
    ? (WORLD_DIAL_CODES.find(
        (c) => c.code.toUpperCase() === countryCode.toUpperCase(),
      )?.phoneCode ?? "")
    : "";
  return { code: fallback, number: stored };
}

function seed(row: AdminUserRow | null): UserValues {
  if (!row) return { ...EMPTY, roleIds: new Set() };
  const { code, number } = splitPhone(row.phone ?? "", row.countryCode);
  return {
    firstName: row.firstName ?? "",
    lastName: row.lastName ?? "",
    email: row.email ?? "",
    phoneCode: code,
    phoneNumber: number,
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
  /** The stored phone, exactly as loaded — a legacy value the admin did not
   *  touch is not re-validated (the server keeps it as-is too). */
  const isUnchangedPhone = (code: string, number: string): boolean =>
    !!row?.phone && row.phone === (code ? `+${code}${number.trim()}` : number.trim());
  /** The Profile section's own data — null while loading, or when it failed
   *  to load (that section is simply omitted; the Access card still works). */
  const [profile, setProfile] = React.useState<UserProfile | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  /** False until create-mode seeding or the edit fetch has settled. */
  const [ready, setReady] = React.useState(!isEdit);
  /** Edit mode only — which of the three cards is on screen. One save button
   *  visible at a time beats several stacked cards each with their own,
   *  which read as "did I just save half of this?" */
  const [activeTab, setActiveTab] = React.useState<
    "information" | "avatar-social" | "access"
  >("information");
  /** This user's custom permission overrides — null while loading. Separate
   *  from `form` because it saves through its own mutation; see
   *  `PermissionOverridesPanel`. */
  const [overrideIds, setOverrideIds] = React.useState<string[] | null>(null);
  const [overridesBusy, setOverridesBusy] = React.useState(false);

  // Admin set-password (edit mode only)
  const [pwNew, setPwNew] = React.useState("");
  const [pwConfirm, setPwConfirm] = React.useState("");
  const [pwBusy, setPwBusy] = React.useState(false);
  const [pwError, setPwError] = React.useState<string | null>(null);

  const form = useEntityForm<UserValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "users",
    successMessage: isEdit ? "User updated" : "User created",
    // Keyed per row, so a half-finished new user and an edit of user 12 can
    // never restore into each other. Expires after an hour.
    draft: { key: isEdit ? `user:${userId}` : "user:new" },
    serverFields: [
      { match: /is already registered/i, field: "email" },
      { match: /not a valid phone number/i, field: "phoneNumber" },
    ],
    onSubmit: async (v) => {
      // The primary is always a member — sent explicitly so the client and the
      // server agree rather than relying on the server to repair it.
      const ids = new Set(v.roleIds);
      if (v.primaryRoleId) ids.add(v.primaryRoleId);

      // Phone checked on every save, before the mutation is sent — except an
      // untouched legacy value, which the server also keeps as-is.
      const phone = v.phoneNumber.trim();
      if (phone && !isUnchangedPhone(v.phoneCode, phone)) {
        const pc = await checkPhone({
          phone,
          dialCode: v.phoneCode || undefined,
          countryCode: v.countryCode || undefined,
        });
        if (!pc.ok) {
          throw new GraphQLError(INVALID_PHONE, "VALIDATION_ERROR", undefined, { field: "phone" });
        }
      }
      await saveUser({
        ...(userId ? { id: userId } : {}),
        firstName: v.firstName.trim(),
        lastName: v.lastName.trim(),
        email: v.email.trim().toLowerCase(),
        phone: phone || undefined,
        phoneDialCode: phone && v.phoneCode ? v.phoneCode : undefined,
        countryCode: v.countryCode.trim().toUpperCase() || undefined,
        status: v.status,
        twoFactorEmail: v.twoFactorEmail,
        primaryRoleId: v.primaryRoleId || undefined,
        roleIds: [...ids],
      });
    },
  });

  const { reset } = form;

  // Same live server check as register: 1s after typing stops; a valid number
  // is rewritten to its clean local part (code switched if needed).
  const phoneCheck = usePhoneCheck(
    form.values.phoneNumber,
    form.values.phoneCode,
    form.values.countryCode,
    1000,
    (r) => {
      if (!r.ok || !r.e164 || !r.callingCode) return;
      const next = splitForField(r.e164, r.callingCode, r.country, form.values.phoneCode);
      if (next.code !== form.values.phoneCode) form.setValue("phoneCode", next.code);
      if (next.local !== form.values.phoneNumber) form.setValue("phoneNumber", next.local);
    },
  );
  const phoneLiveInvalid =
    !!phoneCheck.result &&
    !phoneCheck.result.ok &&
    !isUnchangedPhone(form.values.phoneCode, form.values.phoneNumber);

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
    // The Access card's own record and the Profile section's record load
    // together — a profile fetch failure (e.g. a viewer without
    // `users.view` on the profile query) must not block the Access card,
    // so it is swallowed here rather than joined into the same rejection.
    // Overrides are the same: a viewer without the override query's grant
    // still gets a working form, just with an empty "total permissions".
    Promise.all([
      fetchUser(userId),
      fetchUserProfile(userId).catch(() => null),
      fetchUserPermissionOverrides(userId).catch(() => []),
    ])
      .then(([u, p, overrides]) => {
        if (!live) return;
        setRow(u);
        setProfile(p);
        setOverrideIds(overrides);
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

  const reloadProfile = React.useCallback(() => {
    if (!isEdit) return;
    fetchUserProfile(userId).then(setProfile).catch(() => {});
  }, [isEdit, userId]);

  const changeRoles = (next: Set<string>): void => {
    // Removing the primary would break the invariant the server enforces,
    // so the primary pointer clears with it rather than dangling.
    const primary = form.values.primaryRoleId;
    form.patch({
      roleIds: next,
      ...(primary && !next.has(primary) ? { primaryRoleId: "" } : {}),
    });
  };

  const saveOverrides = async (): Promise<void> => {
    if (!isEdit || overrideIds === null) return;
    setOverridesBusy(true);
    try {
      await setUserPermissionOverrides(userId, overrideIds);
      notify.success("Permission overrides saved.");
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Could not save the overrides.");
    } finally {
      setOverridesBusy(false);
    }
  };

  const saveAdminPassword = async (): Promise<void> => {
    if (!pwNew.trim()) { setPwError("Enter a new password"); return; }
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(pwNew)) {
      setPwError("Min 8 chars, upper, lower and a number");
      return;
    }
    if (pwNew !== pwConfirm) { setPwError("Passwords do not match"); return; }
    setPwError(null);
    setPwBusy(true);
    try {
      await adminSetUserPassword(userId!, pwNew);
      notify.success("Password updated.");
      setPwNew("");
      setPwConfirm("");
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Could not update password.");
    } finally {
      setPwBusy(false);
    }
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
              ? "Information, social profile, and access"
              : "New — the account starts in draft and verifies itself"}
          </p>
        </div>
        <Link href="/users">
          <Button size="sm" variant="outline">
            ← {t("page.users")}
          </Button>
        </Link>
      </div>

      {/* EDIT ONLY. Three cards, at least two mutations (see the note above
          the `ProfileInformation` import for why Profile and Access stay
          separate; the permission overrides in Access are a THIRD, opt-in
          one), but ONE on screen at a time — a tab switch, not a scroll past
          a save button that isn't the one you meant to press. */}
      {isEdit && (
        <div className="inline-flex flex-wrap items-stretch overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-xs)]">
          {(
            [
              { key: "information", label: "Information" },
              { key: "avatar-social", label: "Social" },
              { key: "access", label: "Access" },
            ] as const
          ).map((tb) => (
            <button
              key={tb.key}
              type="button"
              onClick={() => setActiveTab(tb.key)}
              aria-current={activeTab === tb.key ? "page" : undefined}
              className={`border-e border-[var(--border)] px-4 py-2 text-sm font-semibold transition last:border-e-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ring)] ${
                activeTab === tb.key
                  ? "bg-[var(--color-primary)] text-white"
                  : "text-[var(--text-body)] hover:bg-[var(--surface-2)] hover:text-[var(--text-strong)]"
              }`}
            >
              {tb.label}
            </button>
          ))}
        </div>
      )}

      {/* ONE mounted `ProfileInformation` across ALL THREE tabs — CSS-hidden
          on Access, never unmounted. Conditionally rendering it would drop
          it from the tree the moment the admin checks the Access tab, and
          remount a fresh copy (re-seeded from `profile`, unsaved edits gone)
          the moment they click back. `section` just changes which half of
          the SAME state it shows; see the prop's doc comment. */}
      {isEdit && profile && (
        <div className={activeTab === "access" ? "hidden" : undefined}>
          <ProfileInformation
            profile={profile}
            onSaved={reloadProfile}
            section={activeTab === "avatar-social" ? "avatar-social" : "identity"}
          />
        </div>
      )}

      {(!isEdit || activeTab === "access") && (
      <>
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <DraftNotice show={form.draftRestored} onDiscard={form.discardDraft} />

        <div className="grid gap-4 sm:grid-cols-2">
          {!isEdit && (
            <>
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
              <FieldShell
                label="Phone"
                error={form.errors.phoneNumber || (phoneLiveInvalid ? INVALID_PHONE : undefined)}
              >
                <PhoneField
                  code={form.values.phoneCode}
                  phone={form.values.phoneNumber}
                  codes={WORLD_DIAL_CODES}
                  showCountryName
                  onCodeChange={(v) => form.setValue("phoneCode", v)}
                  onPhoneChange={(v) => form.setValue("phoneNumber", sanitizePhoneInput(v))}
                />
              </FieldShell>
              <FieldShell label="Country">
                <Select
                  options={COUNTRY_OPTIONS}
                  value={COUNTRY_OPTIONS.find((o) => o.value === form.values.countryCode) ?? null}
                  onChange={(v) =>
                    form.setValue("countryCode", (v as SelectOption | null)?.value ?? "")
                  }
                  placeholder="Select country"
                  isSearchable
                />
              </FieldShell>
            </>
          )}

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
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                Roles
                <span className="ml-1 font-normal normal-case text-[var(--text-muted)]">
                  — permissions are the UNION of every role held
                </span>
              </span>
              {isEdit && <FeeWaiverButton userId={userId} />}
            </div>
            <RolesMultiSelect roles={roles} selected={form.values.roleIds} onChange={changeRoles} />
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

      {isEdit && (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="font-display text-base font-bold text-[var(--text-strong)]">
            Set password
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Override this user&apos;s password directly — no current password required.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <AdminPasswordInput
              label="New password *"
              value={pwNew}
              onChange={setPwNew}
              disabled={pwBusy}
            />
            <AdminPasswordInput
              label="Confirm new password *"
              value={pwConfirm}
              onChange={setPwConfirm}
              disabled={pwBusy}
            />
          </div>
          {pwError && (
            <p className="mt-2 text-xs text-danger">{pwError}</p>
          )}
          <div className="mt-3 flex justify-end">
            <Button size="sm" onClick={() => void saveAdminPassword()} disabled={pwBusy}>
              {pwBusy && <Spinner />}
              Set password
            </Button>
          </div>
        </div>
      )}

      {isEdit && (
        <PermissionOverridesPanel
          roles={roles}
          roleIds={form.values.roleIds}
          overrideIds={overrideIds}
          onOverrideIdsChange={setOverrideIds}
          onSave={() => void saveOverrides()}
          busy={overridesBusy}
        />
      )}

      </>
      )}
    </div>
  );
}

export function AdminPasswordInput({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const [show, setShow] = React.useState(false);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-[var(--text-body)]">{label}</span>
      <span className="relative flex items-center">
        <input
          type={show ? "text" : "password"}
          value={value}
          disabled={disabled}
          autoComplete="new-password"
          onChange={(e) => onChange(e.target.value)}
          className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] pe-9 ps-3 text-sm text-[var(--text)] outline-none transition focus:border-primary-500 focus:ring-2 focus:ring-[var(--ring)]/30 disabled:cursor-not-allowed disabled:bg-[var(--surface-muted)]"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setShow((v) => !v)}
          className="absolute end-2.5 text-[var(--text-muted)] hover:text-[var(--text)]"
          aria-label={show ? "Hide" : "Show"}
        >
          {show ? (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22"/>
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
              <circle cx="12" cy="12" r="3"/>
            </svg>
          )}
        </button>
      </span>
    </div>
  );
}
