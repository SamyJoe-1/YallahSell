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
import { saveArea } from "@/lib/api/admin-mutations";
import type { AdminAreaRow } from "@/lib/api/admin";
import { fetchAllCountryPicks, fetchCities, placeLabel, type CountryPick, type Place } from "@/lib/api/geo";

/**
 * Create AND edit an area — same dialog shape as Cities. The city picker is
 * scoped to the chosen country (it reads the shared, cached `fetchCities`
 * list); `defaultCountryId` / `defaultCityId` pre-pick what the list is
 * filtered to. An edited area's own city is always offered, even if inactive.
 */

interface AreaValues extends Record<string, unknown> {
  countryId: string;
  cityId: string;
  nameEn: string;
  nameAr: string;
  active: boolean;
  sortOrder: number;
}

const SCHEMA: FormSchema<AreaValues> = {
  countryId: { label: "Country", rules: [required()] },
  cityId: { label: "City", rules: [required()] },
  nameEn: { label: "Name (English)", rules: [required(), maxLength(190)] },
  nameAr: { label: "Name (Arabic)", rules: [required(), maxLength(190)] },
  active: { label: "Active", rules: [] },
  sortOrder: { label: "Sort order", rules: [] },
};

const EMPTY: AreaValues = { countryId: "", cityId: "", nameEn: "", nameAr: "", active: true, sortOrder: 0 };

export function AreaFormDialog({
  open,
  row,
  defaultCountryId,
  defaultCityId,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: AdminAreaRow | null;
  defaultCountryId?: string;
  defaultCityId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t, locale } = useI18n();
  const isEdit = row !== null;
  const [countries, setCountries] = React.useState<CountryPick[]>([]);
  const [cities, setCities] = React.useState<Place[]>([]);

  const form = useEntityForm<AreaValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "areas",
    successMessage: isEdit ? "Area updated" : "Area created",
    draft: { key: row ? `area:${row.id}` : "area:new" },
    serverFields: [{ match: /area .* already exists/i, field: "nameEn" }],
    onSubmit: async (v) => {
      await saveArea({
        ...(row ? { id: row.id } : {}),
        cityId: v.cityId,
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
              cityId: row.cityId,
              nameEn: row.nameEn,
              nameAr: row.nameAr,
              active: row.active,
              sortOrder: row.sortOrder,
            }
          : { ...EMPTY, countryId: defaultCountryId ?? "", cityId: defaultCityId ?? "" },
      );
    });
    return () => {
      live = false;
    };
  }, [open, row, defaultCountryId, defaultCityId, reset]);

  const { countryId } = form.values;
  React.useEffect(() => {
    if (!open || !countryId) return;
    let live = true;
    fetchCities(Number(countryId))
      .then((c) => live && setCities(c))
      .catch(() => live && setCities([]));
    return () => {
      live = false;
    };
  }, [open, countryId]);

  const cityOptions = React.useMemo(() => {
    const opts = cities.map((c) => ({ value: c.id, label: placeLabel(c) }));
    // The edited area's own city may be inactive (absent from the picker list).
    if (row && countryId === String(row.countryId) && !opts.some((o) => o.value === row.cityId)) {
      opts.unshift({ value: row.cityId, label: row.cityName });
    }
    return opts;
  }, [cities, row, countryId]);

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
      title={isEdit ? `${row?.nameEn ?? ""}` : "New area"}
      description={t("page.areas")}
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
          onChange={(v) => form.patch({ countryId: v, cityId: "" })}
          options={countries.map((c) => ({
            value: String(c.id),
            label: locale === "ar" ? c.nameAr : c.nameEn,
          }))}
          placeholder={t("col.country")}
        />
        <SearchSelectField
          {...form.field("cityId")}
          value={form.values.cityId}
          onChange={(v) => form.setValue("cityId", v)}
          options={cityOptions}
          placeholder={t("col.city")}
        />
        {/* <NumberField
          {...form.field("sortOrder")}
          value={form.values.sortOrder}
          onChange={(v) => form.setValue("sortOrder", v)}
          min={0}
        /> */}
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
          hint="Inactive areas are hidden from address pickers but keep their data"
        />
      </div>
    </Modal>
  );
}
