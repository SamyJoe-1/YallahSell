"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import {
  controlClass,
  SearchSelectField,
  SelectField,
  SwitchField,
  TextField,
} from "@/components/form/Field";
import {
  custom,
  maxLength,
  required,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { useI18n, type MessageKey, type Translate } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import {
  fetchFeeOptions,
  fetchProfileFee,
  saveProfileFee,
  type FeeOption,
  type ProfileOperation,
} from "@/lib/api/finance";
import { ErrorState } from "@/components/feedback/ErrorState";
import { fetchAgencyOptions, type AgencyOption } from "@/lib/api/agency";

/**
 * Create and edit a fee profile — ONE component, TWO routes, and a PAGE
 * rather than a dialog.
 *
 * The house rule (see /products/create) is that a dialog is for a form you can
 * hold in your head and finish without losing the list behind it. A fee profile
 * is not that: it is up to ten priced lines across two groups, every one of
 * them a number somebody will be invoiced for, and it has to be read back and
 * checked before saving. In an overlay that means no URL to return to, no deep
 * link to send a colleague ("look at the Qatar profile"), and a scroll
 * container fighting the page underneath.
 *
 * Being a page also makes the two routes free: `/profile-fees/create` and
 * `/profile-fees/[id]/edit` are the same component with and without an id, so a
 * field added here cannot be missing from the other.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE OPERATION IS THE FORM'S HINGE
 * ─────────────────────────────────────────────────────────────────────────────
 * It decides which fee groups open AND whether Payment/Inventory can be
 * touched. Fees belonging to a group the operation cannot price are dropped at
 * save time rather than posted and refused — otherwise switching operation
 * mid-edit is a dead end.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * AMOUNTS NEVER BECOME NUMBERS
 * ─────────────────────────────────────────────────────────────────────────────
 * Strings from the DOM to the wire, like the exchange-rate field. `Number
 * ("12.10")` is a double, and a double through JSON is 12.099999999999999 — on
 * a value multiplied by order volume.
 */
interface FeeValues extends Record<string, unknown> {
  name: string;
  countryId: string;
  operation: ProfileOperation;
  payment: boolean;
  /** 117 — only meaningful (and editable) while Payment is on. */
  deductCost: boolean;
  /** 119 — optional; blank = no prefix. */
  idPrefix: string;
  idSuffix: string;
  inventory: boolean;
  isPublic: boolean;
  /** 128 — owner agency ("" = none). Create only; forces the profile private. */
  agencyId: string;
  /** 098 — phase switches, honoured only on a PRIVATE dropshipping profile. */
  callCenterOn: boolean;
  logisticOn: boolean;
  /** feeKey → amount string. A key PRESENT here is a ticked box. */
  amounts: Record<string, string>;
}

const EMPTY_FEE: FeeValues = {
  name: "",
  countryId: "",
  operation: "full_operation",
  payment: true,
  deductCost: true,
  idPrefix: "",
  idSuffix: "",
  inventory: true,
  isPublic: true,
  agencyId: "",
  callCenterOn: true,
  logisticOn: true,
  amounts: {},
};

/** Amount rows are addressed `fee:<key>` so each priced line owns its error. */
const feeFieldName = (key: string): string => `fee:${key}`;

/** Which fee groups an operation is allowed to price. One definition.
 *  Mirrors GROUPS_FOR_OPERATION in backend/src/finance/fee-options.ts. */
function groupsFor(op: ProfileOperation): Array<"call_center" | "logistic"> {
  return op === "full_operation" || op === "dropshipping"
    ? ["call_center", "logistic"]
    : [op as "call_center" | "logistic"];
}

/**
 * The schema grows with the form.
 *
 * Fee lines are not known at authoring time — they come from
 * `fetchFeeOptions()` — so the rules for them are built from the loaded
 * options rather than written out. Each line validates independently and
 * reports under its own key, because "one of these ten amounts is wrong" is
 * not something anybody can act on.
 *
 * The schema depends on the OPTIONS only, never on which boxes are ticked. A
 * schema rebuilt on every tick would need a mirror of the form's own state to
 * build from, and two copies of "which fees are priced" is one copy too many —
 * so the rule reads the live values and excuses the lines that are not in play.
 */
function buildFeeSchema(
  options: FeeOption[],
  t: Translate,
): FormSchema<FeeValues> {
  const schema: FormSchema<FeeValues> = {
    name: {
      label: t("form.profileName"),
      rules: [required(), maxLength(120)],
    },
    countryId: { label: t("col.country"), rules: [required()] },
    operation: { label: t("col.operation"), rules: [required()] },
    payment: { label: t("cell.payment"), rules: [] },
    deductCost: { label: t("cell.deductCost"), rules: [] },
    idPrefix: {
      label: t("form.idPrefix"),
      rules: [
        // Mirrors backend/src/orders/order-prefix.ts (prefixProblem).
        custom((value) => {
          const p = String(value ?? "").trim();
          if (p === "") return null;
          const ok =
            /^[A-Za-z0-9-]{1,5}$/.test(p) &&
            /[A-Za-z]/.test(p) &&
            !/\d$/.test(p) &&
            !Number.isFinite(Number(`${p}1`));
          return ok ? null : t("form.idPrefixInvalid");
        }),
      ],
    },
    idSuffix: {
      label: t("form.idSuffix"),
      rules: [custom((value) => {
        const s = String(value ?? "").trim();
        if (!s) return null;
        const ok = /^[A-Za-z0-9-]{1,5}$/.test(s) && /[A-Za-z]/.test(s) && !/\d$/.test(s) && !Number.isFinite(Number(`${s}1`));
        return ok ? null : t("form.idSuffixInvalid");
      })],
    },
    inventory: { label: t("cell.inventory"), rules: [] },
    isPublic: { label: t("cell.publicProfile"), rules: [] },
    agencyId: { label: "Agency", rules: [] },
    callCenterOn: { label: t("op.callCenter"), rules: [] },
    logisticOn: { label: t("op.logistic"), rules: [] },
    amounts: { label: "Fees", rules: [] },
  };

  for (const option of options) {
    const label = t(option.labelKey as MessageKey);
    schema[feeFieldName(option.key)] = {
      label,
      rules: [
        // The value lives in the nested `amounts` map, so the rule reads it off
        // the form rather than off its own slot — which is empty by design.
        custom((_value, ctx) => {
          const amounts = ctx.values.amounts as Record<string, string>;
          // Unticked: there is no amount to be wrong.
          if (!(option.key in amounts)) return null;
          // Ticked, but in a group this operation cannot price. The submit
          // drops these lines rather than posting them, so blocking on one
          // would strand the user on a fee that is never sent.
          const operation = ctx.values.operation as ProfileOperation;
          if (!groupsFor(operation).includes(option.group)) return null;

          const raw = amounts[option.key].trim();
          if (raw.length === 0) return `${label} needs an amount`;
          // DECIMAL(10,4): ten digits, four decimals. Matches the column, so
          // nothing the form accepts can be truncated by the driver.
          return /^\d{1,10}(\.\d{1,4})?$/.test(raw)
            ? null
            : `${label} must be an amount like 12.00`;
        }),
      ],
    };
  }
  return schema;
}

export function ProfileFeeForm({ profileId }: { profileId?: number }) {
  const { t } = useI18n();
  const router = useAppRouter();

  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  const [options, setOptions] = React.useState<FeeOption[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [agencyOptions, setAgencyOptions] = React.useState<AgencyOption[]>([]);
  React.useEffect(() => {
    fetchAgencyOptions()
      .then(setAgencyOptions)
      .catch(() => setAgencyOptions([]));
  }, []);

  const schema = React.useMemo(() => buildFeeSchema(options, t), [options, t]);

  const form = useEntityForm<FeeValues>({
    initial: EMPTY_FEE,
    schema,
    source: "profile-fees",
    successMessage: profileId ? "Fee profile updated" : "Fee profile created",
    onSubmit: async (v) => {
      // Only lines whose group this operation may price. Dropped here rather
      // than posted and refused, so switching operation mid-edit stays
      // coherent.
      const groupOf = new Map(options.map((o) => [o.key, o.group]));
      const allowed = groupsFor(v.operation);
      const lines = Object.entries(v.amounts)
        .filter(([key]) => {
          const g = groupOf.get(key);
          return g !== undefined && allowed.includes(g);
        })
        .map(([key, amount]) => ({ key, amount: amount.trim() }));

      await saveProfileFee({
        id: profileId ? String(profileId) : undefined,
        name: v.name.trim(),
        countryId: Number(v.countryId),
        operation: v.operation,
        // A call-center profile collects no payment and holds no stock — the
        // same rule `ck_pfees_callcenter` enforces in the database.
        payment: v.operation === "call_center" ? false : v.payment,
        // 117 — stored true unless the contract collects the COD AND prices a
        // profit (logistic / full operation). The server re-applies the rule.
        deductCost:
          v.payment &&
          (v.operation === "logistic" || v.operation === "full_operation")
            ? v.deductCost
            : true,
        idPrefix: v.idPrefix.trim() === "" ? null : v.idPrefix.trim(),
        idSuffix: v.idSuffix.trim() === "" ? null : v.idSuffix.trim(),
        inventory: v.operation === "call_center" ? false : v.inventory,
        public: v.agencyId ? false : v.isPublic,
        ...(!profileId && v.agencyId ? { agencyId: v.agencyId } : {}),
        // Server forces both on unless this is a PRIVATE dropshipping profile.
        callCenterOn: v.callCenterOn,
        logisticOn: v.logisticOn,
        lines,
      });
      router.push("/profile-fees");
    },
  });

  const { reset } = form;
  React.useEffect(() => {
    // Nothing set synchronously in the effect body: a setState there is a
    // second render before the first has painted.
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    Promise.all([
      fetchCountries(q).then((p) => p.rows),
      fetchFeeOptions(),
      profileId ? fetchProfileFee(profileId) : Promise.resolve(null),
    ])
      .then(([cs, opts, row]) => {
        setCountries(cs);
        setOptions(opts);
        if (row) {
          const amounts = Object.fromEntries(
            row.lines.map((l) => [l.key, l.amount]),
          );
          reset({
            name: row.name,
            countryId: String(row.countryId),
            operation: row.operation,
            payment: row.payment,
            deductCost: row.deductCost,
            idPrefix: row.idPrefix ?? "",
            idSuffix: row.idSuffix ?? "",
            inventory: row.inventory,
            isPublic: row.public,
            agencyId: row.agencyId ?? "",
            callCenterOn: row.callCenterOn,
            logisticOn: row.logisticOn,
            amounts,
          });
        }
        setLoadError(null);
        setLoading(false);
      })
      .catch((e: unknown) => {
        setLoadError(e instanceof Error ? e.message : "Could not load this page.");
        setLoading(false);
      });
  }, [profileId, reset]);

  /**
   * A call-center profile collects no payment and holds no stock.
   *
   * DERIVED, not synced by an effect. Deriving makes the rule unconditional:
   * while `call_center` is selected the switches read false and post false,
   * whatever is behind them, and switching back to `full_operation` restores
   * what was there — the values were overridden, never destroyed, which is what
   * "not applicable" should mean. The database says the same thing through
   * `ck_pfees_callcenter`.
   */
  const callCenterOnly = form.values.operation === "call_center";
  const effectivePayment = callCenterOnly ? false : form.values.payment;
  const effectiveInventory = callCenterOnly ? false : form.values.inventory;
  // 117 — a profit exists only when WE collect the COD on a logistic / full
  // operation contract. Elsewhere the switch is hidden; with Payment off it is
  // shown locked on, so the rule is visible instead of silently absent.
  const showDeductCost =
    form.values.operation === "logistic" ||
    form.values.operation === "full_operation";
  const effectiveDeductCost = effectivePayment ? form.values.deductCost : true;

  const allowedGroups = groupsFor(form.values.operation);

  const toggle = (key: string, on: boolean): void => {
    const next = { ...form.values.amounts };
    if (on) next[key] = next[key] ?? "";
    else delete next[key];
    form.setValue("amounts", next);
    // Unticking a line retires its error with it — the row is gone, so a red
    // outline pointing at nothing would outlive the thing it described.
    if (!on) form.setFieldError(feeFieldName(key), null);
  };

  const setAmount = (key: string, value: string): void => {
    form.setValue("amounts", { ...form.values.amounts, [key]: value });
    // `setValue` clears the error for the key it was given — here that is
    // `amounts`, not the per-line slot the message actually lives under.
    form.setFieldError(feeFieldName(key), null);
  };

  const currency =
    countries.find((c) => String(c.id) === form.values.countryId)?.currencyCode ?? "";

  if (loadError) return <ErrorState code={500} description={loadError} />;

  if (loading) {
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {profileId
              ? form.values.name || `Profile #${profileId}`
              : t("act.addProfileFee")}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-body)]">
            {t("page.profileFees")}
          </p>
        </div>
        <Link href="/profile-fees">
          <Button size="sm" variant="outline">
            ← {t("page.profileFees")}
          </Button>
        </Link>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            {...form.field("name")}
            autoFocus
            value={form.values.name}
            onChange={(v) => form.setValue("name", v)}
            maxLength={120}
          />

          <div className="grid grid-cols-2 gap-3">
            <TextField
              {...form.field("idPrefix")}
              value={form.values.idPrefix}
              onChange={(v) => form.setValue("idPrefix", v)}
              maxLength={5}
            />

            <TextField
              {...form.field("idSuffix")}
              value={form.values.idSuffix}
              onChange={(v) => form.setValue("idSuffix", v)}
              maxLength={5}
            />
          </div>

          <SearchSelectField
            {...form.field("countryId")}
            value={form.values.countryId}
            onChange={(v) => form.setValue("countryId", v)}
            placeholder="Choose a country"
            options={countries.map((c) => ({
              value: String(c.id),
              label: `${c.name} (${c.code})`,
            }))}
          />

          <SelectField
            {...form.field("operation")}
            value={form.values.operation}
            onChange={(v) => form.setValue("operation", v as ProfileOperation)}
            options={(
              ["call_center", "logistic", "full_operation", "dropshipping"] as const
            ).map((o) => ({ value: o, label: t(OPERATION_LABEL[o]) }))}
          />

          <div className="flex flex-wrap gap-x-6 gap-y-3 sm:col-span-2">
            <SwitchField
              label={t("cell.payment")}
              value={effectivePayment}
              onChange={(v) => form.setValue("payment", v)}
              disabled={callCenterOnly}
              hint={callCenterOnly ? t("form.lockedByCallCenter") : t("form.paymentHint")}
            />
            {showDeductCost && (
              <SwitchField
                label={t("cell.deductCost")}
                value={effectiveDeductCost}
                onChange={(v) => form.setValue("deductCost", v)}
                disabled={!effectivePayment}
                hint={
                  effectivePayment
                    ? t("form.deductCostHint")
                    : t("form.deductCostNeedsPayment")
                }
              />
            )}
            <SwitchField
              label={t("cell.inventory")}
              value={effectiveInventory}
              onChange={(v) => form.setValue("inventory", v)}
              disabled={callCenterOnly}
              hint={callCenterOnly ? t("form.lockedByCallCenter") : t("form.inventoryHint")}
            />
            {/* 128 — an agency profile is never public. */}
            <SwitchField
              label={t("cell.publicProfile")}
              value={form.values.agencyId ? false : form.values.isPublic}
              onChange={(v) => form.setValue("isPublic", v)}
              disabled={!!form.values.agencyId}
              hint={form.values.agencyId ? "An agency profile is always private." : t("form.visibilityHint")}
            />
          </div>

          {/* 128 — optional owner agency (staff). For that agency's merchants this
              profile REPLACES the public one of the same country + operation. */}
          <div className="sm:col-span-2">
            <SelectField
              {...form.field("agencyId")}
              label="Agency (optional)"
              value={form.values.agencyId}
              onChange={(v) => form.setValue("agencyId", v)}
              options={[{ value: "", label: "— None (a normal profile) —" }, ...agencyOptions.map((a) => ({ value: a.id, label: a.label }))]}
              disabled={!!profileId}
              hint="Replaces the public profile for this agency's merchants. Cannot be changed later."
            />
          </div>

          {/* 098 — the phases a PRIVATE drop-shipping profile runs. Hidden for
              every other profile, so the default form is unchanged. */}
          {form.values.operation === "dropshipping" && !form.values.isPublic && (
            <div className="flex flex-wrap gap-x-6 gap-y-3 sm:col-span-2">
              <SwitchField
                label={t("op.callCenter")}
                value={form.values.callCenterOn}
                onChange={(v) => form.setValue("callCenterOn", v)}
              />
              <SwitchField
                label={t("op.logistic")}
                value={form.values.logisticOn}
                onChange={(v) => form.setValue("logisticOn", v)}
              />
            </div>
          )}
        </div>

        {allowedGroups.map((g) => (
          <FeeGroup
            key={g}
            title={g === "call_center" ? t("form.feesCallCenter") : t("form.feesLogistic")}
            currency={currency}
            options={options.filter((o) => o.group === g)}
            amounts={form.values.amounts}
            errors={form.errors}
            onToggle={toggle}
            onAmount={setAmount}
            t={t}
          />
        ))}

        <div className="mt-5 flex items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Link href="/profile-fees">
            <Button size="sm" variant="outline" disabled={form.busy}>
              {t("common.cancel")}
            </Button>
          </Link>
          <Button size="sm" onClick={() => void form.submit()} disabled={form.busy}>
            {form.busy && <Spinner />}
            {t("common.save")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Operation → its label key. Shared with the list page's column. */
export const OPERATION_LABEL: Record<ProfileOperation, MessageKey> = {
  call_center: "op.callCenter",
  logistic: "op.logistic",
  full_operation: "op.fullOperation",
  dropshipping: "op.dropshipping",
};

/**
 * One checkbox-and-amount block.
 *
 * The amount input is DISABLED, not hidden, while the box is unticked. Hiding
 * it makes rows change height as you work down the list and moves the next
 * checkbox out from under the cursor.
 */
function FeeGroup({
  title,
  currency,
  options,
  amounts,
  errors,
  onToggle,
  onAmount,
  t,
}: {
  title: string;
  currency: string;
  options: FeeOption[];
  amounts: Record<string, string>;
  errors: Partial<Record<string, string>>;
  onToggle: (key: string, on: boolean) => void;
  onAmount: (key: string, value: string) => void;
  t: Translate;
}) {
  return (
    <section className="mt-6">
      <h2 className="text-sm font-semibold text-[var(--text-strong)]">{title}</h2>
      <p className="mb-2 text-[11px] text-[var(--text-muted)]">{t("form.feeGroupHint")}</p>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(220px,320px))] gap-2">
        {options.map((o) => {
          const on = o.key in amounts;
          const err = errors[feeFieldName(o.key)];
          return (
            <li
              key={o.key}
              // The anchor the form scrolls to when THIS line's amount is
              // rejected — on a ten-fee profile the offending row is usually
              // below the fold.
              data-field={feeFieldName(o.key)}
              // Each cell caps at 320px; the grid fits as many as the device's
              // width allows (1–5 per row) and wraps the rest to the next row.
              className="flex max-w-[320px] items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2"
            >
              <input
                type="checkbox"
                id={`fee-${o.key}`}
                checked={on}
                onChange={(e) => onToggle(o.key, e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[var(--color-primary)]"
              />
              <label htmlFor={`fee-${o.key}`} className="min-w-0 flex-1 truncate text-sm text-[var(--text)]">
                {t(o.labelKey as MessageKey)}
              </label>
              <div className="flex shrink-0 items-center gap-1.5">
                <input
                  // `inputMode="decimal"`, NOT `type="number"`: a number input
                  // returns a coerced value and, on some locales, accepts a
                  // comma the API refuses. The literal string the user typed is
                  // what reaches the wire.
                  inputMode="decimal"
                  value={amounts[o.key] ?? ""}
                  disabled={!on}
                  placeholder="0.00"
                  aria-label={`${t(o.labelKey as MessageKey)} — ${t("form.pickAmount")}`}
                  aria-invalid={err ? true : undefined}
                  onChange={(e) => onAmount(o.key, e.target.value)}
                  className={controlClass(Boolean(err), "h-9 w-[65px] max-w-[65px] text-end px-1.5")}
                />
                {currency && (
                  <span className="w-9 text-[11px] text-[var(--text-muted)]">{currency}</span>
                )}
              </div>
              {err && (
                <p role="alert" className="sr-only">
                  {err}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
