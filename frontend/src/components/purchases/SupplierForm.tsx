"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { toAbsolute } from "@/lib/api/media";
import { GraphQLError } from "@/lib/graphql";
import { notify, popup } from "@/lib/notify";
import { CountryFlag } from "@/lib/flag";
import { cn } from "@/lib/cn";
import { savePurchaseSupplier, uploadPurchaseFile, type PurchaseSupplier } from "@/lib/api/purchases";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { FieldShell, SelectField, TextField } from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { Icon } from "@/components/shell/icons";
import { Button } from "@/components/ui/Button";
import { DEFAULT_CURRENCY, keepEnter, refreshPurchaseOptions, useCan, useCountryName, usePurchaseOptions, useRun } from "./ui";

export const BANK = [
  ["bankName", 120],
  ["accountName", 160],
  ["accountNumber", 64],
  ["swift", 20],
  ["iban", 50],
] as const;

// The logo must be an uploaded file, so there is no paste-a-link mode.
const keepDrop = (): void => undefined;

/** Create and edit. A hidden phone, email or bank detail shows as ****** and is never sent back. */
export function SupplierForm({ supplier, onSaved }: { supplier?: PurchaseSupplier; onSaved?: (s: PurchaseSupplier) => void }) {
  const { t } = useI18n();
  const can = useCan();
  const router = useAppRouter();
  const nameOf = useCountryName();
  const { countries, currencies } = usePurchaseOptions();
  const { busy, run } = useRun();
  const [uploading, setUploading] = React.useState(false);
  const contact = can("purchases.suppliers.contact");

  const [name, setName] = React.useState(supplier?.name ?? "");
  const [phone, setPhone] = React.useState(supplier?.phone ?? "");
  const [email, setEmail] = React.useState(supplier?.email ?? "");
  const [bank, setBank] = React.useState(() => Object.fromEntries(BANK.map(([k]) => [k, supplier?.bank[k] ?? ""])) as Record<(typeof BANK)[number][0], string>);
  const [logo, setLogo] = React.useState<string | null>(supplier?.logo ?? null);
  const [currency, setCurrency] = React.useState(supplier?.currencyCode ?? DEFAULT_CURRENCY);
  const [countryIds, setCountryIds] = React.useState<number[]>(supplier?.countries.map((c) => c.id) ?? []);
  const [countryQuery, setCountryQuery] = React.useState("");
  const [tried, setTried] = React.useState(false);

  const errors = {
    name: name.trim() === "" ? t("pur.required") : null,
    phone: contact && phone.trim() !== "" && !/^\+?[0-9][0-9 ()-]{4,30}$/.test(phone.trim()) ? t("pur.badPhone") : null,
    email: contact && email.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) ? t("pur.badEmail") : null,
  };

  const sendLogo = React.useCallback(async (file: File): Promise<string> => {
    setUploading(true);
    try {
      return await uploadPurchaseFile(file);
    } finally {
      setUploading(false);
    }
  }, []);

  const save = (sameName = false): void => {
    setTried(true);
    const first = Object.values(errors).find(Boolean);
    if (first) {
      notify.error(first);
      return;
    }
    const send = (): Promise<PurchaseSupplier> =>
      savePurchaseSupplier({
        sameName,
        id: supplier?.id,
        name: name.trim(),
        phone: contact ? phone.trim() || null : null,
        email: contact ? email.trim() || null : null,
        logo,
        currencyCode: currency,
        ...(contact
          ? {
              bank: {
                bankName: bank.bankName.trim() || null,
                accountName: bank.accountName.trim() || null,
                accountNumber: bank.accountNumber.trim() || null,
                swift: bank.swift.trim() || null,
                iban: bank.iban.trim() || null,
              },
            }
          : {}),
        countryIds,
      });
    const ask = { yes: false };
    void run(async () => {
      let saved: PurchaseSupplier;
      try {
        saved = await send();
      } catch (e) {
        if (!(e instanceof GraphQLError) || (e.details as { rule?: unknown } | undefined)?.rule !== "same_name") throw e;
        ask.yes = true;
        return;
      }
      refreshPurchaseOptions();
      notify.success(t("pur.saved"));
      if (onSaved) onSaved(saved);
      else router.push("/order-purchases/suppliers");
    }).then(async () => {
      if (!ask.yes) return;
      if (await popup.confirm({ type: "warning", title: t("pur.sameName"), message: name.trim(), confirmText: t("pur.saveAnyway"), cancelText: t("common.cancel") })) save(true);
    });
  };

  const q = countryQuery.trim().toLowerCase();
  const shown = countries.filter((c) => !q || `${c.nameEn} ${c.nameAr} ${c.code}`.toLowerCase().includes(q));
  const show = (e: string | null): string | null => (tried ? e : null);

  return (
    <form
      noValidate
      onKeyDown={keepEnter}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("col.name")} required value={name} onChange={setName} maxLength={160} error={show(errors.name)} invalid={tried && !!errors.name} />
        <SelectField
          label={t("pur.currency")}
          required
          value={currency}
          onChange={setCurrency}
          options={(currencies.includes(currency) ? currencies : [currency, ...currencies]).map((c) => ({ value: c, label: c }))}
        />
        <TextField label={t("pur.phone")} mode="tel" value={phone} onChange={setPhone} maxLength={32} disabled={!contact} error={show(errors.phone)} invalid={tried && !!errors.phone} />
        <TextField label={t("pur.email")} mode="email" value={email} onChange={setEmail} maxLength={190} disabled={!contact} error={show(errors.email)} invalid={tried && !!errors.email} />
        {BANK.map(([k, max]) => (
          <TextField key={k} label={t(`pur.${k}`)} value={bank[k]} onChange={(v) => setBank((b) => ({ ...b, [k]: v }))} maxLength={max} disabled={!contact} />
        ))}
        <FieldShell label={t("pur.countries")} wide group>
          <div className="rounded-[var(--radius-md)] border border-[var(--border)] p-2.5">
            <input
              value={countryQuery}
              onChange={(e) => setCountryQuery(e.target.value)}
              placeholder={t("pur.search")}
              aria-label={`${t("pur.search")} ${t("pur.countries")}`}
              className="mb-2 h-9 w-full rounded-[var(--radius-sm)] bg-[var(--surface-muted)] px-3 text-sm outline-none focus:ring-2 focus:ring-[var(--ring)]/30"
            />
            <div className="flex max-h-44 flex-wrap gap-1.5 cs-scroll-thin overflow-y-auto">
              {shown.map((c) => {
                const on = countryIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => setCountryIds((ids) => (on ? ids.filter((x) => x !== c.id) : [...ids, c.id]))}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                      on
                        ? "border-primary-500 bg-primary-500/10 text-primary-600 dark:text-primary-300"
                        : "border-[var(--border)] text-[var(--text-body)] hover:bg-[var(--surface-muted)]",
                    )}
                  >
                    <CountryFlag code={c.code} size={14} />
                    {nameOf(c)}
                    {on && (
                      <span aria-hidden="true" className="grid h-3.5 w-3.5 place-items-center rounded-full bg-success text-white">
                        <Icon name="check" size={9} strokeWidth={3.5} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </FieldShell>
        {/* The value stays empty so the box is always a drop target; the logo takes the icon's place. */}
        <MediaInput
          label={t("pur.logo")}
          wide
          value=""
          accept="image/jpeg,image/png,image/webp"
          mode="drop"
          onModeChange={keepDrop}
          upload={sendLogo}
          onChange={(url) => url && setLogo(url)}
          icon={
            logo ? (
              <span className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={toAbsolute(logo)} alt={name} className="h-[72px] w-[72px] rounded-full border border-[var(--border)] object-cover" />
                <button
                  type="button"
                  title={t("common.remove")}
                  aria-label={t("common.remove")}
                  // The box around it opens the file picker.
                  onClick={(e) => {
                    e.stopPropagation();
                    setLogo(null);
                  }}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="absolute -end-1 -top-1 grid h-6 w-6 place-items-center rounded-full bg-danger text-xs text-white"
                >
                  ✕
                </button>
              </span>
            ) : undefined
          }
        />
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.push("/order-purchases/suppliers")}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" loading={busy} disabled={uploading}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
