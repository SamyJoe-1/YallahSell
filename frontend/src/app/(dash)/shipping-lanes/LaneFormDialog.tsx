"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { NumberField, SearchSelectField, SwitchField } from "@/components/form/Field";
import { DraftNotice } from "@/components/form/DraftNotice";
import {
  custom,
  max,
  min,
  notLessThan,
  required,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { notify } from "@/lib/notify";
import { saveLane } from "@/lib/api/admin-mutations";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";

/**
 * Create or edit ONE lane — a route from an origin country into a destination.
 *
 * The destination is fixed by the row the user opened, so it is shown rather
 * than chosen: the Shipping Lanes screen is organised by destination ("what can
 * reach KSA?"), and letting the dialog change it would make "save" silently
 * move the lane to a different row of the table behind it.
 *
 * Durations are RANGES because that is what the storefront renders ("1–3
 * days"). A single number would force every screen to invent the range
 * differently.
 */

interface LaneValues extends Record<string, unknown> {
  fromCountryId: string;
  dispatchMinDays: number;
  dispatchMaxDays: number;
  deliveryMinDays: number;
  deliveryMaxDays: number;
  active: boolean;
}

const DAYS = [min(0), max(255)];

function buildSchema(toCountryId: number): FormSchema<LaneValues> {
  return {
    fromCountryId: {
      label: "Ships from",
      rules: [
        required(),
        // A domestic route is expressed by an offer whose shipsFrom equals its
        // destination, not by a self-referencing lane row. The server refuses
        // it too; saying so here saves the round trip.
        custom((value, { label }) =>
          Number(value) === toCountryId
            ? `${label} must be a different country from the destination`
            : null,
        ),
      ],
    },
    dispatchMinDays: { label: "Dispatch min (days)", rules: DAYS },
    dispatchMaxDays: {
      label: "Dispatch max (days)",
      // Reported on the MAX field: it is the one the user can raise to fix the
      // range without contradicting the minimum they deliberately set.
      rules: [...DAYS, notLessThan("dispatchMinDays", "dispatch min")],
    },
    deliveryMinDays: { label: "Delivery min (days)", rules: DAYS },
    deliveryMaxDays: {
      label: "Delivery max (days)",
      rules: [...DAYS, notLessThan("deliveryMinDays", "delivery min")],
    },
    active: { label: "Active", rules: [] },
  };
}

export function LaneFormDialog({
  open,
  toCountryId,
  toCountryName,
  initial,
  onClose,
  onSaved,
}: {
  open: boolean;
  toCountryId: number;
  toCountryName: string;
  /** Present = edit that origin's lane; absent = add a new origin. */
  initial?: {
    fromCountryId: number;
    dispatchMinDays: number;
    dispatchMaxDays: number;
    deliveryMinDays: number;
    deliveryMaxDays: number;
    active: boolean;
  } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);

  const schema = React.useMemo(() => buildSchema(toCountryId), [toCountryId]);

  const form = useEntityForm<LaneValues>({
    initial: {
      fromCountryId: "",
      dispatchMinDays: 0,
      dispatchMaxDays: 1,
      deliveryMinDays: 1,
      deliveryMaxDays: 3,
      active: true,
    },
    schema,
    source: "shipping-lanes",
    successMessage: initial ? "Lane updated" : "Lane added",
    // A lane has no id of its own here — it is identified by the pair it
    // connects, which is exactly what makes the key unique: editing SA→KW and
    // adding a new origin into KW are two different drafts.
    draft: {
      key: `lane:${toCountryId}:${initial ? initial.fromCountryId : "new"}`,
    },
    onSubmit: async (v) => {
      await saveLane({
        fromCountryId: Number(v.fromCountryId),
        toCountryId,
        dispatchMinDays: v.dispatchMinDays,
        dispatchMaxDays: v.dispatchMaxDays,
        deliveryMinDays: v.deliveryMinDays,
        deliveryMaxDays: v.deliveryMaxDays,
        active: v.active,
      });
    },
  });

  const { reset } = form;
  React.useEffect(() => {
    if (!open) return;
    reset({
      fromCountryId: initial ? String(initial.fromCountryId) : "",
      dispatchMinDays: initial?.dispatchMinDays ?? 0,
      dispatchMaxDays: initial?.dispatchMaxDays ?? 1,
      deliveryMinDays: initial?.deliveryMinDays ?? 1,
      deliveryMaxDays: initial?.deliveryMaxDays ?? 3,
      active: initial?.active ?? true,
    });
  }, [open, initial, reset]);

  React.useEffect(() => {
    if (!open || countries.length > 0) return;
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    fetchCountries(q)
      .then((p) => setCountries(p.rows))
      .catch(() => notify.warning("Could not load the country list."));
  }, [open, countries.length]);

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
      title={initial ? "Edit lane" : "Add origin"}
      description={`Into ${toCountryName}`}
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
          {...form.field("fromCountryId")}
          wide
          value={form.values.fromCountryId}
          onChange={(v) => form.setValue("fromCountryId", v)}
          // Editing an existing lane cannot change its origin: (from, to) is the
          // natural key, so changing it is creating a different lane.
          disabled={Boolean(initial)}
          placeholder="Choose a country"
          options={countries
            .filter((c) => Number(c.id) !== toCountryId)
            .map((c) => ({ value: String(c.id), label: `${c.name} (${c.code})` }))}
        />

        <NumberField
          {...form.field("dispatchMinDays")}
          value={form.values.dispatchMinDays}
          onChange={(v) => form.setValue("dispatchMinDays", v)}
          min={0}
          max={255}
        />
        <NumberField
          {...form.field("dispatchMaxDays")}
          value={form.values.dispatchMaxDays}
          onChange={(v) => form.setValue("dispatchMaxDays", v)}
          min={0}
          max={255}
        />
        <NumberField
          {...form.field("deliveryMinDays")}
          value={form.values.deliveryMinDays}
          onChange={(v) => form.setValue("deliveryMinDays", v)}
          min={0}
          max={255}
        />
        <NumberField
          {...form.field("deliveryMaxDays")}
          value={form.values.deliveryMaxDays}
          onChange={(v) => form.setValue("deliveryMaxDays", v)}
          min={0}
          max={255}
        />

        <SwitchField
          label={t("col.active")}
          wide
          value={form.values.active}
          onChange={(v) => form.setValue("active", v)}
          hint="Inactive lanes stay configured but are not offered to sellers"
        />
      </div>
    </Modal>
  );
}
