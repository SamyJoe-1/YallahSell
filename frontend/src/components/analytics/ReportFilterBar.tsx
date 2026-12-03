"use client";

import { fetchAgencyOptions } from "@/lib/api/agency";
import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { DatePicker } from "@/components/ui/DatePicker";
import { useI18n } from "@/lib/i18n";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { AsyncField } from "@/components/table/FilterPanel";
import type { FilterDef } from "@/components/table/types";
import { PRESET_LABELS } from "@/lib/analytics/range";
import { fetchDialCodes } from "@/lib/api/geo";
import {
  fetchOrderAgents,
  fetchOrderMarketers,
  searchOrderProducts,
} from "@/lib/api/orders";
import type { DatePresetKey } from "@/lib/analytics/types";
import type { ReportDateField } from "@/lib/api/reports";
import type { ReportData, ReportFilters } from "./useReportFilters";

/**
 * The report filter surface — ONE toggle button, a popup, and a row of
 * removable pills. The same control every list page has (`table/FilterPanel`),
 * forked here because the report pages want a different date-preset set
 * (rolling windows: last 7 / 30 / 90) than the shared `DatePreset` enum, and
 * widening that enum would ripple through every list query and its server args.
 *
 * The popup reuses `table/FilterPanel`'s `AsyncField` combobox verbatim for the
 * four entity filters, so "type to search markets / merchant / product / agent"
 * behaves identically to the rest of the app.
 */

const PRESETS: DatePresetKey[] = [
  "last_7",
  "last_30",
  "last_90",
  "this_month",
  "last_month",
  "this_year",
  "custom_date",
  "custom",
];

const DATE_FIELD_OPTIONS: { value: ReportDateField; label: string }[] = [
  { value: "CREATION", label: "Creation date" },
  { value: "MODIFICATION", label: "Modification date" },
  { value: "ASSIGNED", label: "Assigned date" },
  { value: "DELIVERED", label: "Delivered date" },
  { value: "CANCELLED", label: "Cancelled date" },
  { value: "RETURNED", label: "Returned date" },
];
const dateFieldLabel = (v: ReportDateField): string =>
  DATE_FIELD_OPTIONS.find((o) => o.value === v)?.label ?? v;

type OrderTypeOption = { value: NonNullable<ReportFilters["type"]> | ""; label: string };
const ORDER_TYPE_OPTIONS: Array<OrderTypeOption | { label: string; options: OrderTypeOption[] }> = [
  { value: "", label: "All types" },
  { value: "drop_shipping", label: "Dropshipping" },
  {
    label: "Services",
    options: [
      { value: "services", label: "Services (all)" },
      { value: "call_center", label: "Call center" },
      { value: "logistic", label: "Logistic" },
      { value: "full_operation", label: "All" },
    ],
  },
];
const orderTypeLabel = (v: string): string => {
  for (const o of ORDER_TYPE_OPTIONS) {
    if ("options" in o) {
      const hit = o.options.find((x) => x.value === v);
      if (hit) return hit.label;
    } else if (o.value === v) return o.label;
  }
  return v;
};

/** A session-lived value→label cache shared by every popup instance. */
const labelCache = new Map<string, string>();
const remember = (k: string, label: string): void => {
  labelCache.set(k, label);
};

export function ReportFilterBar({ data }: { data: ReportData }) {
  const { filters, setFilters, clearFilter, reset, activeCount, dirty, defaultPreset, supportsOrderIds } = data;
  const [open, setOpen] = React.useState(false);

  // A merchant (`reports.viewOwn`, not `reports.view`) only ever sees his own
  // rows — the backend forces it — so "filter by Merchant" and "filter by
  // Agent" are both controls with one possible answer. Staff (`reports.view`)
  // keep them; for a merchant the fields and their pills are hidden.
  const user = useDashboardUser();
  const staffScope =
    !!user?.permissions?.includes("reports.view") ||
    !!user?.permissions?.includes("reports.viewAgency");

  // Preload the market list once so its pills resolve to names on first paint.
  React.useEffect(() => {
    fetchDialCodes()
      .then((list) => {
        for (const d of list) remember(`cc:${d.code}`, d.nameEn);
      })
      .catch(() => undefined);
  }, []);

  const pills = React.useMemo(
    () => buildPills(filters, staffScope, defaultPreset),
    [filters, staffScope, defaultPreset],
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={() => setOpen(true)}
        aria-expanded={open}
      >
        <FilterIcon />
        Filters
        {activeCount > 0 && (
          <span className="ms-1 rounded-full bg-primary-600 px-1.5 text-[10px] font-bold text-white">
            {activeCount}
          </span>
        )}
      </Button>

      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
        {pills.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => clearFilter(p.filterKey)}
            className="inline-flex max-w-[18rem] items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs hover:border-danger hover:text-danger"
            title="Remove this filter"
          >
            <span className="truncate">{p.text}</span>
            <span aria-hidden="true">✕</span>
          </button>
        ))}
        {dirty && (
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-danger/40 bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger hover:bg-danger/15"
          >
            <XIcon />
            Clear filters
          </button>
        )}
      </div>

      {open && (
        <FilterPopup
          filters={filters}
          staffScope={staffScope}
          defaultPreset={defaultPreset}
          supportsOrderIds={supportsOrderIds}
          onClose={() => setOpen(false)}
          onApply={(next) => {
            setFilters(next);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

/** Any mix of commas, spaces and newlines → unique numeric ids, capped at 2000. */
function parseIds(text: string): string[] {
  return [...new Set(text.split(/[^0-9]+/).filter((i) => i.length > 0 && i.length <= 18))].slice(0, 2000);
}

// ── pills ──────────────────────────────────────────────────────────────────

interface Pill {
  key: string;
  filterKey: keyof ReportFilters | "date";
  text: string;
}

function buildPills(
  f: ReportFilters,
  staffScope = true,
  defaultPreset: ReportFilters["preset"] = "last_30",
): Pill[] {
  const out: Pill[] = [];
  if (f.preset !== defaultPreset) {
    const label =
      f.preset === "custom_date" && f.from
        ? f.from
        : f.preset === "custom" && f.from && f.to
          ? `${f.from} → ${f.to}`
          : PRESET_LABELS[f.preset];
    out.push({ key: "date", filterKey: "date", text: `Period: ${label}` });
  }
  if (f.dateField !== "CREATION") {
    out.push({
      key: "df",
      filterKey: "dateField",
      text: `Date type: ${dateFieldLabel(f.dateField)}`,
    });
  }
  if (f.countries.length > 0) {
    const names = f.countries
      .map((c) => labelCache.get(`cc:${c}`) ?? c)
      .join(", ");
    out.push({ key: "cc", filterKey: "countries", text: `Markets: ${names}` });
  }
  if (f.merchantId && staffScope) {
    out.push({
      key: "merchant",
      filterKey: "merchantId",
      text: `Merchant: ${labelCache.get(`m:${f.merchantId}`) ?? `#${f.merchantId}`}`,
    });
  }
  if (f.agencyId && staffScope) {
    out.push({
      key: "agency",
      filterKey: "agencyId",
      text: `Agency: ${labelCache.get(`ag:${f.agencyId}`) ?? `#${f.agencyId}`}`,
    });
  }
  if (f.productId) {
    out.push({
      key: "product",
      filterKey: "productId",
      text: `Product: ${labelCache.get(`p:${f.productId}`) ?? `#${f.productId}`}`,
    });
  }
  if (f.agentId && staffScope) {
    out.push({
      key: "agent",
      filterKey: "agentId",
      text: `Agent: ${labelCache.get(`a:${f.agentId}`) ?? `#${f.agentId}`}`,
    });
  }
  if (f.type) {
    out.push({ key: "type", filterKey: "type", text: `Type: ${orderTypeLabel(f.type)}` });
  }
  if (f.orderIds && f.orderIds.length > 0) {
    out.push({
      key: "ids",
      filterKey: "orderIds",
      text: `Order IDs: ${f.orderIds.length}`,
    });
  }
  return out;
}

// ── popup ──────────────────────────────────────────────────────────────────

const ENTITY_DEFS: FilterDef[] = [
  {
    key: "countries",
    label: "Markets",
    kind: "tagselect",
    loadOptions: async (q) => {
      const list = await fetchDialCodes();
      const ql = q.toLowerCase();
      return list
        .filter(
          (d) =>
            !ql ||
            d.nameEn.toLowerCase().includes(ql) ||
            d.code.toLowerCase().includes(ql),
        )
        .slice(0, 40)
        .map((d) => {
          remember(`cc:${d.code}`, d.nameEn);
          return { value: d.code, label: `${d.nameEn} (${d.code})` };
        });
    },
    resolveLabel: (v) => labelCache.get(`cc:${v}`),
  },
  {
    key: "merchantId",
    label: "Merchant",
    kind: "asyncselect",
    loadOptions: async (q) => {
      const rows = await fetchOrderMarketers(q);
      return rows.map((m) => {
        remember(`m:${m.id}`, m.label);
        return { value: m.id, label: m.label };
      });
    },
    resolveLabel: (v) => labelCache.get(`m:${v}`),
  },
  {
    key: "agencyId",
    label: "Agency",
    kind: "asyncselect",
    loadOptions: async (q) => {
      const ql = q.trim().toLowerCase();
      const rows = await fetchAgencyOptions();
      return rows
        .filter((a) => !ql || a.label.toLowerCase().includes(ql))
        .slice(0, 50)
        .map((a) => {
          remember(`ag:${a.id}`, a.label);
          return { value: a.id, label: a.label };
        });
    },
    resolveLabel: (v) => labelCache.get(`ag:${v}`),
  },
  {
    key: "productId",
    label: "Product",
    kind: "asyncselect",
    loadOptions: async (q) => {
      const rows = await searchOrderProducts(q);
      return rows.map((p) => {
        const label = p.titleEn || p.titleAr;
        remember(`p:${p.productId}`, label);
        return { value: String(p.productId), label };
      });
    },
    resolveLabel: (v) => labelCache.get(`p:${v}`),
  },
  {
    key: "agentId",
    label: "Agent",
    kind: "asyncselect",
    loadOptions: async (q) => {
      const rows = await fetchOrderAgents();
      const ql = q.toLowerCase();
      return rows
        .filter((a) => !ql || a.label.toLowerCase().includes(ql))
        .map((a) => {
          remember(`a:${a.id}`, a.label);
          return { value: a.id, label: a.label };
        });
    },
    resolveLabel: (v) => labelCache.get(`a:${v}`),
  },
];

function FilterPopup({
  filters,
  staffScope,
  defaultPreset,
  supportsOrderIds,
  onClose,
  onApply,
}: {
  filters: ReportFilters;
  staffScope: boolean;
  defaultPreset: ReportFilters["preset"];
  supportsOrderIds: boolean;
  onClose: () => void;
  onApply: (next: Partial<ReportFilters>) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = React.useState<ReportFilters>(filters);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const [idsText, setIdsText] = React.useState((filters.orderIds ?? []).join(String.fromCharCode(10)));

  const set = <K extends keyof ReportFilters>(
    k: K,
    v: ReportFilters[K],
  ): void => setDraft((d) => ({ ...d, [k]: v }));

  // AsyncField speaks the FilterPanel draft dialect (string | string[]).
  const entityDraft: Record<string, string | string[] | undefined> = {
    countries: draft.countries,
    merchantId: draft.merchantId,
    agencyId: draft.agencyId,
    productId: draft.productId,
    agentId: draft.agentId,
  };

  const body = (
    <>
      <div
        className="fixed inset-0 z-[90] bg-black/30 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Report filters"
        style={{ insetInlineStart: "max(0.75rem, var(--cs-shell-inset, 0px))" }}
        className={cn(
          "fixed inset-x-3 top-16 z-[91] mx-auto flex max-h-[80vh] w-auto max-w-2xl flex-col overflow-hidden",
          "rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] shadow-2xl",
        )}
      >
        <header className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3">
          <h2 className="text-sm font-semibold">Filters</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[var(--text-body)] hover:bg-[var(--surface-muted)]"
            aria-label="Close"
          >
            ✕
          </button>
        </header>

        <div className="grid gap-4 overflow-y-auto p-5 sm:grid-cols-2">
          {/* Date range + date type */}
          <div className="sm:col-span-2 grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel>Date range</FieldLabel>
              <Select
                value={{
                  value: draft.preset,
                  label:
                    PRESET_LABELS[draft.preset] ?? draft.preset,
                }}
                onChange={(o) =>
                  o && set("preset", o.value as DatePresetKey)
                }
                options={PRESETS.map((p) => ({
                  value: p,
                  label: PRESET_LABELS[p] ?? p,
                }))}
                isSearchable
                aria-label="Date range"
              />
            </div>
            <div>
              <FieldLabel>Date type</FieldLabel>
              <Select
                value={{
                  value: draft.dateField,
                  label: dateFieldLabel(draft.dateField),
                }}
                onChange={(o) =>
                  o && set("dateField", o.value as ReportDateField)
                }
                options={DATE_FIELD_OPTIONS}
                isSearchable
                aria-label="Date type"
              />
            </div>
            {draft.preset === "custom_date" && (
              <div className="sm:col-span-2">
                <DatePicker
                  value={draft.from}
                  onChange={(v) => {
                    set("from", v ?? "");
                    set("to", v ?? "");
                  }}
                  placeholder="Date"
                  aria-label="Date"
                />
              </div>
            )}
            {draft.preset === "custom" && (
              <div className="sm:col-span-2 grid grid-cols-2 gap-2">
                <DatePicker
                  value={draft.from}
                  onChange={(v) => set("from", v ?? "")}
                  max={draft.to || undefined}
                  placeholder="From"
                  aria-label="From date"
                />
                <DatePicker
                  value={draft.to}
                  onChange={(v) => set("to", v ?? "")}
                  min={draft.from || undefined}
                  placeholder="To"
                  aria-label="To date"
                />
              </div>
            )}
          </div>

          {/* Markets → Product → Merchant → Agent, two per row, no field
              spanning the full width. Merchant AND Agent are dropped for a
              merchant viewer — his reports are his own rows only, so neither
              is a question he can ask. */}
          <div>
            <FieldLabel>Markets</FieldLabel>
            <AsyncField
              filter={ENTITY_DEFS[0]}
              multi
              value={draft.countries}
              onChange={(v) => set("countries", (v as string[]) ?? [])}
              draft={entityDraft}
              depValue={undefined}
              t={t}
            />
          </div>

          {(
            [
              ["productId", 3],
              ["merchantId", 1],
              ["agencyId", 2],
              ["agentId", 4],
            ] as const
          )
            .filter(
              ([key]) =>
                staffScope || (key !== "merchantId" && key !== "agentId" && key !== "agencyId"),
            )
            .map(([key, defIdx]) => (
              <div key={key}>
                <FieldLabel>{ENTITY_DEFS[defIdx].label}</FieldLabel>
                <AsyncField
                  filter={ENTITY_DEFS[defIdx]}
                  multi={false}
                  value={draft[key]}
                  onChange={(v) => set(key, (v as string) || undefined)}
                  draft={entityDraft}
                  depValue={undefined}
                  t={t}
                />
              </div>
            ))}

          <div>
            <FieldLabel>Type</FieldLabel>
            <Select
              value={{
                value: draft.type ?? "",
                label: orderTypeLabel(draft.type ?? ""),
              }}
              onChange={(o) =>
                set("type", o && o.value ? (o.value as ReportFilters["type"]) : undefined)
              }
              options={ORDER_TYPE_OPTIONS}
              aria-label="Order type"
            />
          </div>

          {supportsOrderIds && (
          <div>
            <FieldLabel>Filters</FieldLabel>
            <input
              type="search"
              className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
              placeholder="Searching..."
              aria-label="Order IDs"
              value={idsText}
              onChange={(e) => setIdsText(e.target.value)}
            />
          </div>
          )}
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3">
          <button
            type="button"
            onClick={() => {
              setDraft({
                preset: defaultPreset,
                from: "",
                to: "",
                dateField: "CREATION",
                countries: [],
                merchantId: undefined,
                agencyId: undefined,
                productId: undefined,
                agentId: undefined,
                type: undefined,
                orderIds: [],
              });
              setIdsText("");
            }}
            className="text-xs font-medium text-[var(--text-muted)] hover:text-danger"
          >
            Clear all
          </button>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() =>
                onApply({
                  preset: draft.preset,
                  from: draft.from,
                  to: draft.to,
                  dateField: draft.dateField,
                  countries: draft.countries,
                  merchantId: draft.merchantId,
                  agencyId: draft.agencyId,
                  productId: draft.productId,
                  agentId: draft.agentId,
                  type: draft.type,
                  orderIds: parseIds(idsText),
                })
              }
            >
              Apply
            </Button>
          </div>
        </footer>
      </div>
    </>
  );

  return typeof document === "undefined"
    ? null
    : createPortal(body, document.body);
}

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
      {children}
    </label>
  );
}

function FilterIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M3 5h18M6 12h12M10 19h4"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function XIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M18 6 6 18M6 6l12 12"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
