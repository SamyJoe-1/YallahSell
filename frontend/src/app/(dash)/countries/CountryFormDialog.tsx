"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { LocalizedField, NumberField, SwitchField, TextField } from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { saveCountry } from "@/lib/api/admin-mutations";
import type { AdminCountryRow } from "@/lib/api/admin";

/**
 * Create AND edit a country — one dialog, because a country is a short form.
 *
 * The rule that decides dialog vs page: can the user hold the whole form in
 * their head and finish it in one sitting without losing the list behind it? A
 * country is ~10 fields and no dependent steps, so yes. A product is not — it
 * has a variety matrix and per-country offers, and it gets its own route.
 *
 * `row === null` means CREATE. One component for both because the fields are
 * identical; two would drift the moment a column is added to one and forgotten
 * in the other, and the difference between them is one falsy check.
 */
export function CountryFormDialog({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: AdminCountryRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = row !== null;

  const [name, setName] = React.useState({ ar: "", en: "", ru: "" });
  const [code, setCode] = React.useState("");
  const [currencyCode, setCurrencyCode] = React.useState("");
  const [currencySymbol, setCurrencySymbol] = React.useState("");
  const [rate, setRate] = React.useState("1.000000");
  const [flagSvg, setFlagSvg] = React.useState("");
  const [image, setImage] = React.useState("");
  const [active, setActive] = React.useState(true);
  const [sortOrder, setSortOrder] = React.useState(0);
  const [deliveryFee, setDeliveryFee] = React.useState("0.00");
  const [callcenterFee, setCallcenterFee] = React.useState("0.00");

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    setFieldErrors({});
    if (row) {
      // The list row does not carry the three name locales or the images — it
      // carries what the TABLE shows. Rather than block the dialog on a second
      // fetch (see useRowDialog for why that is the wrong trade), the English
      // name is seeded from the row and the other locales start empty for the
      // editor to fill. Everything the row DOES have is populated exactly.
      setName({ ar: "", en: row.name, ru: "" });
      setCode(row.code);
      setCurrencyCode(row.currencyCode);
      setCurrencySymbol(row.currencySymbol ?? "");
      setRate(row.exchangeRate);
      setFlagSvg(row.flagSvg ?? "");
      setImage("");
      setActive(row.active);
      setSortOrder(0);
      setDeliveryFee(row.fulfillmentFee ?? "0.00");
      setCallcenterFee("0.00");
    } else {
      setName({ ar: "", en: "", ru: "" });
      setCode("");
      setCurrencyCode("");
      setCurrencySymbol("");
      setRate("1.000000");
      setFlagSvg("");
      setImage("");
      setActive(true);
      setSortOrder(0);
      setDeliveryFee("0.00");
      setCallcenterFee("0.00");
    }
  }, [open, row]);

  /**
   * Client-side validation MIRRORS the server's DTO exactly (doctrine §7).
   * Not a replacement for it — the server is the authority — but a form that
   * accepts what the API will reject teaches the user nothing about which field
   * was wrong.
   */
  const validate = (): boolean => {
    const e: Record<string, string> = {};
    if (!name.en.trim()) e.nameEn = "Required";
    if (!name.ar.trim()) e.nameAr = "Required";
    if (!name.ru.trim()) e.nameRu = "Required";
    if (!/^[A-Za-z]{2}$/.test(code.trim())) e.code = "Two letters, e.g. MA";
    if (!currencyCode.trim()) e.currencyCode = "Required";
    if (rate && !/^\d+(\.\d{1,6})?$/.test(rate.trim())) {
      e.rate = "A positive number, up to 6 decimals";
    }
    if (!flagSvg.trim()) e.flagSvg = "Required";
    for (const [k, v] of [
      ["deliveryFee", deliveryFee],
      ["callcenterFee", callcenterFee],
    ] as const) {
      if (v && !/^\d+(\.\d{1,2})?$/.test(v.trim())) e[k] = "An amount like 12.50";
    }
    setFieldErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async (): Promise<void> => {
    if (!validate()) return;
    setBusy(true);
    setError(null);
    try {
      await saveCountry({
        ...(row ? { id: Number(row.id) } : {}),
        nameAr: name.ar.trim(),
        nameEn: name.en.trim(),
        nameRu: name.ru.trim(),
        code: code.trim().toUpperCase(),
        currencyCode: currencyCode.trim().toUpperCase(),
        currencySymbol: currencySymbol.trim() || undefined,
        // String all the way to the DECIMAL column — never parsed to a float.
        exchangeRate: rate.trim() || "1.000000",
        flagSvg: flagSvg.trim(),
        image: image.trim() || undefined,
        active,
        sortOrder,
        deliveryFee: deliveryFee.trim() || undefined,
        callcenterFee: callcenterFee.trim() || undefined,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.error"));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={isEdit ? `${row.name} (${row.code})` : "New country"}
      description={t("page.countries")}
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
        <LocalizedField
          label="Name"
          required
          autoFocus
          value={name}
          onChange={setName}
          maxLength={120}
          errors={{
            ar: fieldErrors.nameAr,
            en: fieldErrors.nameEn,
            ru: fieldErrors.nameRu,
          }}
        />

        <TextField
          label="ISO code"
          required
          value={code}
          onChange={(v) => setCode(v.toUpperCase().slice(0, 2))}
          error={fieldErrors.code}
          hint="Two letters — the URL key, and permanent"
          maxLength={2}
        />
        <NumberField
          label="Sort order"
          value={sortOrder}
          onChange={setSortOrder}
          min={0}
        />

        <TextField
          label="Currency code"
          required
          value={currencyCode}
          onChange={(v) => setCurrencyCode(v.toUpperCase().slice(0, 3))}
          error={fieldErrors.currencyCode}
          maxLength={3}
        />
        <TextField
          label="Currency symbol"
          value={currencySymbol}
          onChange={setCurrencySymbol}
          maxLength={8}
        />

        <TextField
          label={t("col.ratePerUsd")}
          value={rate}
          onChange={setRate}
          mode="decimal"
          error={fieldErrors.rate}
        />
        <TextField
          label="Flag asset"
          required
          value={flagSvg}
          onChange={setFlagSvg}
          error={fieldErrors.flagSvg}
          hint="Filename or URL of the compact flag mark"
          maxLength={255}
        />

        <TextField
          label="Delivery fee"
          value={deliveryFee}
          onChange={setDeliveryFee}
          mode="decimal"
          error={fieldErrors.deliveryFee}
        />
        <TextField
          label="Call centre fee"
          value={callcenterFee}
          onChange={setCallcenterFee}
          mode="decimal"
          error={fieldErrors.callcenterFee}
          hint="Shown to sellers as one summed Fulfillment Fee"
        />

        <MediaInput
          label="Tile image"
          wide
          value={image}
          onChange={setImage}
          folder="countries"
          hint="Photographic tile for the storefront country grid"
        />

        <SwitchField
          label={t("col.active")}
          wide
          value={active}
          onChange={setActive}
          hint="Inactive countries are hidden from the storefront but keep their data"
        />
      </div>

      {error && (
        <p className="mt-3 rounded-[var(--radius-md)] bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}
    </Modal>
  );
}
