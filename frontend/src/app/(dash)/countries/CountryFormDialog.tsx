"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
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
import { fetchCountry, type AdminCountryDetail, type AdminCountryRow } from "@/lib/api/admin";

/**
 * Create AND edit a country — a DIALOG, IDENTITY ONLY.
 *
 * This is one of THREE country forms, by explicit instruction: name/code/
 * artwork here, currency + exchange rate on the Exchange Rates screen, fees on
 * Shipping Lanes. A form that mixed "what is this country called" with "what
 * does it cost to fulfil" made every edit touch fields the editor did not come
 * to change — three short forms instead of one long one. Countries stays a
 * dialog, unlike Users/Content, which moved to routes — a country is a short
 * form and the owner's instruction was explicit that this section keeps its
 * pop-up shape.
 *
 * `row === null` means CREATE. On create, currency and fees are left entirely
 * alone: the database defaults them (`USD`, rate `1.000000`, no fee row) until
 * the Exchange Rates / Shipping Lanes screens set the real values — see the
 * server-side `CountryInput` docblock.
 *
 * ON EDIT, THE FULL RECORD IS FETCHED (`fetchCountry`), not seeded from the
 * table row. The row only carries what the LIST shows — `nameEn`, not the
 * Arabic/Russian locales — and seeding from it used to mean retyping both on
 * every single edit. A fetch on open, with a brief skeleton while it resolves,
 * is a small cost for never overwriting a name with blank.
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

  const [detail, setDetail] = React.useState<AdminCountryDetail | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  // False only while an EDIT's fetch is in flight — create has nothing to wait
  // for and paints the empty form immediately.
  const [ready, setReady] = React.useState(!isEdit);

  const form = useEntityForm<CountryValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "countries",
    successMessage: isEdit ? "Country updated" : "Country created",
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
        flagSvg: v.flagSvg.trim(),
        image: v.image.trim() || undefined,
        active: v.active,
        sortOrder: v.sortOrder,
      });
    },
  });

  const { reset } = form;

  React.useEffect(() => {
    if (!open) return;
    let live = true;

    if (!row) {
      // Deferred a microtask rather than called directly in the effect body:
      // an effect that sets state synchronously on its first run can cascade
      // into a second render before the first has painted. The fetch branch
      // below is naturally async and never had this problem; this mirrors it
      // for symmetry rather than for a different reason.
      Promise.resolve().then(() => {
        if (!live) return;
        reset(seed(null));
        setReady(true);
      });
      return () => {
        live = false;
      };
    }

    Promise.resolve().then(() => {
      if (!live) return;
      setReady(false);
      setLoadError(null);
    });
    fetchCountry(Number(row.id))
      .then((c) => {
        if (!live) return;
        setDetail(c);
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
      title={
        isEdit
          ? `${detail?.nameEn ?? row?.name ?? ""} (${detail?.code ?? row?.code ?? ""})`
          : "New country"
      }
      description={t("page.countries")}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={form.busy}>
            {t("common.cancel")}
          </Button>
          <Button
            size="sm"
            onClick={() => void save()}
            disabled={form.busy || !ready || !!loadError}
          >
            {form.busy && <Spinner />}
            {t("common.save")}
          </Button>
        </>
      }
    >
      {loadError ? (
        <p className="py-6 text-center text-sm text-danger">{loadError}</p>
      ) : !ready ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-10 animate-pulse rounded-[var(--radius-md)] bg-[var(--surface-muted)]"
            />
          ))}
        </div>
      ) : (
        <>
          <DraftNotice show={form.draftRestored} onDiscard={form.discardDraft} />

          {!isEdit && (
            <p className="mb-4 rounded-[var(--radius-md)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-body)]">
              Currency and fees are set afterwards — on the Exchange Rates and
              Shipping Lanes screens.
            </p>
          )}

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
        </>
      )}
    </Modal>
  );
}
