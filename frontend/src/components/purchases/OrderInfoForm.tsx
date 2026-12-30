"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { fetchCities } from "@/lib/api/geo";
import type { OrderInfoInput, PurchaseOrderRow, PurchaseTransport } from "@/lib/api/purchases";
import { FieldShell, SelectField, TextField, controlClass } from "@/components/form/Field";
import { Icon } from "@/components/shell/icons";
import { DatePicker } from "@/components/ui/DatePicker";
import { Select } from "@/components/ui/Select";
import { DEFAULT_CURRENCY, useCountryName, usePurchaseOptions } from "./ui";

export interface OrderInfo {
  supplierId: number | null;
  currencyCode: string;
  fromCountryId: number | null;
  fromCity: string;
  toCountryId: number | null;
  transport: PurchaseTransport | "";
  deadline: string;
  note: string;
  codes: string[];
  /** A code still being typed. It blocks saving, so it is never lost without a word. */
  codeDraft: string;
}

export const emptyInfo = (): OrderInfo => ({
  supplierId: null,
  currencyCode: DEFAULT_CURRENCY,
  fromCountryId: null,
  fromCity: "",
  toCountryId: null,
  transport: "",
  deadline: "",
  note: "",
  codes: [],
  codeDraft: "",
});
export const infoOf = (o: PurchaseOrderRow): OrderInfo => ({
  supplierId: o.supplierId,
  currencyCode: o.currencyCode,
  fromCountryId: o.fromCountryId,
  fromCity: o.fromCity ?? "",
  toCountryId: o.toCountryId,
  transport: o.transport ?? "",
  deadline: o.deadline ?? "",
  note: o.note ?? "",
  codes: o.codes,
  codeDraft: "",
});
export const toInput = (i: OrderInfo): OrderInfoInput => ({
  supplierId: i.supplierId,
  currencyCode: i.currencyCode,
  fromCountryId: i.fromCountryId,
  fromCity: i.fromCity.trim() || null,
  toCountryId: i.toCountryId,
  transport: i.transport || null,
  deadline: i.deadline || null,
  note: i.note.trim() || null,
  codes: i.codes,
});

/** The order's own fields, on the create page and on the edit page. */
export function OrderInfoForm({
  value,
  onChange,
  disabled,
  moneyLocked,
  paid,
  narrow,
  supplierName,
}: {
  value: OrderInfo;
  onChange: (next: OrderInfo) => void;
  disabled?: boolean;
  /** From Processing on: the supplier and the currency are locked with the money. */
  moneyLocked?: boolean;
  /** Payments exist: the supplier stays. */
  paid?: boolean;
  narrow?: boolean;
  /** Shown when the supplier is archived and so missing from the list. */
  supplierName?: string | null;
}) {
  const { t } = useI18n();
  const nameOf = useCountryName();
  const { suppliers, countries, currencies } = usePurchaseOptions();
  const put = (patch: Partial<OrderInfo>): void => onChange({ ...value, ...patch });

  const supplierOptions = suppliers.map((s) => ({ value: String(s.id), label: s.name }));
  const supplier =
    supplierOptions.find((o) => o.value === String(value.supplierId)) ??
    (value.supplierId ? { value: String(value.supplierId), label: supplierName ?? `#${value.supplierId}` } : null);
  const countryOptions = countries.map((c) => ({ value: String(c.id), label: nameOf(c) }));
  const country = (id: number | null): { value: string; label: string } | null =>
    countryOptions.find((o) => o.value === String(id)) ?? null;

  return (
    <div className={narrow ? "grid gap-4 sm:grid-cols-2" : "grid gap-4 sm:grid-cols-2 md:grid-cols-3"}>
      <FieldShell label={t("pur.supplier")} group>
        <Select
          aria-label={t("pur.supplier")}
          isClearable
          isDisabled={disabled || moneyLocked || paid}
          options={supplierOptions}
          value={supplier}
          placeholder={t("pur.none")}
          onChange={(o) => {
            const s = suppliers.find((x) => String(x.id) === o?.value);
            put({ supplierId: s?.id ?? null, ...(s ? { currencyCode: s.currencyCode } : {}) });
          }}
        />
      </FieldShell>
      <SelectField
        label={t("pur.currency")}
        value={value.currencyCode}
        disabled={disabled || moneyLocked}
        onChange={(currencyCode) => put({ currencyCode })}
        options={(currencies.includes(value.currencyCode) ? currencies : [value.currencyCode, ...currencies]).map((c) => ({ value: c, label: c }))}
      />
      <SelectField
        label={t("pur.transport")}
        value={value.transport}
        disabled={disabled}
        onChange={(v) => put({ transport: v as PurchaseTransport | "" })}
        options={[{ value: "", label: t("pur.none") }, ...(["air", "sea", "land"] as const).map((v) => ({ value: v, label: t(`pur.transport.${v}`) }))]}
      />
      <FieldShell label={t("pur.fromCountry")} group>
        <Select aria-label={t("pur.fromCountry")} isClearable isDisabled={disabled} options={countryOptions} value={country(value.fromCountryId)} placeholder={t("pur.none")} onChange={(o) => put({ fromCountryId: o ? Number(o.value) : null, fromCity: "" })} />
      </FieldShell>
      <FieldShell label={t("pur.city")} group>
        <CitySelect key={value.fromCountryId ?? 0} countryId={value.fromCountryId} value={value.fromCity} disabled={disabled} onChange={(fromCity) => put({ fromCity })} />
      </FieldShell>
      <FieldShell label={t("pur.toCountry")} group>
        <Select aria-label={t("pur.toCountry")} isClearable isDisabled={disabled} options={countryOptions} value={country(value.toCountryId)} placeholder={t("pur.none")} onChange={(o) => put({ toCountryId: o ? Number(o.value) : null })} />
      </FieldShell>
      <FieldShell label={t("pur.deadline")} group>
        <DatePicker aria-label={t("pur.deadline")} value={value.deadline || undefined} disabled={disabled} onChange={(d) => put({ deadline: d ?? "" })} />
      </FieldShell>
      <FieldShell label={t("pur.codes")} group>
        <CodesInput value={value.codes} draft={value.codeDraft} disabled={disabled} onChange={(codes, codeDraft) => put({ codes, codeDraft })} />
      </FieldShell>
      <TextField label={t("pur.note")} value={value.note} disabled={disabled} maxLength={1000} onChange={(note) => put({ note })} />
    </div>
  );
}

/** The sourcing country's cities. The order stores the English name. */
function CitySelect({ countryId, value, onChange, disabled }: { countryId: number | null; value: string; onChange: (city: string) => void; disabled?: boolean }) {
  const { t, locale } = useI18n();
  const [cities, setCities] = React.useState<Array<{ value: string; label: string }>>([]);
  React.useEffect(() => {
    let alive = true;
    if (countryId) {
      fetchCities(countryId)
        .then((list) => alive && setCities(list.map((c) => ({ value: c.nameEn, label: (locale === "ar" && c.nameAr) || c.nameEn }))))
        .catch(() => undefined);
    }
    return () => {
      alive = false;
    };
  }, [countryId, locale]);
  return (
    <Select
      aria-label={t("pur.city")}
      isClearable
      isDisabled={disabled || !countryId}
      options={cities}
      // A city typed before the list existed still shows.
      value={value ? (cities.find((c) => c.value === value) ?? { value, label: value }) : null}
      placeholder={t("pur.none")}
      onChange={(o) => onChange(o?.value ?? "")}
    />
  );
}

/** Five digits make a chip by themselves; no button to press. */
function CodesInput({ value, draft, onChange, disabled }: { value: string[]; draft: string; onChange: (codes: string[], draft: string) => void; disabled?: boolean }) {
  const { t } = useI18n();
  return (
    <div className={controlClass(false, "flex h-auto min-h-11 flex-wrap items-center gap-1.5 py-1.5")}>
      {value.map((c) => (
        <span key={c} className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold tabular-nums">
          {c}
          {!disabled && (
            <button type="button" aria-label={`${t("common.remove")} ${c}`} onClick={() => onChange(value.filter((x) => x !== c), draft)} className="hover:text-danger">
              <Icon name="x" size={11} strokeWidth={2.5} />
            </button>
          )}
        </span>
      ))}
      {value.length < 5 && !disabled && (
        <input
          inputMode="numeric"
          aria-label={t("pur.codes")}
          value={draft}
          placeholder="12345"
          onChange={(e) => {
            // Several codes can be pasted at once: "12345, 54321".
            const parts = e.target.value.split(/\D+/);
            const full = parts.flatMap((p) => p.match(/\d{5}/g) ?? []);
            const rest = parts.map((p) => p.slice(p.length - (p.length % 5))).filter(Boolean);
            onChange([...new Set([...value, ...full])].slice(0, 5), rest.at(-1) ?? "");
          }}
          className="h-7 w-20 bg-transparent text-sm tabular-nums outline-none"
        />
      )}
    </div>
  );
}
