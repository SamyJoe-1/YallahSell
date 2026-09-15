"use client";

import * as React from "react";
import { Modal, Spinner } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/lib/i18n";
import { SwitchField, TextField } from "@/components/form/Field";
import { DraftNotice } from "@/components/form/DraftNotice";
import {
  maxLength,
  pattern,
  required,
  useEntityForm,
  type FormSchema,
} from "@/lib/form";
import { saveTrader } from "@/lib/api/admin-mutations";
import type { AdminTraderRow } from "@/lib/api/admin";

/**
 * Create AND edit a trader — a DIALOG.
 *
 * Traders are suppliers with a short code (1–3 uppercase letters) used as a
 * prefix in drop-shipping SKU codes. The form is intentionally simple: name,
 * code, and an active toggle — no localized fields, no additional screens.
 *
 * `row === null` means CREATE. The form seeds to its EMPTY defaults and resets
 * on every open so stale values from a previous session are never carried over.
 */

interface TraderValues extends Record<string, unknown> {
  name: string;
  code: string;
  active: boolean;
}

const SCHEMA: FormSchema<TraderValues> = {
  name: { label: "Name", rules: [required(), maxLength(120)] },
  code: {
    label: "Code",
    rules: [required(), pattern(/^[A-Z]{1,3}$/, "1–3 uppercase letters, e.g. XYZ")],
  },
  active: { label: "Active", rules: [] },
};

const EMPTY: TraderValues = { name: "", code: "", active: true };

function seed(row: AdminTraderRow | null): TraderValues {
  if (!row) return EMPTY;
  return { name: row.name, code: row.code, active: row.active };
}

export function TraderFormDialog({
  open,
  row,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: AdminTraderRow | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const isEdit = row !== null;

  const form = useEntityForm<TraderValues>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "traders",
    successMessage: isEdit ? "Trader updated" : "Trader created",
    draft: { key: row ? `trader:${row.id}` : "trader:new" },
    serverFields: [{ match: /code .* already/i, field: "code" }],
    onSubmit: async (v) => {
      await saveTrader({
        ...(row ? { id: Number(row.id) } : {}),
        name: v.name.trim(),
        code: v.code.trim().toUpperCase(),
        active: v.active,
      });
    },
  });

  const { reset } = form;

  React.useEffect(() => {
    if (!open) return;
    let live = true;
    Promise.resolve().then(() => {
      if (!live) return;
      reset(seed(row));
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
      size="md"
      title={isEdit ? `${row.name} (${row.code})` : "New trader"}
      description={t("page.traders")}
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
      <div className="grid gap-4">
        <TextField
          {...form.field("name")}
          value={form.values.name}
          onChange={(v) => form.setValue("name", v)}
          autoFocus
        />
        <TextField
          {...form.field("code")}
          value={form.values.code}
          onChange={(v) => form.setValue("code", v.toUpperCase().slice(0, 3))}
          hint={t("trader.codeHint")}
          maxLength={3}
        />
        <SwitchField
          label={t("col.active")}
          value={form.values.active}
          onChange={(v) => form.setValue("active", v)}
          hint="Inactive traders are hidden from the SKU picker"
        />
      </div>
    </Modal>
  );
}
