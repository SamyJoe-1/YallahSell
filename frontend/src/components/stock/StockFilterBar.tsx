"use client";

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
import { fetchOrderMarketers } from "@/lib/api/orders";
import { fetchAgencyOptions } from "@/lib/api/agency";
import { searchStockProducts, searchStockSkus } from "@/lib/api/stock-report";
import type { DatePresetKey, ResolvedRange } from "@/lib/analytics/types";
import type {
  StockLevelFilter,
  StockSaleTypeFilter,
} from "@/lib/api/stock-report";
import type { StockFilterData, StockFilters } from "./useStockFilters";

/**
 * The Stock Management filter surface — ONE toggle button, a popup, a row of
 * removable pills. Same control the report pages have (forked from
 * `ReportFilterBar`), with the fields this page needs on top of the shared set:
 * an Order-IDs box, a Stock-level bucket and a SKU multi-select.
 */

const PRESETS: DatePresetKey[] = [
  "today",
  "yesterday",
  "last_7",
  "last_30",
  "last_90",
  "this_month",
  "last_month",
  "this_year",
  "custom_date",
  "custom",
];

const LEVEL_OPTIONS: { value: StockLevelFilter; label: string }[] = [
  { value: "ALL", label: "All stock" },
  { value: "OUT", label: "Out of stock" },
  { value: "GT0", label: "Higher than 0" },
  { value: "LT15", label: "Lower than 15" },
  { value: "LT30", label: "Lower than 30" },
  { value: "LT50", label: "Lower than 50" },
  { value: "GT100", label: "Higher than 100" },
];
const TYPE_OPTIONS: { value: StockSaleTypeFilter | "ALL"; label: string }[] = [
  { value: "ALL", label: "All types" },
  { value: "DROPSHIPPING", label: "Drop-shipping" },
  { value: "SERVICES", label: "Services" },
];
const typeLabel = (v: StockSaleTypeFilter | undefined): string =>
  TYPE_OPTIONS.find((o) => o.value === (v ?? "ALL"))?.label ?? "All types";

const ORDERED_OPTIONS = [
  { value: "ALL", label: "All" },
  { value: "YES", label: "Yes" },
  { value: "NO", label: "No" },
];
const orderedOption = (v: boolean | undefined) =>
  ORDERED_OPTIONS[v == null ? 0 : v ? 1 : 2];

const levelLabel =(v: StockLevelFilter): string =>
  LEVEL_OPTIONS.find((o) => o.value === v)?.label ?? v;

const labelCache = new Map<string, string>();
const remember = (k: string, label: string): void => {
  labelCache.set(k, label);
};

export function StockFilterBar({
  data,
}: {
  data: StockFilterData;
  range: ResolvedRange;
}) {
  const { filters, setFilters, clearFilter, reset, activeCount, dirty } = data;
  const [open, setOpen] = React.useState(false);

  const user = useDashboardUser();
  const staffScope =
    !!user?.permissions?.includes("reports.view") ||
    !!user?.permissions?.includes("reports.viewAgency");

  React.useEffect(() => {
    fetchDialCodes()
      .then((list) => {
        for (const d of list) remember(`cc:${d.code}`, d.nameEn);
      })
      .catch(() => undefined);
  }, []);

  const pills = React.useMemo(
    () => buildPills(filters, staffScope),
    [filters, staffScope],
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
            className="inline-flex max-w-[20rem] items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs hover:border-danger hover:text-danger"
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

// ── pills ──────────────────────────────────────────────────────────────────

interface Pill {
  key: string;
  filterKey: keyof StockFilters | "date";
  text: string;
}

function buildPills(f: StockFilters, staffScope: boolean): Pill[] {
  const out: Pill[] = [];
  if (f.preset !== "last_30") {
    const label =
      f.preset === "custom_date" && f.from
        ? f.from
        : f.preset === "custom" && f.from && f.to
          ? `${f.from} → ${f.to}`
          : PRESET_LABELS[f.preset];
    out.push({ key: "date", filterKey: "date", text: `Period: ${label}` });
  }
  if (f.countries.length > 0) {
    const names = f.countries
      .map((c) => labelCache.get(`cc:${c}`) ?? c)
      .join(", ");
    out.push({ key: "cc", filterKey: "countries", text: `Markets: ${names}` });
  }
  if (f.agencyId && staffScope) {
    out.push({
      key: "agency",
      filterKey: "agencyId",
      text: `Agency: ${labelCache.get(`ag:${f.agencyId}`) ?? `#${f.agencyId}`}`,
    });
  }
  if (f.merchantId && staffScope) {
    out.push({
      key: "merchant",
      filterKey: "merchantId",
      text: `Merchant: ${labelCache.get(`m:${f.merchantId}`) ?? `#${f.merchantId}`}`,
    });
  }
  if (f.productId) {
    out.push({
      key: "product",
      filterKey: "productId",
      text: `Product: ${labelCache.get(`p:${f.productId}`) ?? `#${f.productId}`}`,
    });
  }
  if (f.skuIds.length > 0) {
    const names = f.skuIds
      .map((s) => labelCache.get(`sku:${s}`) ?? `#${s}`)
      .join(", ");
    out.push({ key: "sku", filterKey: "skuIds", text: `SKUs: ${names}` });
  }
  if (f.orderIds.length > 0) {
    out.push({
      key: "oid",
      filterKey: "orderIds",
      text: `Orders: ${f.orderIds.slice(0, 6).join(", ")}${f.orderIds.length > 6 ? ` +${f.orderIds.length - 6}` : ""}`,
    });
  }
  if (f.saleType) {
    out.push({
      key: "type",
      filterKey: "saleType",
      text: `Type: ${typeLabel(f.saleType)}`,
    });
  }
  if (f.hasOrders != null) {
    out.push({
      key: "ordered",
      filterKey: "hasOrders",
      text: `Active Orders: ${orderedOption(f.hasOrders).label}`,
    });
  }
  if (f.stockLevel !== "ALL") {
    out.push({
      key: "lvl",
      filterKey: "stockLevel",
      text: `Stock level: ${levelLabel(f.stockLevel)}`,
    });
  }
  return out;
}

// ── popup ──────────────────────────────────────────────────────────────────

const ENTITY_DEFS: Record<string, FilterDef> = {
  countries: {
    key: "countries",
    label: "Markets",
    kind: "tagselect",
    loadOptions: async (q: string) => {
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
    resolveLabel: (v: string) => labelCache.get(`cc:${v}`),
  },
  agencyId: {
    key: "agencyId",
    label: "Agency",
    kind: "asyncselect",
    loadOptions: async (q: string) => {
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
    resolveLabel: (v: string) => labelCache.get(`ag:${v}`),
  },
  merchantId: {
    key: "merchantId",
    label: "Merchant",
    kind: "asyncselect",
    loadOptions: async (q: string) => {
      const rows = await fetchOrderMarketers(q);
      return rows.map((m) => {
        remember(`m:${m.id}`, m.label);
        return { value: m.id, label: m.label };
      });
    },
    resolveLabel: (v: string) => labelCache.get(`m:${v}`),
  },
  productId: {
    key: "productId",
    label: "Product",
    kind: "asyncselect",
    loadOptions: async (q: string) => {
      const rows = await searchStockProducts(q);
      return rows.map((p) => {
        remember(`p:${p.id}`, p.title);
        return { value: p.id, label: p.title };
      });
    },
    resolveLabel: (v: string) => labelCache.get(`p:${v}`),
  },
  skuIds: {
    key: "skuIds",
    label: "SKUs",
    kind: "asyncmultiselect",
    loadOptions: async (q: string) => {
      const rows = await searchStockSkus(q);
      return rows.map((s) => {
        const label = `${s.code}${s.variety ? ` · ${s.variety}` : ""} — ${s.productTitle}`;
        remember(`sku:${s.id}`, `${s.code}`);
        return { value: s.id, label };
      });
    },
    resolveLabel: (v: string) => labelCache.get(`sku:${v}`),
  },
};

function FilterPopup({
  filters,
  staffScope,
  onClose,
  onApply,
}: {
  filters: StockFilters;
  staffScope: boolean;
  onClose: () => void;
  onApply: (next: Partial<StockFilters>) => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = React.useState<StockFilters>(filters);
  const [orderText, setOrderText] = React.useState(filters.orderIds.join(", "));

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = <K extends keyof StockFilters>(
    k: K,
    v: StockFilters[K],
  ): void => setDraft((d) => ({ ...d, [k]: v }));

  const entityDraft: Record<string, string | string[] | undefined> = {
    countries: draft.countries,
    merchantId: draft.merchantId,
    agencyId: draft.agencyId,
    productId: draft.productId,
    skuIds: draft.skuIds,
  };

  const parsedOrderIds = React.useMemo(
    () =>
      [
        ...new Set(
          orderText
            .split(/[,\s]+/)
            .map((s) => Number(s.trim()))
            .filter((n) => Number.isInteger(n) && n > 0),
        ),
      ],
    [orderText],
  );

  const apply = (): void => {
    onApply({
      preset: draft.preset,
      from: draft.from,
      to: draft.to,
      countries: draft.countries,
      merchantId: draft.merchantId,
      agencyId: draft.agencyId,
      productId: draft.productId,
      skuIds: draft.skuIds,
      orderIds: parsedOrderIds,
      saleType: draft.saleType,
      hasOrders: draft.hasOrders,
      stockLevel: draft.stockLevel,
    });
  };

  const clearAll = (): void => {
    setOrderText("");
    setDraft({
      preset: "last_30",
      from: "",
      to: "",
      countries: [],
      merchantId: undefined,
      agencyId: undefined,
      productId: undefined,
      skuIds: [],
      orderIds: [],
      saleType: undefined,
      hasOrders: undefined,
      stockLevel: "ALL",
    });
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
        aria-label="Stock Management filters"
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
          {/* Date range */}
          <div>
            <FieldLabel>Date range</FieldLabel>
            <Select
              value={{
                value: draft.preset,
                label: PRESET_LABELS[draft.preset] ?? draft.preset,
              }}
              onChange={(o) => o && set("preset", o.value as DatePresetKey)}
              options={PRESETS.map((p) => ({
                value: p,
                label: PRESET_LABELS[p] ?? p,
              }))}
              isSearchable
              aria-label="Date range"
            />
          </div>

          {/* Type */}
          <div>
            <FieldLabel>Type</FieldLabel>
            <Select
              value={{
                value: draft.saleType ?? "ALL",
                label: typeLabel(draft.saleType),
              }}
              onChange={(o) =>
                o &&
                set(
                  "saleType",
                  o.value === "ALL" ? undefined : (o.value as StockSaleTypeFilter),
                )
              }
              options={TYPE_OPTIONS}
              aria-label="Type"
            />
          </div>

          {/* Stock level */}
          <div>
            <FieldLabel>Stock level</FieldLabel>
            <Select
              value={{
                value: draft.stockLevel,
                label: levelLabel(draft.stockLevel),
              }}
              onChange={(o) =>
                o && set("stockLevel", o.value as StockLevelFilter)
              }
              options={LEVEL_OPTIONS}
              aria-label="Stock level"
            />
          </div>

          {/* Active Orders */}
          <div>
            <FieldLabel>Active Orders</FieldLabel>
            <Select
              value={orderedOption(draft.hasOrders)}
              onChange={(o) =>
                o &&
                set("hasOrders", o.value === "ALL" ? undefined : o.value === "YES")
              }
              options={ORDERED_OPTIONS}
              aria-label="Active Orders"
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

          <div>
            <FieldLabel>Markets</FieldLabel>
            <AsyncField
              filter={ENTITY_DEFS.countries}
              multi
              value={draft.countries}
              onChange={(v) => set("countries", (v as string[]) ?? [])}
              draft={entityDraft}
              depValue={undefined}
              t={t}
            />
          </div>

          {staffScope && (
            <div>
              <FieldLabel>Agency</FieldLabel>
              <AsyncField
                filter={ENTITY_DEFS.agencyId}
                multi={false}
                value={draft.agencyId}
                onChange={(v) => set("agencyId", (v as string) || undefined)}
                draft={entityDraft}
                depValue={undefined}
                t={t}
              />
            </div>
          )}
          {staffScope && (
            <div>
              <FieldLabel>Merchant</FieldLabel>
              <AsyncField
                filter={ENTITY_DEFS.merchantId}
                multi={false}
                value={draft.merchantId}
                onChange={(v) => set("merchantId", (v as string) || undefined)}
                draft={entityDraft}
                depValue={undefined}
                t={t}
              />
            </div>
          )}

          <div>
            <FieldLabel>Product</FieldLabel>
            <AsyncField
              filter={ENTITY_DEFS.productId}
              multi={false}
              value={draft.productId}
              onChange={(v) => set("productId", (v as string) || undefined)}
              draft={entityDraft}
              depValue={undefined}
              t={t}
            />
          </div>

          <div>
            <FieldLabel>SKUs</FieldLabel>
            <AsyncField
              filter={ENTITY_DEFS.skuIds}
              multi
              value={draft.skuIds}
              onChange={(v) => set("skuIds", (v as string[]) ?? [])}
              draft={entityDraft}
              depValue={undefined}
              t={t}
            />
          </div>

          <div>
            <FieldLabel>Orders ID</FieldLabel>
            <input
              type="text"
              value={orderText}
              onChange={(e) => setOrderText(e.target.value)}
              placeholder="Orders ID"
              className="h-9 w-full rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12.5px] text-[var(--text)] focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
            />
          </div>
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-3">
          <button
            type="button"
            onClick={clearAll}
            className="text-xs font-medium text-[var(--text-muted)] hover:text-danger"
          >
            Clear all
          </button>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" onClick={apply}>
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
