"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { SearchSelectField } from "@/components/form/Field";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchUsers } from "@/lib/api/admin";
import { fetchAllCountryPicks, type CountryPick } from "@/lib/api/geo";
import { saveBankAccount, type BankAccountRow } from "@/lib/api/invoices";
import { useI18n } from "@/lib/i18n";

/**
 * Add / edit a bank account (046).
 *
 * `scope="admin"` shows the merchant picker (required on create, locked on
 * edit — a moved account is a new account). `scope="self"` omits it entirely;
 * the server forces the owner to the caller.
 */
export function BankAccountModal({
  open,
  scope,
  row,
  onClose,
  onDone,
}: {
  open: boolean;
  scope: "admin" | "self";
  row: BankAccountRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { locale } = useI18n();
  const isEdit = row !== null;
  const [merchants, setMerchants] = React.useState<
    { id: string; label: string }[]
  >([]);
  const [countries, setCountries] = React.useState<CountryPick[]>([]);

  const [userId, setUserId] = React.useState("");
  const [bankName, setBankName] = React.useState("");
  const [accountNumber, setAccountNumber] = React.useState("");
  const [holderName, setHolderName] = React.useState("");
  const [countryId, setCountryId] = React.useState("");
  const [isPrimary, setIsPrimary] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    // A bank account's country has nothing to do with which markets we ship
    // to, so this deliberately uses `allCountries` (every country, active
    // market or not) rather than `fetchCountryPicks` (active markets only).
    // Same auth-only bar — NOT `adminCountries`, which is
    // `@Permissions('countries.view')` and renders empty for a merchant
    // opening this from their own dashboard.
    fetchAllCountryPicks()
      .then(setCountries)
      .catch(() => setCountries([]));
  }, []);

  React.useEffect(() => {
    if (scope !== "admin") return;
    // 200 is the server's `perPage` ceiling (AdminListArgs) — asking for more
    // is a validation error, which the catch below turned into a silently
    // empty dropdown. Page through instead; MAX_PAGES bounds a runaway loop.
    const PER_PAGE = 200;
    const MAX_PAGES = 25;
    let cancelled = false;
    (async () => {
      const rows: { id: string; label: string }[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const q = new URLSearchParams({ page: String(page), perPage: String(PER_PAGE), date: "all" });
        q.append("roleKeys", "merchant");
        const p = await fetchUsers(q);
        for (const u of p.rows) {
          rows.push({
            id: u.id,
            label: `#${u.id} ${u.username}${
              u.firstName ? ` — ${u.firstName} ${u.lastName ?? ""}` : ""
            }`.trim(),
          });
        }
        if (p.rows.length < PER_PAGE) break;
      }
      if (!cancelled) setMerchants(rows);
    })().catch(() => {
      if (!cancelled) setMerchants([]);
    });
    return () => {
      cancelled = true;
    };
  }, [scope]);

  React.useEffect(() => {
    if (!open) return;
    // Microtask defer — the lint rule forbids a synchronous setState in an
    // effect body; same idiom as the other dialogs in this app.
    Promise.resolve().then(() => {
      setUserId(row?.userId ?? "");
      setBankName(row?.bankName ?? "");
      setAccountNumber(row?.accountNumber ?? "");
      setHolderName(row?.holderName ?? "");
      setCountryId(row?.countryId != null ? String(row.countryId) : "");
      setIsPrimary(row?.isPrimary ?? false);
      setBusy(false);
    });
  }, [open, row]);

  const error =
    scope === "admin" && !isEdit && !userId
      ? "Pick the merchant this account belongs to."
      : bankName.trim() === ""
        ? "Bank name is required."
        : accountNumber.trim() === ""
          ? "Account number is required."
          : null;

  async function save(): Promise<void> {
    if (error) return;
    setBusy(true);
    try {
      await saveBankAccount({
        ...(row ? { id: row.id } : {}),
        ...(scope === "admin" && !isEdit ? { userId } : {}),
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        holderName: holderName.trim() || null,
        countryId: countryId ? Number(countryId) : null,
        isPrimary,
      });
      notify.success(isEdit ? "Account updated." : "Account added.");
      onDone();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="md"
      title={isEdit ? "Edit bank account" : "Add bank account"}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            onClick={() => void save()}
            loading={busy}
            disabled={error !== null}
          >
            Save
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {scope === "admin" && (
          <div className="sm:col-span-2">
            <SearchSelectField
              label="Merchant *"
              name="userId"
              value={userId}
              onChange={setUserId}
              options={merchants.map((m) => ({ value: m.id, label: m.label }))}
              placeholder="Choose merchant"
              disabled={isEdit}
            />
          </div>
        )}

        <Text label="Bank name *" value={bankName} onChange={setBankName} />
        <Text
          label="Account number *"
          value={accountNumber}
          onChange={setAccountNumber}
        />
        <Text label="Holder name" value={holderName} onChange={setHolderName} />
        <SearchSelectField
          label="Country"
          name="countryId"
          value={countryId}
          onChange={setCountryId}
          options={countries.map((c) => ({
            value: String(c.id),
            label: locale === "ar" ? c.nameAr : c.nameEn,
          }))}
          placeholder="—"
        />

        <label className="flex items-center gap-2 sm:col-span-2 text-sm">
          <input
            type="checkbox"
            checked={isPrimary}
            onChange={(e) => setIsPrimary(e.target.checked)}
            className="h-4 w-4 accent-[var(--color-primary)]"
          />
          Set as the primary account (payments are recorded against it)
        </label>
      </div>

      {error && (
        <p className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>
      )}
    </Modal>
  );
}

function Text({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-medium text-[var(--text-heading)]">
        {label}
      </label>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-[var(--color-primary)]"
      />
    </div>
  );
}
