"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { SelectField, SwitchField, TextField } from "@/components/form/Field";
import { fieldClass } from "@/components/form/Field";
import { useI18n, type MessageKey, type Translate } from "@/lib/i18n";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import {
  fetchFeeOptions,
  saveProfileFee,
  type FeeOption,
  type ProfileFeeRow,
  type ProfileOperation,
} from "@/lib/api/finance";
import { OPERATION_LABEL } from "./page";

/**
 * Create or edit ONE fee profile.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE OPERATION IS THE FORM'S HINGE
 * ─────────────────────────────────────────────────────────────────────────────
 * It decides which fee groups open (call center / logistics / both) AND whether
 * Payment and Inventory can be touched at all. Changing it mid-edit therefore
 * has to do something honest with what is already filled in: fees belonging to
 * a group the new operation cannot price are DROPPED, visibly, at save time —
 * they are not silently kept in state and posted anyway. The server refuses
 * them too, so a form that kept them would just produce an error nobody can act
 * on.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THE FEE LIST COMES FROM THE SERVER
 * ─────────────────────────────────────────────────────────────────────────────
 * `profileFeeOptions` is the same list that validates the write. A hardcoded
 * copy here means adding a fee in two places and shipping a checkbox the API
 * rejects — see fee-options.ts. New fees appear in this dialog with no frontend
 * change at all.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * AMOUNTS NEVER BECOME NUMBERS
 * ─────────────────────────────────────────────────────────────────────────────
 * Held as strings from the DOM to the wire, exactly like the exchange-rate
 * field in CountryFormDialog. `Number("12.10")` is a double, and a double
 * round-tripped through JSON is 12.099999999999999 — on a value multiplied by
 * order volume.
 */
export function ProfileFeeFormDialog({
  open,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** null = create. */
  initial: ProfileFeeRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  const [options, setOptions] = React.useState<FeeOption[]>([]);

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

  React.useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    setName(initial?.name ?? "");
    setCountryId(initial ? String(initial.countryId) : "");
    setOperation(initial?.operation ?? "call_center");
    setPayment(initial?.payment ?? false);
    setInventory(initial?.inventory ?? false);
    setIsPublic(initial?.public ?? true);
    setAmounts(
      Object.fromEntries((initial?.lines ?? []).map((l) => [l.key, l.amount])),
    );
  }, [open, initial]);

  React.useEffect(() => {
    if (!open) return;
    if (countries.length === 0) {
      const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
      fetchCountries(q)
        .then((p) => setCountries(p.rows))
        .catch(() => setError("Could not load the country list."));
    }
    if (options.length === 0) {
      fetchFeeOptions()
        .then(setOptions)
        .catch(() => setError("Could not load the fee list."));
    }
  }, [open, countries.length, options.length]);

  /**
   * A call-center profile collects no payment and holds no stock.
   *
   * DERIVED, not synced by an effect. An effect that reset the two switches
   * would fight the user's own edits and would still leave a window where the
   * rendered state and the posted state disagree. Deriving makes the rule
   * unconditional: while `call_center` is selected, the switches read false and
   * post false, whatever is behind them. Toggling back to `full_operation`
   * restores what was there before — the values were never destroyed, only
   * overridden, which is what "not applicable" should mean.
   *
   * The database says the same thing (ck_pfees_callcenter) for anything that
   * does not come through this form.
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

  const save = async (): Promise<void> => {
    const country = Number(countryId);
    if (!name.trim()) {
      setError(t("form.profileName"));
      return;
    }
    if (!country) {
      setError("Choose a country.");
      return;
    }

    // Only lines whose group this operation may price. Dropping them here —
    // rather than posting them and reading the server's refusal — is what makes
    // switching operation mid-edit a coherent action rather than a dead end.
    const groupOf = new Map(options.map((o) => [o.key, o.group]));
    const lines = Object.entries(amounts)
      .filter(([key]) => {
        const g = groupOf.get(key);
        return g !== undefined && allowedGroups.includes(g);
      })
      .map(([key, amount]) => ({ key, amount: amount.trim() }));

    const blank = lines.find((l) => !/^\d{1,10}(\.\d{1,4})?$/.test(l.amount));
    if (blank) {
      // Named, not "some field is invalid": the form can show ten amount boxes
      // and "one of them is wrong" is not a message anybody can act on.
      const label = options.find((o) => o.key === blank.key);
      setError(
        `${label ? t(label.labelKey as MessageKey) : blank.key}: ${t("form.pickAmount").toLowerCase()} — e.g. 12.00`,
      );
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await saveProfileFee({
        id: initial?.id,
        name: name.trim(),
        countryId: country,
        operation,
        payment: effectivePayment,
        inventory: effectiveInventory,
        public: isPublic,
        lines,
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.error"));
      setBusy(false);
    }
  };

  const currency =
    countries.find((c) => String(c.id) === countryId)?.currencyCode ?? "";

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={initial ? t("act.edit") : t("act.addProfileFee")}
      description={t("page.profileFees")}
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
          label={t("form.profileName")}
          required
          wide
          autoFocus
          value={name}
          onChange={setName}
          maxLength={120}
          hint={t("form.profileNameHint")}
        />

        <SelectField
          label={t("col.country")}
          required
          value={countryId}
          onChange={setCountryId}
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
          onToggle={toggle}
          onAmount={(key, v) => setAmounts((p) => ({ ...p, [key]: v }))}
          t={t}
        />
      ))}

      {error && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}

/**
 * One checkbox-and-amount block.
 *
 * The amount input is DISABLED, not hidden, while the box is unticked. Hiding
 * it makes the rows change height as you work down the list and moves the next
 * checkbox out from under the cursor — the same reflow problem FieldShell
 * solves for errors.
 */
function FeeGroup({
  title,
  currency,
  options,
  amounts,
  onToggle,
  onAmount,
  t,
}: {
  title: string;
  currency: string;
  options: FeeOption[];
  amounts: Record<string, string>;
  onToggle: (key: string, on: boolean) => void;
  onAmount: (key: string, value: string) => void;
  t: Translate;
}) {
  return (
    <section className="mt-5">
      <h3 className="text-sm font-semibold text-[var(--text-strong)]">{title}</h3>
      <p className="mb-2 text-[11px] text-[var(--text-muted)]">
        {t("form.feeGroupHint")}
      </p>
      <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-md)] border border-[var(--border)]">
        {options.map((o) => {
          const on = o.key in amounts;
          return (
            <li key={o.key} className="flex items-center gap-3 px-3 py-2">
              <input
                type="checkbox"
                id={`fee-${o.key}`}
                checked={on}
                onChange={(e) => onToggle(o.key, e.target.checked)}
                className="h-4 w-4 shrink-0 accent-[var(--color-primary)]"
              />
              <label
                htmlFor={`fee-${o.key}`}
                className="flex-1 text-sm text-[var(--text)]"
              >
                {t(o.labelKey as MessageKey)}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  // `inputMode="decimal"` and NOT `type="number"`: a number
                  // input hands back a coerced value and, on some locales,
                  // accepts a comma the API will reject. The value stays the
                  // literal string the user typed, all the way to the wire.
                  inputMode="decimal"
                  value={amounts[o.key] ?? ""}
                  disabled={!on}
                  placeholder="0.00"
                  aria-label={`${t(o.labelKey as MessageKey)} — ${t("form.pickAmount")}`}
                  onChange={(e) => onAmount(o.key, e.target.value)}
                  className={`${fieldClass} h-9 w-28 text-end`}
                />
                {currency && (
                  <span className="w-9 text-[11px] text-[var(--text-muted)]">
                    {currency}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
