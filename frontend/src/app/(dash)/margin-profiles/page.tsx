"use client";

import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, FlagCell, Num, Pill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { SearchSelectField, TextField } from "@/components/form/Field";
import { decimal, required, useEntityForm, type FormSchema } from "@/lib/form";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import {
  deleteMarginProfile,
  loadMarginProfiles,
  saveMarginProfile,
  type MarginProfileRow,
} from "@/lib/api/margin-profiles";

/**
 * Finance → Margin Profiles (037).
 *
 * The per-country policy for up-sell / cross-sell ADD-ON lines:
 *   Merchant profit + System fee = the FLOOR a line may not be priced under
 *   Auto uplift                  = what a drop-shipping add-on auto-fills at
 *                                  (cost + this)
 *
 * ONE ROW PER COUNTRY — the country is the whole identity, so there is no name
 * and no active flag. "Add profile" for a country that already has one just
 * edits it (the save is an upsert keyed by country).
 *
 * A dialog, not a route: a country and three amounts.
 */

/** Amount THEN the country's currency: `13.00 ﷼`, `13.00 AED`. */
function money(
  amount: string,
  r: Pick<MarginProfileRow, "currencySymbol" | "currencyCode">,
): string {
  return `${amount} ${r.currencySymbol ?? r.currencyCode}`;
}

export default function MarginProfilesPage() {
  const [countries, setCountries] = React.useState<AdminCountryRow[]>([]);
  const [editing, setEditing] = React.useState<MarginProfileRow | "new" | null>(null);
  const [removing, setRemoving] = React.useState<MarginProfileRow | null>(null);
  const [refreshKey, setRefreshKey] = React.useState(0);
  const refresh = () => setRefreshKey((k) => k + 1);

  React.useEffect(() => {
    const q = new URLSearchParams({ page: "1", perPage: "200", date: "all" });
    fetchCountries(q)
      .then((p) => setCountries(p.rows))
      .catch(() => setCountries([]));
  }, []);

  const columns: Array<Column<MarginProfileRow>> = React.useMemo(
    () => [
      {
        key: "country",
        primary: true,
        sortable: true,
        label: "Country",
        render: (r) => (
          <span className="flex items-center gap-2">
            <FlagCell code={r.countryCode} src={r.flagSvg ?? undefined} name={r.countryName} showCode={false} />
            <span className="font-medium">{r.countryName}</span>
            <span className="text-xs text-[var(--text-muted)]">{r.currencyCode}</span>
          </span>
        ),
      },
      {
        key: "merchantProfit",
        label: "Profit",
        align: "end",
        render: (r) =>
          // Each half is a separate column. NULL = not set, and an unset half
          // makes the order path REFUSE to auto-price this country — a silent
          // hole, so it is flagged rather than shown blank.
          r.merchantProfit == null ? (
            <Pill tone="danger">not set</Pill>
          ) : (
            <Num>{money(r.merchantProfit, r)}</Num>
          ),
      },
      {
        key: "systemFee",
        label: "Fees",
        align: "end",
        render: (r) =>
          r.systemFee == null ? (
            <Pill tone="danger">not set</Pill>
          ) : (
            <Num>{money(r.systemFee, r)}</Num>
          ),
      },
      {
        key: "autoUplift",
        label: "Auto uplift",
        align: "end",
        render: (r) =>
          r.autoUplift == null ? (
            <span className="text-xs text-[var(--text-muted)]">—</span>
          ) : (
            <Num>{money(r.autoUplift, r)}</Num>
          ),
      },
    ],
    [],
  );

  const filters: FilterDef[] = React.useMemo(
    () => [
      { key: "search", label: "Filters", kind: "search", placeholder: "country…" },
      {
        key: "countryId",
        label: "Country",
        kind: "select",
        searchable: true,
        options: countries.map((c) => ({ value: String(c.id), label: c.name })),
      },
    ],
    [countries],
  );

  return (
    <>
      <DataTable<MarginProfileRow>
        title="Margin profiles"
        columns={columns}
        filters={filters}
        rowKey={(r) => r.id}
        load={loadMarginProfiles}
        showDate={false}
        refreshKey={refreshKey}
        headerActions={[
          {
            key: "add",
            label: "Add profile",
            onSelect: () => setEditing("new"),
            variant: "primary",
            permission: "margin-profiles.manage",
          },
        ]}
        rowActions={[
          {
            key: "edit",
            label: "Edit",
            icon: <EditIcon />,
            tone: "primary",
            onSelect: (r) => setEditing(r),
            permission: "margin-profiles.manage",
          },
          {
            key: "delete",
            label: "Delete",
            icon: <TrashIcon />,
            tone: "danger",
            onSelect: (r) => setRemoving(r),
            permission: "margin-profiles.manage",
          },
        ]}
      />

      <MarginProfileDialog
        open={editing !== null}
        row={editing === "new" ? null : editing}
        countries={countries}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          refresh();
        }}
      />

      <DeleteDialog
        row={removing}
        onClose={() => setRemoving(null)}
        onDone={() => {
          setRemoving(null);
          refresh();
        }}
      />
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

interface Values extends Record<string, unknown> {
  countryId: string;
  merchantProfit: string;
  systemFee: string;
  autoUplift: string;
}

const SCHEMA: FormSchema<Values> = {
  countryId: { label: "Country", rules: [required()] },
  // `decimal` is whenPresent — an empty amount PASSES, which is right: a
  // half-filled profile is a legitimate draft, refused only where the order
  // path needs it.
  merchantProfit: { label: "Merchant profit", rules: [decimal(2)] },
  systemFee: { label: "System fee", rules: [decimal(2)] },
  autoUplift: { label: "Auto uplift", rules: [decimal(2)] },
};

const EMPTY: Values = {
  countryId: "",
  // NOT "0.00" — blank means NOT SET, and a zero floor silently sells an
  // up-sell at cost.
  merchantProfit: "",
  systemFee: "",
  autoUplift: "",
};

function seed(row: MarginProfileRow | null): Values {
  if (!row) return EMPTY;
  return {
    countryId: String(row.countryId),
    merchantProfit: row.merchantProfit ?? "",
    systemFee: row.systemFee ?? "",
    autoUplift: row.autoUplift ?? "",
  };
}

function MarginProfileDialog({
  open,
  row,
  countries,
  onClose,
  onSaved,
}: {
  open: boolean;
  row: MarginProfileRow | null;
  countries: AdminCountryRow[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = row !== null;

  const form = useEntityForm<Values>({
    initial: EMPTY,
    schema: SCHEMA,
    source: "margin-profiles",
    successMessage: isEdit ? "Profile updated" : "Profile created",
    draft: { key: row ? `margin-profile:${row.id}` : "margin-profile:new" },
    onSubmit: async (v) => {
      await saveMarginProfile({
        ...(row ? { id: row.id } : {}),
        countryId: Number(v.countryId),
        merchantProfit: v.merchantProfit.trim(),
        systemFee: v.systemFee.trim(),
        autoUplift: v.autoUplift.trim(),
      });
    },
  });

  const { reset } = form;
  React.useEffect(() => {
    if (!open) return;
    Promise.resolve().then(() => reset(seed(row)));
  }, [open, row, reset]);

  // `form.submit()` resolves true only on a successful save. Same idiom as
  // CountryFormDialog / LaneFormDialog — the parent's `onSaved` closes the
  // dialog AND bumps the table's refreshKey, so the new row shows without a
  // manual reload.
  const save = async (): Promise<void> => {
    if (await form.submit()) onSaved();
  };

  // Floor vs auto-uplift: warn, never block. The two answer different
  // questions and a mid-edit auto < floor is legitimate while you type.
  const mp = Number(form.values.merchantProfit || 0);
  const sf = Number(form.values.systemFee || 0);
  const au = form.values.autoUplift.trim();
  const floor = form.values.merchantProfit.trim() && form.values.systemFee.trim() ? mp + sf : null;
  const autoBelowFloor = floor != null && au !== "" && Number(au) < floor;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={form.busy}
      size="md"
      title={isEdit ? "Edit margin profile" : "New margin profile"}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={form.busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={form.busy}>
            Save
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <SearchSelectField
          {...form.field("countryId")}
          value={form.values.countryId}
          onChange={(v) => form.setValue("countryId", v)}
          options={countries.map((c) => ({ value: String(c.id), label: c.name }))}
          placeholder="Country"
          disabled={isEdit}
        />
        <TextField
          {...form.field("merchantProfit")}
          value={form.values.merchantProfit}
          onChange={(v) => form.setValue("merchantProfit", v)}
          mode="decimal"
        />
        <TextField
          {...form.field("systemFee")}
          value={form.values.systemFee}
          onChange={(v) => form.setValue("systemFee", v)}
          mode="decimal"
        />
        <TextField
          {...form.field("autoUplift")}
          value={form.values.autoUplift}
          onChange={(v) => form.setValue("autoUplift", v)}
          mode="decimal"
          error={
            autoBelowFloor
              ? `Below the minimum (${floor!.toFixed(2)}) — allowed, but agents will be refused at that price`
              : undefined
          }
        />
      </div>
    </Modal>
  );
}

/**
 * Delete confirmation. Real delete — no Archive for this table (013). Says so,
 * and warns that the country is left with no margin policy.
 */
function DeleteDialog({
  row,
  onClose,
  onDone,
}: {
  row: MarginProfileRow | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = React.useState(false);

  async function confirm(): Promise<void> {
    if (!row) return;
    setBusy(true);
    try {
      await deleteMarginProfile(row.id);
      notify.success("Profile deleted.");
      onDone();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={row !== null}
      onClose={onClose}
      busy={busy}
      size="sm"
      tone="danger"
      title="Delete margin profile"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void confirm()} loading={busy}>
            Delete
          </Button>
        </div>
      }
    >
      {row ? (
        <div className="space-y-2 text-sm">
          <p>
            Delete the margin profile for <strong>{row.countryName}</strong>? This
            cannot be undone — there is no archive for margin profiles.
          </p>
          <p className="rounded-[var(--radius-md)] border border-danger/40 bg-danger/10 px-3 py-2">
            {row.countryName} will be left with no margin policy — drop-shipping
            up-sell and cross-sell there cannot be auto-priced until a profile is
            added again.
          </p>
        </div>
      ) : null}
    </Modal>
  );
}
