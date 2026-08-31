"use client";

import * as React from "react";
import { TextField } from "@/components/form/Field";
import { DraftNotice } from "@/components/form/DraftNotice";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { decimal, useEntityForm, type FormSchema } from "@/lib/form";
import { updateCountryFees } from "@/lib/api/admin-mutations";
import { fetchCountry } from "@/lib/api/admin";
import { notify } from "@/lib/notify";

/**
 * Delivery + call-centre fee — the Shipping Lanes screen's OWN two fields,
 * shown above the lane rows for the destination the panel is already open on.
 *
 * The third of the three country forms: name/code/artwork on
 * `/countries/[id]/edit`, currency/rate on Exchange Rates, and these two here
 * — because the owner's instruction was that fees belong next to shipping, not
 * buried in a country identity dialog nobody managing lanes would think to
 * open.
 *
 * Fetches its own seed (`fetchCountry`) rather than taking it as a prop: the
 * lane list (`AdminLaneRow`) does not carry fees at all — it is a shipping-lane
 * shape, not a country shape — so there is nothing in memory to seed from.
 */

interface FeeValues extends Record<string, unknown> {
  deliveryFee: string;
  rtoFee: string;
  callcenterFee: string;
}

const SCHEMA: FormSchema<FeeValues> = {
  deliveryFee: { label: "Delivery fee", rules: [decimal(2)] },
  rtoFee: { label: "RTO fee", rules: [decimal(2)] },
  callcenterFee: { label: "Call centre fee", rules: [decimal(2)] },
};

const EMPTY: FeeValues = {
  deliveryFee: "0.00",
  rtoFee: "0.00",
  callcenterFee: "0.00",
};

export function CountryFeesForm({
  countryId,
  countryName,
}: {
  countryId: string;
  countryName: string;
}) {
  const [ready, setReady] = React.useState(false);

  const form = useEntityForm<FeeValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "shipping-lanes",
    successMessage: "Fees updated",
    draft: { key: `country-fees:${countryId}` },
    onSubmit: async (v) => {
      await updateCountryFees({
        id: Number(countryId),
        deliveryFee: v.deliveryFee.trim() || undefined,
        rtoFee: v.rtoFee.trim() || undefined,
        callcenterFee: v.callcenterFee.trim() || undefined,
      });
    },
  });

  const { reset } = form;
  React.useEffect(() => {
    let live = true;
    fetchCountry(Number(countryId))
      .then((c) => {
        if (!live) return;
        // `reset` is draft-aware: a live draft wins over the fetched values
        // and the notice below says so.
        reset({
          deliveryFee: c.deliveryFee ?? "0.00",
          rtoFee: c.rtoFee ?? "0.00",
          callcenterFee: c.callcenterFee ?? "0.00",
        });
        setReady(true);
      })
      .catch(() => {
        if (!live) return;
        notify.warning("Could not load fees for this country.");
        setReady(true);
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countryId]);

  if (!ready) {
    return (
      <div className="h-16 animate-pulse rounded-[var(--radius-md)] bg-[var(--surface-muted)]" />
    );
  }

  return (
    <div className="border-b border-[var(--border)] px-5 py-3">
      <DraftNotice show={form.draftRestored} onDiscard={form.discardDraft} />
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
        Fees — {countryName}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-32">
          <TextField
            {...form.field("deliveryFee")}
            value={form.values.deliveryFee}
            onChange={(v) => form.setValue("deliveryFee", v)}
            mode="decimal"
          />
        </div>
        <div className="w-32">
          <TextField
            {...form.field("rtoFee")}
            value={form.values.rtoFee}
            onChange={(v) => form.setValue("rtoFee", v)}
            mode="decimal"
          />
        </div>
        <div className="w-32">
          <TextField
            {...form.field("callcenterFee")}
            value={form.values.callcenterFee}
            onChange={(v) => form.setValue("callcenterFee", v)}
            mode="decimal"
          />
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={form.busy}
          onClick={() => void form.submit()}
        >
          {form.busy && <Spinner />}
          Save
        </Button>
      </div>
    </div>
  );
}
