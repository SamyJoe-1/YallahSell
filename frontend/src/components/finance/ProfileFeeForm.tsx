"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import {
  fieldClass,
  FieldShell,
  SearchSelectField,
  SelectField,
  SwitchField,
  TextField,
} from "@/components/form/Field";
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
export function ProfileFeeForm({ profileId }: { profileId?: number }) {
  const { t } = useI18n();
  const router = useAppRouter();

  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  const [options, setOptions] = React.useState<FeeOption[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const [name, setName] = React.useState("");
  const [countryId, setCountryId] = React.useState("");
  const [operation, setOperation] = React.useState<ProfileOperation>("call_center");
  const [payment, setPayment] = React.useState(false);
  const [inventory, setInventory] = React.useState(false);
  const [isPublic, setIsPublic] = React.useState(true);
  /** feeKey → amount string. A key PRESENT here is a ticked box. */
  const [amounts, setAmounts] = React.useState<Record<string, string>>({});

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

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
          setName(row.name);
          setCountryId(String(row.countryId));
          setOperation(row.operation);
          setPayment(row.payment);
          setInventory(row.inventory);
          setIsPublic(row.public);
          setAmounts(Object.fromEntries(row.lines.map((l) => [l.key, l.amount])));
        }
        setLoadError(null);
        setLoading(false);
      })
      .catch((e: unknown) => {
        setLoadError(e instanceof Error ? e.message : "Could not load this page.");
        setLoading(false);
      });
  }, [profileId]);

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
  const callCenterOnly = operation === "call_center";
  const effectivePayment = callCenterOnly ? false : payment;
  const effectiveInventory = callCenterOnly ? false : inventory;

  const allowedGroups: Array<"call_center" | "logistic"> =
    operation === "full_operation"
      ? ["call_center", "logistic"]
      : [operation as "call_center" | "logistic"];

  const toggle = (key: string, on: boolean): void => {
    setAmounts((prev) => {
      const next = { ...prev };
      if (on) next[key] = prev[key] ?? "";
      else delete next[key];
      return next;
    });
  };

  const currency =
    countries.find((c) => String(c.id) === countryId)?.currencyCode ?? "";

  const save = async (): Promise<void> => {
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = "Name this profile — it is what operators pick it by.";
    if (!countryId) errs.countryId = "Pick the country this price list applies to.";

    // Only lines whose group this operation may price. Dropped here rather than
    // posted and refused, so switching operation mid-edit stays coherent.
    const groupOf = new Map(options.map((o) => [o.key, o.group]));
    const lines = Object.entries(amounts)
      .filter(([key]) => {
        const g = groupOf.get(key);
        return g !== undefined && allowedGroups.includes(g);
      })
      .map(([key, amount]) => ({ key, amount: amount.trim() }));

    // Named per fee, not "a field is invalid": this form can show ten amount
    // boxes and "one of them is wrong" is not something anybody can act on.
    for (const l of lines) {
      if (!/^\d{1,10}(\.\d{1,4})?$/.test(l.amount)) {
        errs[`fee:${l.key}`] = "Use a number like 12.00";
      }
    }

    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) {
      setError("Some fields need attention — see the messages above.");
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await saveProfileFee({
        id: profileId ? String(profileId) : undefined,
        name: name.trim(),
        countryId: Number(countryId),
        operation,
        payment: effectivePayment,
        inventory: effectiveInventory,
        public: isPublic,
        lines,
      });
      router.push("/profile-fees");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.error"));
      setBusy(false);
    }
  };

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
            {profileId ? name || `Profile #${profileId}` : t("act.addProfileFee")}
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
            label={t("form.profileName")}
            required
            wide
            autoFocus
            value={name}
            onChange={setName}
            maxLength={120}
            error={fieldErrors.name}
            hint={t("form.profileNameHint")}
          />

          <SearchSelectField
            label={t("col.country")}
            required
            value={countryId}
            onChange={setCountryId}
            error={fieldErrors.countryId}
            placeholder="Choose a country"
            options={countries.map((c) => ({
              value: String(c.id),
              label: `${c.name} (${c.code})`,
            }))}
          />

          <SelectField
            label={t("col.operation")}
            required
            value={operation}
            onChange={(v) => setOperation(v as ProfileOperation)}
            options={(["call_center", "logistic", "full_operation"] as const).map(
              (o) => ({ value: o, label: t(OPERATION_LABEL[o]) }),
            )}
          />

          <SwitchField
            label={t("cell.payment")}
            value={effectivePayment}
            onChange={setPayment}
            disabled={callCenterOnly}
            hint={callCenterOnly ? t("form.lockedByCallCenter") : t("form.paymentHint")}
          />
          <SwitchField
            label={t("cell.inventory")}
            value={effectiveInventory}
            onChange={setInventory}
            disabled={callCenterOnly}
            hint={callCenterOnly ? t("form.lockedByCallCenter") : t("form.inventoryHint")}
          />

          <SwitchField
            label={t("cell.publicProfile")}
            wide
            value={isPublic}
            onChange={setIsPublic}
            hint={t("form.visibilityHint")}
          />
        </div>

        {allowedGroups.map((g) => (
          <FeeGroup
            key={g}
            title={g === "call_center" ? t("form.feesCallCenter") : t("form.feesLogistic")}
            currency={currency}
            options={options.filter((o) => o.group === g)}
            amounts={amounts}
            errors={fieldErrors}
            onToggle={toggle}
            onAmount={(key, v) => setAmounts((p) => ({ ...p, [key]: v }))}
            t={t}
          />
        ))}

        {error && (
          <p className="mt-4 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
            {error}
          </p>
        )}

        <div className="mt-5 flex items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
          <Link href="/profile-fees">
            <Button size="sm" variant="outline" disabled={busy}>
              {t("common.cancel")}
            </Button>
          </Link>
          <Button size="sm" onClick={() => void save()} disabled={busy}>
            {busy && <Spinner />}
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
  errors: Record<string, string>;
  onToggle: (key: string, on: boolean) => void;
  onAmount: (key: string, value: string) => void;
  t: Translate;
}) {
  return (
    <section className="mt-6">
      <h2 className="text-sm font-semibold text-[var(--text-strong)]">{title}</h2>
      <p className="mb-2 text-[11px] text-[var(--text-muted)]">{t("form.feeGroupHint")}</p>
      <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
        {options.map((o) => {
          const on = o.key in amounts;
          const err = errors[`fee:${o.key}`];
          return (
            <li key={o.key} className="flex flex-wrap items-center gap-3 px-3 py-2">
              <input
                type="checkbox"
                id={`fee-${o.key}`}
                checked={on}
                onChange={(e) => onToggle(o.key, e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[var(--color-primary)]"
              />
              <label htmlFor={`fee-${o.key}`} className="flex-1 text-sm text-[var(--text)]">
                {t(o.labelKey as MessageKey)}
              </label>
              <div className="flex items-center gap-1.5">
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
                  className={`${fieldClass} h-9 w-28 text-end`}
                />
                {currency && (
                  <span className="w-9 text-[11px] text-[var(--text-muted)]">{currency}</span>
                )}
              </div>
              {err && <p className="w-full text-xs text-danger">{err}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
