"use client";

import * as React from "react";
import { fetchOrderMarketers } from "@/lib/api/orders";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { SearchSelectField } from "@/components/form/Field";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchUsers } from "@/lib/api/admin";
import { WORLD_DIAL_CODES } from "@/lib/world-dial-codes";
import {
  fetchBankAccountOptions,
  saveBankAccount,
  type BankAccountRow,
} from "@/lib/api/invoices";
import { useI18n } from "@/lib/i18n";

/** The standard details, mirrored from the backend's BANK_REQUIRED_KEYS. */
const DEFAULT_KEYS = [
  "Account number",
  "IBAN",
  "Phone",
  "First name",
  "Second name",
  "Third name",
  "Fourth name",
];

/** Arabic names of the standard details; the saved key stays English. */
const AR_KEYS: Record<string, string> = {
  "Account number": "رقم الحساب",
  IBAN: "الآيبان",
  Phone: "الهاتف",
  "First name": "الاسم الأول",
  "Second name": "الاسم الثاني",
  "Third name": "الاسم الثالث",
  "Fourth name": "الاسم الرابع",
};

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
  scope: "admin" | "self" | "agency";
  row: BankAccountRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { locale } = useI18n();
  const isEdit = row !== null;
  // Staff edit and remove any detail; everyone else must fill the standard ones.
  const locked = scope !== "admin";
  const [merchants, setMerchants] = React.useState<
    { id: string; label: string }[]
  >([]);

  const [userId, setUserId] = React.useState("");
  const [bankName, setBankName] = React.useState("");
  const [fields, setFields] = React.useState<DraftField[]>([]);
  const nextId = React.useRef(0);
  const [holderName, setHolderName] = React.useState("");
  const [countryCode, setCountryCode] = React.useState("");
  const [isPrimary, setIsPrimary] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (scope === "agency") {
      // 127 — the agency's own scoped picker (its merchants + itself).
      fetchOrderMarketers("", 200)
        .then((r) => setMerchants(r.map((m) => ({ id: m.id, label: m.label }))))
        .catch(() => setMerchants([]));
      return;
    }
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
        q.append("roleKeys", "agency");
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
      // Add AND edit always offer the default rows; a missing one comes empty,
      // after the saved ones so the headline detail doesn't change.
      const saved = row?.fields ?? [];
      const missing = DEFAULT_KEYS
        .filter((k) => !saved.some((x) => x.key.toLowerCase() === k.toLowerCase()))
        .map((key) => ({ key, value: "" }));
      setFields(
        [...saved, ...missing].map((x) => {
          const key = x.key.trim().toLowerCase();
          return {
            ...x,
            id: nextId.current++,
            standard: DEFAULT_KEYS.some((k) => k.toLowerCase() === key),
          };
        }),
      );
      setHolderName(row?.holderName ?? "");
      setCountryCode(row?.countryCode ?? "");
      setIsPrimary(row?.isPrimary ?? false);
      setBusy(false);
    });
  }, [open, row]);

  // A merchant with no account yet: this one is primary, no choice (the server
  // promotes a first account anyway). `noneFor` = the owner known to have none.
  const owner = scope === "self" ? "self" : userId;
  const [noneFor, setNoneFor] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open || isEdit || !owner || scope === "agency") return;
    let off = false;
    fetchBankAccountOptions(scope === "self" ? null : owner)
      .then((o) => {
        if (!off) setNoneFor(o.length === 0 ? owner : null);
      })
      .catch(() => {
        if (!off) setNoneFor(null);
      });
    return () => {
      off = true;
      setNoneFor(null);
    };
  }, [open, isEdit, owner, scope]);
  const forcePrimary = !isEdit && noneFor === owner;

  // A row left without a value is not saved, so an unused one never blocks staff.
  const filled = fields.filter((f) => f.value.trim());

  const error =
    scope !== "self" && !isEdit && !userId
      ? "Pick the merchant this account belongs to."
      : bankName.trim() === ""
        ? "Bank name is required."
        : locked && fields.some((f) => f.standard && !f.value.trim())
          ? "Fill in every account detail."
          : filled.length === 0
          ? "Add at least one account detail."
          : filled.some((f) => !f.key.trim())
            ? "Every detail needs a name."
            : null;

  async function save(): Promise<void> {
    if (error) return;
    setBusy(true);
    try {
      await saveBankAccount({
        ...(row ? { id: row.id } : {}),
        // Sent on edit too: the staff door requires the owner (it can't change).
        ...(scope !== "self" ? { userId } : {}),
        bankName: bankName.trim(),
        fields: filled.map((f) => ({ key: f.key.trim(), value: f.value.trim() })),
        holderName: holderName.trim() || null,
        countryCode: countryCode || null,
        isPrimary: forcePrimary || isPrimary,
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
        {scope !== "self" && (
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
        <Text label="Holder name" value={holderName} onChange={setHolderName} />
        <SearchSelectField
          label="Country"
          name="countryCode"
          value={countryCode}
          onChange={setCountryCode}
          options={WORLD_DIAL_CODES.map((c) => ({
            value: c.code,
            label: locale === "ar" ? c.nameAr : c.nameEn,
          }))}
          placeholder="—"
        />

        <FieldsEditor
          fields={fields}
          locked={locked}
          onChange={setFields}
          onAdd={() =>
            setFields([
              ...fields,
              { id: nextId.current++, key: "", value: "", standard: false },
            ])
          }
        />

        {scope !== "agency" && (
        <label className="flex items-center gap-2 sm:col-span-2 text-sm">
          <input
            type="checkbox"
            checked={forcePrimary || isPrimary}
            disabled={forcePrimary}
            onChange={(e) => setIsPrimary(e.target.checked)}
            className="h-4 w-4 accent-[var(--color-primary)]"
          />
          Set as primary
        </label>
        )}
      </div>

      {error && (
        <p className="mt-3 text-xs text-[var(--color-danger)]">{error}</p>
      )}
    </Modal>
  );
}

type DraftField = {
  id: number;
  key: string;
  value: string;
  standard: boolean;
};

const INPUT =
  "h-9 min-w-0 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-[var(--color-primary)]";
const ROW_BTN =
  "h-9 w-8 shrink-0 rounded-[var(--radius-md)] border border-[var(--border)] text-sm disabled:opacity-30";

/**
 * 133 — key/value details: add, edit, reorder, remove. When `locked`, the
 * standard ones are required, keep their name and can't be removed.
 */
function FieldsEditor({
  fields,
  locked,
  onChange,
  onAdd,
}: {
  fields: DraftField[];
  locked: boolean;
  onChange: (next: DraftField[]) => void;
  onAdd: () => void;
}) {
  const { locale } = useI18n();
  const shown = (key: string) => (locale === "ar" ? (AR_KEYS[key] ?? key) : key);
  const patch = (i: number, p: Partial<DraftField>) =>
    onChange(fields.map((f, n) => (n === i ? { ...f, ...p } : f)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...fields];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };

  return (
    <div className="space-y-2 sm:col-span-2">
      <div className="text-xs font-medium text-[var(--text-heading)]">
        Account details *
      </div>
      {fields.map((f, i) => {
        const fixed = locked && f.standard;
        return (
          <div
            key={f.id}
            className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap"
          >
            {fixed ? (
              <span className="w-full text-sm sm:w-2/5">
                {shown(f.key)} *
              </span>
            ) : (
              <input
                aria-label={`Detail ${i + 1} name`}
                placeholder="Name (e.g. IBAN)"
                maxLength={80}
                dir="auto"
                value={shown(f.key)}
                onChange={(e) => patch(i, { key: e.target.value })}
                className={`${INPUT} w-full sm:w-2/5`}
              />
            )}
            <input
              aria-label={fixed ? shown(f.key) : `Detail ${i + 1} value`}
              aria-required={fixed}
              placeholder="Value"
              maxLength={500}
              dir="auto"
              value={f.value}
              onChange={(e) => patch(i, { value: e.target.value })}
              className={`${INPUT} flex-1`}
            />
            <div className="flex gap-1">
              <button type="button" className={ROW_BTN} aria-label={`Move detail ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button type="button" className={ROW_BTN} aria-label={`Move detail ${i + 1} down`} disabled={i === fields.length - 1} onClick={() => move(i, 1)}>
                ↓
              </button>
              {!fixed && (
                <button
                  type="button"
                  className={`${ROW_BTN} text-[var(--color-danger)]`}
                  aria-label={`Remove detail ${i + 1}`}
                  disabled={fields.length === 1}
                  onClick={() => onChange(fields.filter((_, n) => n !== i))}
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        );
      })}
      <Button
        variant="ghost"
        onClick={onAdd}
        disabled={fields.length >= 100}
      >
        + Add detail
      </Button>
    </div>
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
