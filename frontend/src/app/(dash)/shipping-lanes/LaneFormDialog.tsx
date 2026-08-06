"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { NumberField, SearchSelectField, SwitchField } from "@/components/form/Field";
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
  const [fromCountryId, setFromCountryId] = React.useState("");
  const [dMin, setDMin] = React.useState(0);
  const [dMax, setDMax] = React.useState(1);
  const [vMin, setVMin] = React.useState(1);
  const [vMax, setVMax] = React.useState(3);
  const [active, setActive] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    setFromCountryId(initial ? String(initial.fromCountryId) : "");
    setDMin(initial?.dispatchMinDays ?? 0);
    setDMax(initial?.dispatchMaxDays ?? 1);
    setVMin(initial?.deliveryMinDays ?? 1);
    setVMax(initial?.deliveryMaxDays ?? 3);
    setActive(initial?.active ?? true);
  }, [open, initial]);

  React.useEffect(() => {
    if (!open || countries.length > 0) return;
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    fetchCountries(q)
      .then((p) => setCountries(p.rows))
      .catch(() => setError("Could not load the country list."));
  }, [open, countries.length]);

  const save = async (): Promise<void> => {
    const from = Number(fromCountryId);
    if (!from) {
      setError("Choose an origin country.");
      return;
    }
    if (from === toCountryId) {
      // A domestic route is expressed by an offer whose shipsFrom equals its
      // destination, not by a self-referencing lane row. The server refuses it
      // too; saying so here saves the round trip.
      setError("A lane must connect two different countries.");
      return;
    }
    if (dMin > dMax || vMin > vMax) {
      setError("Minimum days cannot exceed maximum days.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveLane({
        fromCountryId: from,
        toCountryId,
        dispatchMinDays: dMin,
        dispatchMaxDays: dMax,
        deliveryMinDays: vMin,
        deliveryMaxDays: vMax,
        active,
      });
      onSaved();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("common.error"));
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      title={initial ? "Edit lane" : "Add origin"}
      description={`Into ${toCountryName}`}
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
        <SearchSelectField
          label="Ships from"
          required
          wide
          value={fromCountryId}
          onChange={setFromCountryId}
          // Editing an existing lane cannot change its origin: (from, to) is the
          // natural key, so changing it is creating a different lane.
          disabled={Boolean(initial)}
          placeholder="Choose a country"
          options={countries
            .filter((c) => Number(c.id) !== toCountryId)
            .map((c) => ({ value: String(c.id), label: `${c.name} (${c.code})` }))}
        />

        <NumberField label="Dispatch min (days)" value={dMin} onChange={setDMin} min={0} max={255} />
        <NumberField label="Dispatch max (days)" value={dMax} onChange={setDMax} min={0} max={255} />
        <NumberField label="Delivery min (days)" value={vMin} onChange={setVMin} min={0} max={255} />
        <NumberField label="Delivery max (days)" value={vMax} onChange={setVMax} min={0} max={255} />

        <SwitchField
          label={t("col.active")}
          wide
          value={active}
          onChange={setActive}
          hint="Inactive lanes stay configured but are not offered to sellers"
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
