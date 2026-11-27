"use client";

import { currencyLabel } from "@/lib/currency";
import * as React from "react";
import { DataTable } from "@/components/table/DataTable";
import { EditIcon, FlagCell, Num, Pill, TrashIcon } from "@/components/table/cells";
import type { Column, FilterDef } from "@/components/table/types";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { SearchSelectField, SelectField, TextField } from "@/components/form/Field";
import { cn } from "@/lib/cn";
import { decimal, required, useEntityForm, type FormSchema } from "@/lib/form";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchCountries, type AdminCountryRow } from "@/lib/api/admin";
import { fetchOrderMarketers } from "@/lib/api/orders";
import { fetchAgencyOptions, type AgencyOption } from "@/lib/api/agency";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import {
  deleteMarginProfile,
  loadAgencyMarginProfiles,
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
  return `${amount} ${currencyLabel(r.currencyCode, r.currencySymbol)}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// PRIMARY margin policy (043) — the editable state, its wire (JSON string) form,
// and its validation. The server (primary-margin.ts) re-checks all of this.
// ─────────────────────────────────────────────────────────────────────────────

type PMMode = "percent" | "fixed";
interface PMBand {
  min: string;
  max: string;
  mode: PMMode;
  value: string;
}
interface PMState {
  kind: "none" | "flat" | "bands";
  mode: PMMode;
  value: string;
  bands: PMBand[];
}

const PM_EMPTY: PMState = { kind: "none", mode: "percent", value: "", bands: [] };
const AMOUNT_RE = /^\d+(\.\d{1,2})?$/;

function parsePM(json?: string | null): PMState {
  if (!json) return PM_EMPTY;
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    if (o?.kind === "flat") {
      return {
        ...PM_EMPTY,
        kind: "flat",
        mode: o.mode === "fixed" ? "fixed" : "percent",
        value: String(o.value ?? ""),
      };
    }
    if (o?.kind === "bands" && Array.isArray(o.bands)) {
      return {
        ...PM_EMPTY,
        kind: "bands",
        bands: (o.bands as Record<string, unknown>[]).map((b) => ({
          min: String(b.min ?? ""),
          max: String(b.max ?? ""),
          mode: b.mode === "fixed" ? "fixed" : "percent",
          value: String(b.value ?? ""),
        })),
      };
    }
  } catch {
    /* fall through */
  }
  return PM_EMPTY;
}

/** Only bands the user actually started filling. A pristine row = "not a policy". */
function filledBands(s: PMState): PMBand[] {
  return s.bands.filter(
    (b) => b.min.trim() !== "" || b.max.trim() !== "" || b.value.trim() !== "",
  );
}

/**
 * The JSON string the save mutation carries. An empty flat value or an empty
 * band list serialises to `{"kind":"none"}` — clearing the policy, never an
 * error. The server re-validates a real policy.
 */
function serializePM(s: PMState): string {
  if (s.kind === "flat" && s.value.trim() !== "") {
    return JSON.stringify({ kind: "flat", mode: s.mode, value: s.value.trim() });
  }
  if (s.kind === "bands") {
    const bands = filledBands(s).map((b) => ({
      min: b.min.trim(),
      max: b.max.trim(),
      mode: b.mode,
      value: b.value.trim(),
    }));
    if (bands.length > 0) return JSON.stringify({ kind: "bands", bands });
  }
  return JSON.stringify({ kind: "none" });
}

/**
 * Blocking error, or null. Only things that would make the SERVER 500 are
 * flagged — a bad number in a band, a reversed band, an overlap. An empty flat
 * value or an empty band list is not an error, it just clears the policy.
 */
function pmError(s: PMState): string | null {
  if (s.kind !== "bands") return null;
  const rows = filledBands(s).map((b) => ({
    ...b,
    lo: Number(b.min),
    hi: Number(b.max),
  }));
  for (const b of rows) {
    if (![b.min, b.max, b.value].every((v) => AMOUNT_RE.test(v.trim()))) {
      return "Every band needs a min, a max and a value (numbers, ≤ 2 decimals).";
    }
    if (b.hi < b.lo) return `Band ${b.min}–${b.max}: the maximum is below the minimum.`;
  }
  const sorted = [...rows].sort((a, b) => a.lo - b.lo);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].lo <= sorted[i - 1].hi) {
      return `Bands ${sorted[i - 1].min}–${sorted[i - 1].max} and ${sorted[i].min}–${sorted[i].max} overlap.`;
    }
  }
  return null;
}

/** The compact summary shown in the table column. */
function primaryMarginLabel(json?: string | null): string {
  if (!json) return "—";
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    if (o?.kind === "flat") {
      return o.mode === "fixed" ? `+${String(o.value)}` : `+${String(o.value)}%`;
    }
    if (o?.kind === "bands" && Array.isArray(o.bands)) {
      const n = o.bands.length;
      return `${n} band${n === 1 ? "" : "s"}`;
    }
  } catch {
    /* fall through */
  }
  return "—";
}

export default function MarginProfilesPage() {
  const isAgency = useDashboardUser()?.roleKey === "agency"; // 128 — read-only own rows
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
        key: "merchantId",
        label: "Type",
        // 116: PUBLIC = the drop-shipping policy; PRIVATE = one Services merchant's own.
        render: (r) =>
          r.agencyId ? (
            <Pill tone="warning">Agency · {r.agencyLabel ?? `#${r.agencyId}`}</Pill>
          ) : r.merchantId ? (
            <Pill tone="info">Private · {r.merchantLabel ?? `#${r.merchantId}`}</Pill>
          ) : (
            <Pill tone="success">Public · Drop-shipping</Pill>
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
      {
        // 043 — the PRIMARY (drop-shipping) policy, applied to `cost + operation`.
        key: "primaryMargin",
        label: "Primary",
        align: "end",
        render: (r) => {
          const label = primaryMarginLabel(r.primaryMargin);
          return label === "—" ? (
            <span className="text-xs text-[var(--text-muted)]">—</span>
          ) : (
            <Pill tone="neutral">{label}</Pill>
          );
        },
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
        load={isAgency ? loadAgencyMarginProfiles : loadMarginProfiles}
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
  /** 116: "public" (drop-shipping) | "private" (one Services merchant) | "agency" (128). */
  profileType: string;
  merchantId: string;
  agencyId: string;
  merchantProfit: string;
  systemFee: string;
  autoUplift: string;
}

const SCHEMA: FormSchema<Values> = {
  countryId: { label: "Country", rules: [required()] },
  profileType: { label: "Profile type", rules: [required()] },
  merchantId: { label: "Merchant", rules: [] },
  agencyId: { label: "Agency", rules: [] },
  // `decimal` is whenPresent — an empty amount PASSES, which is right: a
  // half-filled profile is a legitimate draft, refused only where the order
  // path needs it.
  merchantProfit: { label: "Merchant profit", rules: [decimal(2)] },
  systemFee: { label: "System fee", rules: [decimal(2)] },
  autoUplift: { label: "Auto uplift", rules: [decimal(2)] },
};

const EMPTY: Values = {
  countryId: "",
  profileType: "public",
  merchantId: "",
  agencyId: "",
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
    profileType: row.agencyId ? "agency" : row.merchantId ? "private" : "public",
    merchantId: row.merchantId ?? "",
    agencyId: row.agencyId ?? "",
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
  const [agencyOptions, setAgencyOptions] = React.useState<AgencyOption[]>([]);
  React.useEffect(() => {
    if (!open) return;
    fetchAgencyOptions().then(setAgencyOptions).catch(() => setAgencyOptions([]));
  }, [open]);

  // PRIMARY policy (043) lives OUTSIDE the schema — its bands are a dynamic list
  // `useEntityForm` does not model. Kept in a ref so the form's `onSubmit`
  // closure always reads the current value.
  const [pm, setPm] = React.useState<PMState>(PM_EMPTY);
  const pmRef = React.useRef(pm);
  React.useEffect(() => {
    pmRef.current = pm;
  }, [pm]);
  const pmErr = pmError(pm);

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
        ...(v.profileType === "private" && v.merchantId ? { merchantId: v.merchantId } : {}),
        ...(v.profileType === "agency" && v.agencyId ? { agencyId: v.agencyId } : {}),
        merchantProfit: v.merchantProfit.trim(),
        systemFee: v.systemFee.trim(),
        autoUplift: v.autoUplift.trim(),
        primaryMargin: serializePM(pmRef.current),
      });
    },
  });

  // 116: merchants are server-searched (the list is unbounded).
  const [merchants, setMerchants] = React.useState<Array<{ id: string; label: string }>>([]);
  const [merchantLabel, setMerchantLabel] = React.useState("");
  const searchMerchants = React.useCallback((q: string) => {
    fetchOrderMarketers(q)
      .then(setMerchants)
      .catch(() => setMerchants([]));
  }, []);
  React.useEffect(() => {
    if (open) searchMerchants("");
  }, [open, searchMerchants]);

  const { reset } = form;
  React.useEffect(() => {
    if (!open) return;
    setMerchantLabel(row?.merchantLabel ?? "");
    Promise.resolve().then(() => {
      reset(seed(row));
      setPm(parsePM(row?.primaryMargin));
    });
  }, [open, row, reset]);

  // `form.submit()` resolves true only on a successful save. Same idiom as
  // CountryFormDialog / LaneFormDialog — the parent's `onSaved` closes the
  // dialog AND bumps the table's refreshKey, so the new row shows without a
  // manual reload.
  const save = async (): Promise<void> => {
    if (pmErr) return;
    if (form.values.profileType === "private" && !form.values.merchantId) {
      notify.error("Pick the merchant this private profile belongs to.");
      return;
    }
    if (form.values.profileType === "agency" && !form.values.agencyId) {
      notify.error("Pick the agency this profile belongs to.");
      return;
    }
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
      size="lg"
      title={isEdit ? "Edit margin profile" : "New margin profile"}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={form.busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={form.busy} disabled={pmErr !== null}>
            Save
          </Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          {...form.field("profileType")}
          label="Profile type"
          value={form.values.profileType}
          onChange={(v) => {
            form.setValue("profileType", v);
            if (v !== "private") form.setValue("merchantId", "");
            if (v !== "agency") form.setValue("agencyId", "");
          }}
          options={[
            { value: "public", label: "Public — Drop-shipping" },
            { value: "private", label: "Private — one Services merchant" },
            { value: "agency", label: "Agency — all of one agency's merchants" },
          ]}
          disabled={isEdit}
        />
        {form.values.profileType === "private" ? (
          <SearchSelectField
            {...form.field("merchantId")}
            label="Merchant"
            value={form.values.merchantId}
            onChange={(v) => {
              form.setValue("merchantId", v);
              setMerchantLabel(merchants.find((m) => m.id === v)?.label ?? "");
            }}
            options={merchants.map((m) => ({ value: m.id, label: m.label }))}
            onSearch={searchMerchants}
            selectedLabel={merchantLabel}
            placeholder="Search a merchant"
            disabled={isEdit}
          />
        ) : null}
        {form.values.profileType === "agency" ? (
          <SelectField
            {...form.field("agencyId")}
            label="Agency"
            value={form.values.agencyId}
            onChange={(v) => form.setValue("agencyId", v)}
            options={[{ value: "", label: "Choose an agency" }, ...agencyOptions.map((a) => ({ value: a.id, label: a.label }))]}
            disabled={isEdit}
          />
        ) : null}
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

      <PrimaryMarginEditor
        state={pm}
        onChange={setPm}
        error={pmErr}
        operationFee={row?.operationFee ?? null}
        currency={row?.currencySymbol ?? row?.currencyCode ?? ""}
      />
    </Modal>
  );
}

/**
 * The PRIMARY (drop-shipping) policy editor (043).
 *
 * `base = product cost + operation`, where `operation = delivery + call-center`
 * for the country (read-only here — it is set on the Country fees form). The
 * policy is applied to `base`:
 *   • none  → a primary line's price is just `base`
 *   • flat  → `base × (1 + %)` or `base + amount`, for every product
 *   • bands → the first band whose range contains `base` decides; the form
 *             refuses overlapping bands, so there is only ever one match
 *
 * The suggested price is rounded to 1 decimal and never sits below `base`.
 */
function PrimaryMarginEditor({
  state,
  onChange,
  error,
  operationFee,
  currency,
}: {
  state: PMState;
  onChange: (s: PMState) => void;
  error: string | null;
  operationFee: string | null;
  currency: string;
}) {
  const setBand = (i: number, patch: Partial<PMBand>): void =>
    onChange({
      ...state,
      bands: state.bands.map((b, j) => (j === i ? { ...b, ...patch } : b)),
    });

  return (
    <section className="mt-5 space-y-3 border-t border-[var(--border)] pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">Primary margin</h3>
        <p className="text-xs text-[var(--text-muted)]">
          Operation fee:{" "}
          {operationFee != null ? (
            <span className="tabular-nums">
              {operationFee} {currency}
            </span>
          ) : (
            <span className="text-danger">not set — primary lines can’t be auto-priced</span>
          )}
        </p>
      </div>

      <p className="text-xs text-[var(--text-muted)]">
        The margin is applied to <strong>product price + operation fee</strong>.
        With <strong>By range</strong>, the range itself is matched on the{" "}
        <strong>product price alone</strong> — the band it lands in decides the
        margin. Leave as “No policy” and a primary line prices at exactly product
        price + operation fee.
      </p>

      {/* kind picker */}
      <div className="inline-flex overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] text-xs font-medium">
        {(["none", "flat", "bands"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => onChange({ ...state, kind: k })}
            className={cn(
              "px-3 py-1.5 transition-colors",
              state.kind === k
                ? "bg-primary-600 text-white"
                : "bg-[var(--surface)] hover:bg-[var(--surface-muted)]",
            )}
          >
            {k === "none" ? "No policy" : k === "flat" ? "Flat" : "By range"}
          </button>
        ))}
      </div>

      {state.kind === "flat" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="Type"
            name="primaryMode"
            value={state.mode}
            onChange={(v) => onChange({ ...state, mode: v as PMMode })}
            options={[
              { value: "percent", label: "Percentage (%)" },
              { value: "fixed", label: `Fixed amount (${currency || "amount"})` },
            ]}
          />
          <TextField
            label={state.mode === "percent" ? "Margin %" : "Margin amount"}
            name="primaryValue"
            value={state.value}
            onChange={(v) => onChange({ ...state, value: v })}
            mode="decimal"
          />
        </div>
      ) : null}

      {state.kind === "bands" ? (
        <div className="space-y-2">
          <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="bg-[var(--surface-muted)]">
                <tr>
                  <th className="p-2 text-start font-medium">Product price from</th>
                  <th className="p-2 text-start font-medium">to</th>
                  <th className="p-2 text-start font-medium">Type</th>
                  <th className="p-2 text-start font-medium">Value</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {state.bands.map((b, i) => (
                  <tr key={i} className="border-t border-[var(--border)]">
                    <td className="p-2">
                      <input
                        inputMode="decimal"
                        value={b.min}
                        onChange={(e) => setBand(i, { min: e.target.value })}
                        className="h-9 w-24 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm tabular-nums outline-none focus:border-primary-500"
                      />
                    </td>
                    <td className="p-2">
                      <input
                        inputMode="decimal"
                        value={b.max}
                        onChange={(e) => setBand(i, { max: e.target.value })}
                        className="h-9 w-24 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm tabular-nums outline-none focus:border-primary-500"
                      />
                    </td>
                    <td className="p-2">
                      <select
                        value={b.mode}
                        onChange={(e) => setBand(i, { mode: e.target.value as PMMode })}
                        className="h-9 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm outline-none focus:border-primary-500"
                      >
                        <option value="percent">%</option>
                        <option value="fixed">{currency || "amount"}</option>
                      </select>
                    </td>
                    <td className="p-2">
                      <input
                        inputMode="decimal"
                        value={b.value}
                        onChange={(e) => setBand(i, { value: e.target.value })}
                        className="h-9 w-24 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2 text-sm tabular-nums outline-none focus:border-primary-500"
                      />
                    </td>
                    <td className="p-2 text-end">
                      <button
                        type="button"
                        onClick={() =>
                          onChange({ ...state, bands: state.bands.filter((_, j) => j !== i) })
                        }
                        className="text-xs text-danger hover:underline"
                      >
                        Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  {/* In-table so it reads as part of the list, and full-width so
                      it is the obvious next action even with zero rows. */}
                  <td colSpan={5} className="p-0">
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          ...state,
                          bands: [
                            ...state.bands,
                            { min: "", max: "", mode: "percent", value: "" },
                          ],
                        })
                      }
                      className="flex w-full items-center justify-center gap-1.5 border-t border-dashed border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5 text-xs font-semibold text-primary-600 transition-colors hover:bg-primary-500/10"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
                        <path d="M12 5v14M5 12h14" />
                      </svg>
                      {state.bands.length === 0 ? "Add the first band" : "Add band"}
                    </button>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : null}

      {error ? <p className="text-xs text-danger">{error}</p> : null}
    </section>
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
