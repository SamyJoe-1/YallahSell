"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/form/Field";
import { DraftNotice } from "@/components/form/DraftNotice";
import {
  decimal,
  exactLength,
  maxLength,
  required,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { updateCountryCurrency } from "@/lib/api/admin-mutations";
import type { AdminCountryRow } from "@/lib/api/admin";
import { trimRate } from "./rateFormat";

/**
 * Currency, symbol, exchange rate — the Exchange Rates screen's OWN form, and
 * nothing else's.
 *
 * A dialog, not a page: three fields, and the row is already in memory from
 * the table behind it — the same "can you hold it in your head, is the row
 * already on screen" test the product/user forms use to decide dialog vs
 * route, just landing on the other side of it here because this form is
 * genuinely short.
 *
 * Deliberately does NOT touch name, code, artwork, sort order or fees — those
 * belong to the other two country forms (`/countries/[id]/edit`, Shipping
 * Lanes). Mixing them back in here is the exact combined-form problem this
 * split exists to avoid.
 */

interface CurrencyValues extends Record<string, unknown> {
  currencyCode: string;
  currencySymbol: string;
  exchangeRate: string;
}

const SCHEMA: FormSchema<CurrencyValues> = {
  currencyCode: { label: "Currency code", rules: [required(), exactLength(3)] },
  // Required: the app renders the SYMBOL everywhere money is shown to a human
  // (reports, orders, catalog, landing). A currency with no symbol on file
  // forces those screens to fall back to the bare ISO code.
  currencySymbol: { label: "Currency symbol", rules: [required(), maxLength(8)] },
  // Six decimals is the DECIMAL(_, 6) scale of the column, not a guess.
  exchangeRate: { label: "Rate per USD", rules: [required(), decimal(6)] },
};

function seed(row: AdminCountryRow | null): CurrencyValues {
  if (!row) return { currencyCode: "", currencySymbol: "", exchangeRate: "1.000000" };
  return {
    currencyCode: row.currencyCode ?? "",
    currencySymbol: row.currencySymbol ?? "",
    exchangeRate: trimRate(row.exchangeRate ?? "1"),
  };
}

export function ExchangeRateFormDialog({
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
  const form = useEntityForm<CurrencyValues>({
    initial: { currencyCode: "", currencySymbol: "", exchangeRate: "1.000000" },
    schema: SCHEMA,
    source: "exchange-rates",
    successMessage: "Exchange rate updated",
    draft: { key: row ? `country-currency:${row.id}` : null },
    onSubmit: async (v) => {
      if (!row) return;
      await updateCountryCurrency({
        id: Number(row.id),
        currencyCode: v.currencyCode.trim().toUpperCase(),
        currencySymbol: v.currencySymbol.trim(),
        exchangeRate: v.exchangeRate.trim(),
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
      size="sm"
      title={row ? row.name : "Exchange rate"}
      description="Exchange Rates"
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={form.busy}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => void save()} disabled={form.busy}>
            {form.busy && <Spinner />}
            Save
          </Button>
        </>
      }
    >
      <DraftNotice show={form.draftRestored} onDiscard={form.discardDraft} />

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          {...form.field("currencyCode")}
          autoFocus
          value={form.values.currencyCode}
          onChange={(v) => form.setValue("currencyCode", v.toUpperCase().slice(0, 3))}
          maxLength={3}
        />
        <TextField
          {...form.field("currencySymbol")}
          value={form.values.currencySymbol}
          onChange={(v) => form.setValue("currencySymbol", v)}
          maxLength={8}
        />
        <TextField
          {...form.field("exchangeRate")}
          wide
          value={form.values.exchangeRate}
          onChange={(v) => form.setValue("exchangeRate", v)}
          mode="decimal"
          hint="Units of local currency per 1 USD"
        />
      </div>
    </Modal>
  );
}
