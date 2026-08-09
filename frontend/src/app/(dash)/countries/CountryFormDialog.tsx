"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { LocalizedField, NumberField, SwitchField, TextField } from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { DraftNotice } from "@/components/form/DraftNotice";
import {
  decimal,
  exactLength,
  maxLength,
  pattern,
  required,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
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

interface CountryValues extends Record<string, unknown> {
  nameEn: string;
  nameAr: string;
  nameRu: string;
  code: string;
  currencyCode: string;
  currencySymbol: string;
  rate: string;
  flagSvg: string;
  image: string;
  active: boolean;
  sortOrder: number;
  deliveryFee: string;
  callcenterFee: string;
}

/**
 * Client-side validation MIRRORS the server's DTO exactly (doctrine §7). Not a
 * replacement for it — the server is the authority — but a form that accepts
 * what the API will reject teaches the user nothing about which field was
 * wrong. Every message names its field, because "Required" on a dialog with
 * thirteen inputs names nothing.
 */
const SCHEMA: FormSchema<CountryValues> = {
  nameEn: { label: "Name (English)", rules: [required(), maxLength(120)] },
  nameAr: { label: "Name (Arabic)", rules: [required(), maxLength(120)] },
  nameRu: { label: "Name (Russian)", rules: [required(), maxLength(120)] },
  code: {
    label: "ISO code",
    rules: [required(), pattern(/^[A-Za-z]{2}$/, "two letters, e.g. MA")],
  },
  currencyCode: {
    label: "Currency code",
    rules: [required(), exactLength(3)],
  },
  currencySymbol: { label: "Currency symbol", rules: [maxLength(8)] },
  // Six decimals is the DECIMAL(_, 6) scale of the column, not a guess.
  rate: { label: "Rate per USD", rules: [decimal(6)] },
  flagSvg: { label: "Flag asset", rules: [required(), maxLength(255)] },
  image: { label: "Tile image", rules: [] },
  active: { label: "Active", rules: [] },
  sortOrder: { label: "Sort order", rules: [] },
  deliveryFee: { label: "Delivery fee", rules: [decimal(2)] },
  callcenterFee: { label: "Call centre fee", rules: [decimal(2)] },
};

const EMPTY: CountryValues = {
  nameEn: "",
  nameAr: "",
  nameRu: "",
  code: "",
  currencyCode: "",
  currencySymbol: "",
  rate: "1.000000",
  flagSvg: "",
  image: "",
  active: true,
  sortOrder: 0,
  deliveryFee: "0.00",
  callcenterFee: "0.00",
};

function seed(row: AdminCountryRow | null): CountryValues {
  if (!row) return EMPTY;
  // The list row does not carry the three name locales or the images — it
  // carries what the TABLE shows. Rather than block the dialog on a second
  // fetch (see useRowDialog for why that is the wrong trade), the English name
  // is seeded from the row and the other locales start empty for the editor to
  // fill. Everything the row DOES have is populated exactly.
  return {
    ...EMPTY,
    nameEn: row.name,
    code: row.code,
    currencyCode: row.currencyCode,
    currencySymbol: row.currencySymbol ?? "",
    rate: row.exchangeRate,
    flagSvg: row.flagSvg ?? "",
    active: row.active,
    deliveryFee: row.fulfillmentFee ?? "0.00",
  };
}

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

  const form = useEntityForm<CountryValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "countries",
    successMessage: isEdit ? "Country updated" : "Country created",
    // Close this by mistake — backdrop, Escape, wrong key — and the values are
    // still here an hour later. Keyed per row so the create form and an edit of
    // Morocco cannot restore into each other.
    draft: { key: row ? `country:${row.id}` : "country:new" },
    // The API answers a duplicate ISO code with prose and no field name. This
    // pins it to the input that caused it, so the user gets the same red
    // outline they would get from a local rule.
    serverFields: [{ match: /country code .* is already used/i, field: "code" }],
    onSubmit: async (v) => {
      await saveCountry({
        ...(row ? { id: Number(row.id) } : {}),
        nameAr: v.nameAr.trim(),
        nameEn: v.nameEn.trim(),
        nameRu: v.nameRu.trim(),
        code: v.code.trim().toUpperCase(),
        currencyCode: v.currencyCode.trim().toUpperCase(),
        currencySymbol: v.currencySymbol.trim() || undefined,
        // String all the way to the DECIMAL column — never parsed to a float.
        exchangeRate: v.rate.trim() || "1.000000",
        flagSvg: v.flagSvg.trim(),
        image: v.image.trim() || undefined,
        active: v.active,
        sortOrder: v.sortOrder,
        deliveryFee: v.deliveryFee.trim() || undefined,
        callcenterFee: v.callcenterFee.trim() || undefined,
      });
    },
  });

  const { reset } = form;
  React.useEffect(() => {
    if (open) reset(seed(row));
  }, [open, row, reset]);

  const save = async (): Promise<void> => {
    if (await form.submit()) {
      onSaved();
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={form.busy}
      size="lg"
      title={isEdit ? `${row.name} (${row.code})` : "New country"}
      description={t("page.countries")}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={form.busy}>
            {t("common.cancel")}
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={form.busy}>
            {form.busy && <Spinner />}
            {t("common.save")}
          </Button>
        </>
      }
    >
      <DraftNotice show={form.draftRestored} onDiscard={form.discardDraft} />

      <div className="grid gap-4 sm:grid-cols-2">
        <LocalizedField
          label="Name"
          required
          autoFocus
          maxLength={120}
          names={{ en: "nameEn", ar: "nameAr", ru: "nameRu" }}
          value={{
            en: form.values.nameEn,
            ar: form.values.nameAr,
            ru: form.values.nameRu,
          }}
          onChange={(v) =>
            form.patch({ nameEn: v.en, nameAr: v.ar, nameRu: v.ru })
          }
          errors={{
            en: form.errors.nameEn,
            ar: form.errors.nameAr,
            ru: form.errors.nameRu,
          }}
        />

        <TextField
          {...form.field("code")}
          value={form.values.code}
          onChange={(v) => form.setValue("code", v.toUpperCase().slice(0, 2))}
          hint="Two letters — the URL key, and permanent"
          maxLength={2}
        />
        <NumberField
          {...form.field("sortOrder")}
          value={form.values.sortOrder}
          onChange={(v) => form.setValue("sortOrder", v)}
          min={0}
        />

        <TextField
          {...form.field("currencyCode")}
          value={form.values.currencyCode}
          onChange={(v) =>
            form.setValue("currencyCode", v.toUpperCase().slice(0, 3))
          }
          maxLength={3}
        />
        <TextField
          {...form.field("currencySymbol")}
          value={form.values.currencySymbol}
          onChange={(v) => form.setValue("currencySymbol", v)}
          maxLength={8}
        />

        <TextField
          {...form.field("rate")}
          label={t("col.ratePerUsd")}
          value={form.values.rate}
          onChange={(v) => form.setValue("rate", v)}
          mode="decimal"
        />
        <TextField
          {...form.field("flagSvg")}
          value={form.values.flagSvg}
          onChange={(v) => form.setValue("flagSvg", v)}
          hint="Filename or URL of the compact flag mark"
          maxLength={255}
        />

        <TextField
          {...form.field("deliveryFee")}
          value={form.values.deliveryFee}
          onChange={(v) => form.setValue("deliveryFee", v)}
          mode="decimal"
        />
        <TextField
          {...form.field("callcenterFee")}
          value={form.values.callcenterFee}
          onChange={(v) => form.setValue("callcenterFee", v)}
          mode="decimal"
          hint="Shown to sellers as one summed Fulfillment Fee"
        />

        <MediaInput
          {...form.field("image")}
          wide
          value={form.values.image}
          onChange={(v) => form.setValue("image", v)}
          folder="countries"
          hint="Photographic tile for the storefront country grid"
        />

        <SwitchField
          label={t("col.active")}
          wide
          value={form.values.active}
          onChange={(v) => form.setValue("active", v)}
          hint="Inactive countries are hidden from the storefront but keep their data"
        />
      </div>
    </Modal>
  );
}
