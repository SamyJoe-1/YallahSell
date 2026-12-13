"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { iso, resolveRange } from "@/lib/analytics/range";
import type { DatePresetKey, ResolvedRange } from "@/lib/analytics/types";
import type {
  StockLevelFilter,
  StockReportFilterInput,
  StockSaleTypeFilter,
} from "@/lib/api/stock-report";

/**
 * Stock Management filter state — ONE shared filter for both tables, stored in
 * the URL so the view is a link (same principle as `useReportFilters`, minus
 * the report pages' mock-series baggage and the `dateField` picker: a stock
 * MOVEMENT has exactly one timestamp).
 *
 * `router.replace` with `scroll: false` — changing a filter is not a new place
 * in history, and re-anchoring to the top on every change makes the lower table
 * unusable.
 */

export interface StockFilters {
  preset: DatePresetKey;
  /** ISO `YYYY-MM-DD`, only meaningful when `preset` is `custom` or `custom_date`. */
  from: string;
  to: string;
  /** ISO-3166 alpha-2 codes. Empty = every market. */
  countries: string[];
  merchantId?: string;
  agencyId?: string;
  productId?: string;
  /** SKU ids. */
  skuIds: string[];
  /** Numeric order ids. */
  orderIds: number[];
  /** Undefined = both Drop-shipping and Services. */
  saleType?: StockSaleTypeFilter;
  /** true = ordered at least once (all time), false = never. Undefined = all. */
  hasOrders?: boolean;
  stockLevel: StockLevelFilter;
}

const OWNED_KEYS = [
  "type",
  "date",
  "from",
  "to",
  "cc",
  "merchant",
  "agency",
  "product",
  "sku",
  "oid",
  "lvl",
  "ordered",
] as const;

const DEFAULT_PRESET: DatePresetKey = "last_30";
const DEFAULT_LEVEL: StockLevelFilter = "ALL";
const LEVELS: StockLevelFilter[] = [
  "ALL",
  "OUT",
  "GT0",
  "LT15",
  "LT30",
  "LT50",
  "GT100",
];

function parseFilters(params: URLSearchParams): StockFilters {
  const preset = (params.get("date") ?? DEFAULT_PRESET) as DatePresetKey;
  const countries = (params.get("cc") ?? "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{2}$/.test(c));
  const skuIds = (params.get("sku") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^\d+$/.test(s));
  const orderIds = (params.get("oid") ?? "")
    .split(/[,\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  const lvlRaw = (params.get("lvl") ?? "").toUpperCase() as StockLevelFilter;
  const typeRaw = (params.get("type") ?? "").toUpperCase();
  const ordered = params.get("ordered");
  return {
    hasOrders: ordered === "1" ? true : ordered === "0" ? false : undefined,
    saleType:
      typeRaw === "DROPSHIPPING" || typeRaw === "SERVICES" ? typeRaw : undefined,
    preset,
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    countries,
    merchantId: params.get("merchant") ?? undefined,
    agencyId: params.get("agency") ?? undefined,
    productId: params.get("product") ?? undefined,
    skuIds,
    orderIds,
    stockLevel: LEVELS.includes(lvlRaw) ? lvlRaw : DEFAULT_LEVEL,
  };
}

function toQuery(f: StockFilters, current: URLSearchParams): string {
  const params = new URLSearchParams(current.toString());
  for (const key of OWNED_KEYS) params.delete(key);

  if (f.preset !== DEFAULT_PRESET) params.set("date", f.preset);
  if (f.preset === "custom" || f.preset === "custom_date") {
    if (f.from) params.set("from", f.from);
    if (f.to) params.set("to", f.to);
  }
  if (f.countries.length) params.set("cc", f.countries.join(","));
  if (f.merchantId) params.set("merchant", f.merchantId);
  if (f.agencyId) params.set("agency", f.agencyId);
  if (f.productId) params.set("product", f.productId);
  if (f.skuIds.length) params.set("sku", f.skuIds.join(","));
  if (f.orderIds.length) params.set("oid", f.orderIds.join(","));
  if (f.stockLevel !== DEFAULT_LEVEL) params.set("lvl", f.stockLevel);
  if (f.saleType) params.set("type", f.saleType.toLowerCase());
  if (f.hasOrders != null) params.set("ordered", f.hasOrders ? "1" : "0");

  const q = params.toString();
  return q ? `?${q}` : "";
}

export interface StockFilterData {
  filters: StockFilters;
  setFilters: (next: Partial<StockFilters>) => void;
  clearFilter: (key: keyof StockFilters | "date") => void;
  reset: () => void;
  activeCount: number;
  dirty: boolean;
  today: string;
  range: ResolvedRange;
  /** Stable string that changes iff the filter (not paging/sort) changes. */
  filterKey: string;
  /** Ready-to-send input once ISO codes are mapped to country ids. */
  buildApiFilter: (codeToId: Map<string, number>) => StockReportFilterInput;
}

export function useStockFilters(): StockFilterData {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [today] = React.useState(() => iso(new Date()));

  const filters = React.useMemo(
    () => parseFilters(new URLSearchParams(params.toString())),
    [params],
  );

  const setFilters = React.useCallback(
    (next: Partial<StockFilters>) => {
      const current = new URLSearchParams(params.toString());
      router.replace(pathname + toQuery({ ...filters, ...next }, current), {
        scroll: false,
      });
    },
    [filters, params, pathname, router],
  );

  const clearFilter = React.useCallback(
    (key: keyof StockFilters | "date") => {
      const patch: Partial<StockFilters> =
        key === "date" || key === "preset"
          ? { preset: DEFAULT_PRESET, from: "", to: "" }
          : key === "countries"
            ? { countries: [] }
            : key === "skuIds"
              ? { skuIds: [] }
              : key === "orderIds"
                ? { orderIds: [] }
                : key === "stockLevel"
                  ? { stockLevel: DEFAULT_LEVEL }
                  : { [key]: undefined };
      setFilters(patch);
    },
    [setFilters],
  );

  const reset = React.useCallback(() => {
    const next = new URLSearchParams(params.toString());
    for (const key of OWNED_KEYS) next.delete(key);
    const q = next.toString();
    router.replace(pathname + (q ? `?${q}` : ""), { scroll: false });
  }, [params, pathname, router]);

  const dirty =
    filters.preset !== DEFAULT_PRESET ||
    filters.countries.length > 0 ||
    !!filters.merchantId ||
    !!filters.agencyId ||
    !!filters.productId ||
    filters.skuIds.length > 0 ||
    filters.orderIds.length > 0 ||
    !!filters.saleType ||
    filters.hasOrders != null ||
    filters.stockLevel !== DEFAULT_LEVEL;

  const activeCount =
    (filters.preset !== DEFAULT_PRESET ? 1 : 0) +
    (filters.countries.length > 0 ? 1 : 0) +
    (filters.merchantId ? 1 : 0) +
    (filters.agencyId ? 1 : 0) +
    (filters.productId ? 1 : 0) +
    (filters.skuIds.length > 0 ? 1 : 0) +
    (filters.orderIds.length > 0 ? 1 : 0) +
    (filters.saleType ? 1 : 0) +
    (filters.hasOrders != null ? 1 : 0) +
    (filters.stockLevel !== DEFAULT_LEVEL ? 1 : 0);

  const range = React.useMemo(
    () => resolveRange(filters.preset, today, filters.from, filters.to),
    [filters.preset, filters.from, filters.to, today],
  );

  const filterKey = React.useMemo(
    () =>
      JSON.stringify({
        f: range.from,
        t: range.to,
        cc: filters.countries,
        m: filters.merchantId ?? null,
        ag: filters.agencyId ?? null,
        p: filters.productId ?? null,
        sk: filters.skuIds,
        oid: filters.orderIds,
        ty: filters.saleType ?? null,
        ho: filters.hasOrders ?? null,
        lvl: filters.stockLevel,
      }),
    [range.from, range.to, filters],
  );

  const buildApiFilter = React.useCallback(
    (codeToId: Map<string, number>): StockReportFilterInput => {
      const ids = filters.countries
        .map((c) => codeToId.get(c))
        .filter((n): n is number => typeof n === "number");
      return {
        from: range.from,
        to: range.to,
        countryIds: ids.length ? ids : undefined,
        merchantId: filters.merchantId,
        agencyId: filters.agencyId,
        productId: filters.productId,
        skuIds: filters.skuIds.length ? filters.skuIds : undefined,
        orderIds: filters.orderIds.length ? filters.orderIds : undefined,
        saleType: filters.saleType,
        hasOrders: filters.hasOrders,
        stockLevel: filters.stockLevel,
      };
    },
    [filters, range.from, range.to],
  );

  return {
    filters,
    setFilters,
    clearFilter,
    reset,
    activeCount,
    dirty,
    today,
    range,
    filterKey,
    buildApiFilter,
  };
}
