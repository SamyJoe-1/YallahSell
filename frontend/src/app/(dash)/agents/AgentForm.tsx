"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { SelectField, TextField, FieldShell } from "@/components/form/Field";
import {
  email as emailRule,
  exactLength,
  maxLength,
  required,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { notify } from "@/lib/notify";
import {
  createAgent,
  fetchAgent,
  setAgentPassword,
  updateAgent,
  type AgentRow,
} from "@/lib/api/agents-team";
import { AdminPasswordInput } from "../users/UserForm";
import { PhoneField } from "@/components/orders/PhoneField";
import { WORLD_DIAL_CODES } from "@/lib/world-dial-codes";
import { Select, type SelectOption } from "@/components/ui/Select";
import { COUNTRIES } from "@/lib/countries";

const COUNTRY_OPTIONS: SelectOption[] = COUNTRIES.map((c) => ({ value: c.code, label: c.name }));

/** Egypt — the defaults a new agent account starts with (the server applies the
 *  same defaults, so a missing field can never produce a different country). */
const DEFAULT_COUNTRY = "EG";
const DEFAULT_PHONE_CODE = "20";

/** Mirrors the server's AGENT_PASSWORD_RULE. */
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/;

/**
 * Create AND edit an agent — a page, one component for both modes.
 *
 * What is deliberately NOT here: roles, status, permissions, overrides, 2FA.
 * Create always makes an Agent account (the server decides, not this form);
 * edit changes information and the password only. A supervisor therefore has no
 * UI path — and the API has no field — to promote an account or change access.
 */

interface AgentValues extends Record<string, unknown> {
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  phoneCode: string;
  phoneNumber: string;
  countryCode: string;
  password: string;
  passwordConfirm: string;
}

const SCHEMA: FormSchema<AgentValues> = {
  firstName: { label: "First name", rules: [required(), maxLength(120)] },
  lastName: { label: "Last name", rules: [required(), maxLength(120)] },
  email: { label: "Email", rules: [required(), emailRule(), maxLength(191)] },
  role: { label: "Role", rules: [] },
  phoneCode: { label: "Phone code", rules: [] },
  phoneNumber: { label: "Phone", rules: [maxLength(30)] },
  countryCode: { label: "Country", rules: [exactLength(2)] },
  password: { label: "Password", rules: [] },
  passwordConfirm: { label: "Confirm password", rules: [] },
};

const EMPTY: AgentValues = {
  firstName: "",
  lastName: "",
  email: "",
  role: "agent",
  phoneCode: DEFAULT_PHONE_CODE,
  phoneNumber: "",
  countryCode: DEFAULT_COUNTRY,
  password: "",
  passwordConfirm: "",
};

function splitPhone(stored: string, countryCode?: string | null): { code: string; number: string } {
  const sorted = [...WORLD_DIAL_CODES].sort((a, b) => b.phoneCode.length - a.phoneCode.length);
  if (stored.startsWith("+")) {
    const digits = stored.slice(1);
    for (const c of sorted) {
      if (digits.startsWith(c.phoneCode)) return { code: c.phoneCode, number: digits.slice(c.phoneCode.length) };
    }
    return { code: "", number: digits };
  }
  const fallback = countryCode
    ? (WORLD_DIAL_CODES.find((c) => c.code.toUpperCase() === countryCode.toUpperCase())?.phoneCode ?? "")
    : "";
  return { code: fallback, number: stored };
}

function seed(row: AgentRow): AgentValues {
  const { code, number } = splitPhone(row.phone ?? "", row.countryCode);
  return {
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    role: row.accountRoleKey ?? "agent",
    phoneCode: code,
    phoneNumber: number,
    countryCode: row.countryCode ?? "",
    password: "",
    passwordConfirm: "",
  };
}

export function AgentForm({ agentId }: { agentId?: string }) {
  const { t } = useI18n();
  const router = useAppRouter();
  const isEdit = agentId !== undefined;

  const [row, setRow] = React.useState<AgentRow | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [ready, setReady] = React.useState(!isEdit);

  const [pwNew, setPwNew] = React.useState("");
  const [pwConfirm, setPwConfirm] = React.useState("");
  const [pwBusy, setPwBusy] = React.useState(false);
  const [pwError, setPwError] = React.useState<string | null>(null);

  const form = useEntityForm<AgentValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "agents",
    successMessage: isEdit ? "Agent updated" : "Agent created",
    draft: { key: isEdit ? `agent:${agentId}` : "agent:new" },
    serverFields: [
      { match: /is already registered/i, field: "email" },
    ],
    onSubmit: async (v) => {
      const phone = v.phoneNumber.trim() ? `+${v.phoneCode}${v.phoneNumber.trim()}` : undefined;
      const base = {
        firstName: v.firstName.trim(),
        lastName: v.lastName.trim(),
        email: v.email.trim().toLowerCase(),
        phone,
        countryCode: v.countryCode.trim().toUpperCase() || undefined,
      };
      if (isEdit) {
        await updateAgent({ id: agentId, ...base });
        return;
      }
      if (!PASSWORD_RE.test(v.password)) {
        throw new Error("Password must be 8-128 characters and include upper, lower and a number.");
      }
      if (v.password !== v.passwordConfirm) throw new Error("Passwords do not match.");
      await createAgent({
        ...base,
        password: v.password,
        role: v.role === "supervisor" ? "supervisor" : "agent",
      });
    },
  });
  const { reset } = form;

  React.useEffect(() => {
    if (!isEdit) {
      reset(EMPTY);
      return;
    }
    let live = true;
    fetchAgent(agentId)
      .then((u) => {
        if (!live) return;
        setRow(u);
        reset(seed(u));
        setReady(true);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setLoadError(e instanceof Error ? e.message : "Could not load this agent.");
        setReady(true);
      });
    return () => {
      live = false;
    };
  }, [isEdit, agentId, reset]);

  const save = async (): Promise<void> => {
    if (await form.submit()) router.push("/agents");
  };

  const savePassword = async (): Promise<void> => {
    if (!PASSWORD_RE.test(pwNew)) {
      setPwError("Min 8 chars, with upper, lower and a number");
      return;
    }
    if (pwNew !== pwConfirm) {
      setPwError("Passwords do not match");
      return;
    }
    setPwError(null);
    setPwBusy(true);
    try {
      await setAgentPassword(agentId!, pwNew);
      notify.success("Password updated. The agent was signed out everywhere.");
      setPwNew("");
      setPwConfirm("");
    } catch (e) {
      notify.error(e instanceof Error ? e.message : "Could not update the password.");
    } finally {
      setPwBusy(false);
    }
  };

  if (loadError) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <Link href="/agents">
          <Button size="sm" variant="outline" className="mt-3">
            ← {t("page.agents")}
          </Button>
        </Link>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="h-16 animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]" />
        ))}
      </div>
    );
  }

  const heading = isEdit
    ? `${row?.firstName ?? ""} ${row?.lastName ?? ""}`.trim() || row?.username || "Agent"
    : "Add agent";
  const editingSelf = isEdit && row?.isSelf === true;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{heading}</h1>
          <p className="mt-0.5 text-sm text-[var(--text-body)]">
            {isEdit ? "Information and password" : "New agent account — active right away"}
          </p>
        </div>
        <Link href="/agents">
          <Button size="sm" variant="outline">
            ← {t("page.agents")}
          </Button>
        </Link>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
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
            mode="email"
            value={form.values.email}
            onChange={(v) => form.setValue("email", v)}
            maxLength={191}
            // Your own sign-in email is changed from your profile, never here.
            disabled={editingSelf}
            hint={editingSelf ? "Change your own email from your profile" : undefined}
          />
          {/* Role: create only (an edit never changes roles). Two choices, beside the email. */}
          {!isEdit && (
            <SelectField
              {...form.field("role")}
              value={form.values.role}
              onChange={(v) => form.setValue("role", v)}
              options={[
                { value: "agent", label: "Agent" },
                { value: "supervisor", label: "Supervisor" },
              ]}
            />
          )}
          <FieldShell label="Phone">
            <PhoneField
              code={form.values.phoneCode}
              phone={form.values.phoneNumber}
              codes={WORLD_DIAL_CODES}
              showCountryName
              onCodeChange={(v) => form.setValue("phoneCode", v)}
              onPhoneChange={(v) => form.setValue("phoneNumber", v)}
            />
          </FieldShell>
          <FieldShell label="Country">
            <Select
              options={COUNTRY_OPTIONS}
              value={COUNTRY_OPTIONS.find((o) => o.value === form.values.countryCode) ?? null}
              onChange={(v) => form.setValue("countryCode", (v as SelectOption | null)?.value ?? "")}
              placeholder="Select country"
              isSearchable
            />
          </FieldShell>

          {!isEdit && (
            <>
              <AdminPasswordInput
                label="Password *"
                value={form.values.password}
                onChange={(v) => form.setValue("password", v)}
                disabled={form.busy}
              />
              <AdminPasswordInput
                label="Confirm password *"
                value={form.values.passwordConfirm}
                onChange={(v) => form.setValue("passwordConfirm", v)}
                disabled={form.busy}
              />
            </>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2">
        <Link href="/agents">
          <Button size="sm" variant="outline" disabled={form.busy}>
            {t("common.cancel")}
          </Button>
        </Link>
        <Button size="sm" onClick={() => void save()} disabled={form.busy}>
          {form.busy && <Spinner />}
          {t("common.save")}
        </Button>
      </div>

      {isEdit && !editingSelf && (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="font-display text-base font-bold text-[var(--text-strong)]">Set password</h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            Sets a new password directly and signs the agent out of every device.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <AdminPasswordInput label="New password *" value={pwNew} onChange={setPwNew} disabled={pwBusy} />
            <AdminPasswordInput label="Confirm new password *" value={pwConfirm} onChange={setPwConfirm} disabled={pwBusy} />
          </div>
          {pwError && <p className="mt-2 text-xs text-danger">{pwError}</p>}
          <div className="mt-3 flex justify-end">
            <Button size="sm" onClick={() => void savePassword()} disabled={pwBusy}>
              {pwBusy && <Spinner />}
              Set password
            </Button>
          </div>
        </div>
      )}
      {editingSelf && (
        <p className="rounded-[var(--radius-md)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-body)]">
          This is your own account. Your password and sign-in email are changed from your profile,
          where your current password is required.
        </p>
      )}
    </div>
  );
}

