"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import {
  LocalizedField,
  NumberField,
  SwitchField,
  TextField,
} from "@/components/form/Field";
import { MediaInput } from "@/components/form/MediaInput";
import { DraftNotice } from "@/components/form/DraftNotice";
import {
  maxLength,
  pattern,
  required,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { saveCountry } from "@/lib/api/admin-mutations";
import { fetchCountry, type AdminCountryDetail } from "@/lib/api/admin";

/**
 * Create AND edit a country — IDENTITY ONLY.
 *
 * This is one of THREE country forms, by explicit instruction: name/code/
 * artwork here, currency + exchange rate on the Exchange Rates screen, fees on
 * Shipping Lanes. A form that mixed "what is this country called" with "what
 * does it cost to fulfil" made every edit touch fields the editor did not come
 * to change — three short forms instead of one long one.
 *
 * `countryId` absent means create. On create, currency and fees are left
 * entirely alone: the database defaults them (`USD`, rate `1.000000`, no fee
 * row) until the Exchange Rates / Shipping Lanes screens set the real values —
 * see the server-side `CountryInput` docblock. A new country therefore does not
 * need those two forms filled in before it is usable; it needs them filled in
 * before anyone should expect its prices to be right.
 */

interface CountryValues extends Record<string, unknown> {
  nameEn: string;
  nameAr: string;
  nameRu: string;
  code: string;
  flagSvg: string;
  image: string;
  active: boolean;
  sortOrder: number;
}

const SCHEMA: FormSchema<CountryValues> = {
  nameEn: { label: "Name (English)", rules: [required(), maxLength(120)] },
  nameAr: { label: "Name (Arabic)", rules: [required(), maxLength(120)] },
  nameRu: { label: "Name (Russian)", rules: [required(), maxLength(120)] },
  code: {
    label: "ISO code",
    rules: [required(), pattern(/^[A-Za-z]{2}$/, "two letters, e.g. MA")],
  },
  flagSvg: { label: "Flag asset", rules: [required(), maxLength(255)] },
  image: { label: "Tile image", rules: [] },
  active: { label: "Active", rules: [] },
  sortOrder: { label: "Sort order", rules: [] },
};

const EMPTY: CountryValues = {
  nameEn: "",
  nameAr: "",
  nameRu: "",
  code: "",
  flagSvg: "",
  image: "",
  active: true,
  sortOrder: 0,
};

function seed(row: AdminCountryDetail | null): CountryValues {
  if (!row) return EMPTY;
  return {
    nameEn: row.nameEn ?? "",
    nameAr: row.nameAr ?? "",
    nameRu: row.nameRu ?? "",
    code: row.code ?? "",
    flagSvg: row.flagSvg ?? "",
    image: row.image ?? "",
    active: row.active ?? true,
    sortOrder: row.sortOrder ?? 0,
  };
}

export function CountryForm({ countryId }: { countryId?: string }) {
  const { t } = useI18n();
  const router = useAppRouter();
  const isEdit = countryId !== undefined;

  const [row, setRow] = React.useState<AdminCountryDetail | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [ready, setReady] = React.useState(!isEdit);

  const form = useEntityForm<CountryValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "countries",
    successMessage: isEdit ? "Country updated" : "Country created",
    draft: { key: isEdit ? `country:${countryId}` : "country:new" },
    // The API answers a duplicate ISO code with prose and no field name. This
    // pins it to the input that caused it, so the user gets the same red
    // outline they would get from a local rule.
    serverFields: [{ match: /country code .* is already used/i, field: "code" }],
    onSubmit: async (v) => {
      await saveCountry({
        ...(countryId ? { id: Number(countryId) } : {}),
        nameAr: v.nameAr.trim(),
        nameEn: v.nameEn.trim(),
        nameRu: v.nameRu.trim(),
        code: v.code.trim().toUpperCase(),
        flagSvg: v.flagSvg.trim(),
        image: v.image.trim() || undefined,
        active: v.active,
        sortOrder: v.sortOrder,
      });
    },
  });

  const { reset } = form;

  React.useEffect(() => {
    if (!isEdit) {
      reset(seed(null));
      return;
    }
    let live = true;
    fetchCountry(Number(countryId))
      .then((c) => {
        if (!live) return;
        setRow(c);
        // `reset` is draft-aware: a live draft wins over the fetched values
        // and the notice below says so.
        reset(seed(c));
        setReady(true);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setLoadError(
          e instanceof Error ? e.message : "Could not load this country.",
        );
        setReady(true);
      });
    return () => {
      live = false;
    };
  }, [isEdit, countryId, reset]);

  const save = async (): Promise<void> => {
    if (await form.submit()) router.push("/countries");
  };

  if (loadError) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <Link href="/countries">
          <Button size="sm" variant="outline" className="mt-3">
            ← {t("page.countries")}
          </Button>
        </Link>
      </div>
    );
  }

  if (!ready) {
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
            {isEdit
              ? `${row?.nameEn ?? ""} (${row?.code ?? ""})`
              : "New country"}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-body)]">
            {isEdit
              ? "Names, ISO code, artwork and ordering"
              : "Currency and fees are set afterwards, on their own screens"}
          </p>
        </div>
        <Link href="/countries">
          <Button size="sm" variant="outline">
            ← {t("page.countries")}
          </Button>
        </Link>
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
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
            {...form.field("flagSvg")}
            value={form.values.flagSvg}
            onChange={(v) => form.setValue("flagSvg", v)}
            hint="Filename or URL of the compact flag mark"
            maxLength={255}
          />
          <MediaInput
            {...form.field("image")}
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
      </div>

      <div className="flex items-center justify-end gap-2">
        <Link href="/countries">
          <Button size="sm" variant="outline" disabled={form.busy}>
            {t("common.cancel")}
          </Button>
        </Link>
        <Button size="sm" onClick={() => void save()} disabled={form.busy}>
          {form.busy && <Spinner />}
          {t("common.save")}
        </Button>
      </div>
    </div>
  );
}
