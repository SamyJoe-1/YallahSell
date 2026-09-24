"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import {
  NumberField,
  SearchSelectField,
  SwitchField,
  TextField,
} from "@/components/form/Field";
import { DraftNotice } from "@/components/form/DraftNotice";
import { maxLength, required, useEntityForm, type FormSchema } from "@/lib/form";
import { saveCity } from "@/lib/api/admin-mutations";
import type { AdminCityRow } from "@/lib/api/admin";
import { fetchAllCountryPicks, type CountryPick } from "@/lib/api/geo";

/**
 * Create AND edit a city — a DIALOG, same shape as the Countries one.
 * `row === null` means CREATE; `defaultCountryId` pre-picks the country the
 * list is currently filtered to. The list row already carries every editable
 * field, so unlike countries there is no detail fetch on open.
 */

interface CityValues extends Record<string, unknown> {
  countryId: string;
  nameEn: string;
  nameAr: string;
  active: boolean;
  sortOrder: number;
}

const SCHEMA: FormSchema<CityValues> = {
  countryId: { label: "Country", rules: [required()] },
  nameEn: { label: "Name (English)", rules: [required(), maxLength(190)] },
  nameAr: { label: "Name (Arabic)", rules: [required(), maxLength(190)] },
  active: { label: "Active", rules: [] },
  sortOrder: { label: "Sort order", rules: [] },
};

const EMPTY: CityValues = { countryId: "", nameEn: "", nameAr: "", active: true, sortOrder: 0 };

export function CityFormDialog({
  open,
  row,
  defaultCountryId,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: AdminCityRow | null;
  defaultCountryId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale } = useI18n();
  const isEdit = row !== null;
  const [countries, setCountries] = React.useState<CountryPick[]>([]);

  const form = useEntityForm<CityValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "cities",
    successMessage: isEdit ? "City updated" : "City created",
    draft: { key: row ? `city:${row.id}` : "city:new" },
    serverFields: [{ match: /city .* already exists/i, field: "nameEn" }],
    onSubmit: async (v) => {
      await saveCity({
        ...(row ? { id: row.id } : {}),
        countryId: Number(v.countryId),
        nameEn: v.nameEn.trim(),
        nameAr: v.nameAr.trim(),
        active: v.active,
        sortOrder: v.sortOrder,
      });
    },
  });
  const { reset } = form;

  React.useEffect(() => {
    if (!open) return;
    let live = true;
    fetchAllCountryPicks()
      .then((c) => live && setCountries(c))
      .catch(() => undefined);
    Promise.resolve().then(() => {
      if (!live) return;
      reset(
        row
          ? {
              countryId: String(row.countryId),
              nameEn: row.nameEn,
              nameAr: row.nameAr,
              active: row.active,
              sortOrder: row.sortOrder,
            }
          : { ...EMPTY, countryId: defaultCountryId ?? "" },
      );
    });
    return () => {
      live = false;
    };
  }, [open, row, defaultCountryId, reset]);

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
      title={isEdit ? `${row?.nameEn ?? ""}` : "New city"}
      description={t("page.cities")}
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
        <SearchSelectField
          {...form.field("countryId")}
          value={form.values.countryId}
          onChange={(v) => form.setValue("countryId", v)}
          options={countries.map((c) => ({
            value: String(c.id),
            label: locale === "ar" ? c.nameAr : c.nameEn,
          }))}
          placeholder={t("col.country")}
        />
        <NumberField
          {...form.field("sortOrder")}
          value={form.values.sortOrder}
          onChange={(v) => form.setValue("sortOrder", v)}
          min={0}
        />
        <TextField
          {...form.field("nameEn")}
          value={form.values.nameEn}
          onChange={(v) => form.setValue("nameEn", v)}
          maxLength={190}
        />
        <TextField
          {...form.field("nameAr")}
          value={form.values.nameAr}
          onChange={(v) => form.setValue("nameAr", v)}
          maxLength={190}
        />
        <SwitchField
          label={t("col.active")}
          wide
          value={form.values.active}
          onChange={(v) => form.setValue("active", v)}
          hint="Inactive cities are hidden from address pickers but keep their data"
        />
      </div>
    </Modal>
  );
}
