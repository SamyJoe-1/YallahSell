"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  bucketize,
  iso,
  previousRange,
  resolveRange,
} from "@/lib/analytics/range";
import { seriesFor, totalsOf } from "@/lib/analytics/mock";
import type {
  Bucket,
  DatePresetKey,
  DayMetrics,
  ReportFilters,
  ResolvedRange,
  Totals,
} from "@/lib/analytics/types";
import type { ReportDateField, ReportFilterInput } from "@/lib/api/reports";

export type { ReportFilters } from "@/lib/analytics/types";

/**
 * Report filter state, stored in the URL.
 *
 * The URL is the state container, not `useState`: a report IS its filters, and
 * "August, Morocco + Saudi, delivered-date" has to survive a refresh, a back
 * button and — most of all — being pasted into a chat. Every filter picked in
 * the popup is one query key; nothing lives only in React.
 *
 * `router.replace` with `scroll: false`: changing a filter is not a new place
 * in history, and re-anchoring to the top on every change makes the lower
 * panels unusable.
 *
 * The mock-derived fields (`range`, `rows`, `totals`, …) are kept for the three
 * sibling pages (`/insights`, `/analytics`, `/agents-performance`) that still
 * read the seeded simulator. `/reports` ignores them and reads `apiInput`
 * instead — see `lib/api/reports.ts`.
 */

export type ReportPreset = DatePresetKey;

const OWNED_KEYS = [
  "date",
  "from",
  "to",
  "df",
  "cc",
  "merchant",
  "agency",
  "product",
  "agent",
  "type",
  "ids",
] as const;

const ORDER_TYPES: NonNullable<ReportFilters["type"]>[] = [
  "drop_shipping",
  "call_center",
  "logistic",
  "full_operation",
  "services",
];

const DEFAULT_PRESET: ReportPreset = "last_30";
const DEFAULT_DATE_FIELD: ReportDateField = "CREATION";

/** URL `df` token ⇄ API enum. */
const DATE_FIELDS: ReportDateField[] = [
  "CREATION",
  "MODIFICATION",
  "ASSIGNED",
  "DELIVERED",
  "CANCELLED",
  "RETURNED",
];

function parseFilters(
  params: URLSearchParams,
  defaultPreset: ReportPreset,
): ReportFilters {
  const preset = (params.get("date") ?? defaultPreset) as ReportPreset;
  const countries = (params.get("cc") ?? "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{2}$/.test(c));
  const dfRaw = (params.get("df") ?? "").toUpperCase() as ReportDateField;
  return {
    preset,
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    dateField: DATE_FIELDS.includes(dfRaw) ? dfRaw : DEFAULT_DATE_FIELD,
    countries,
    merchantId: params.get("merchant") ?? undefined,
    agencyId: params.get("agency") ?? undefined,
    productId: params.get("product") ?? undefined,
    agentId: params.get("agent") ?? undefined,
    type: ORDER_TYPES.find((t) => t === params.get("type")),
    orderIds: (params.get("ids") ?? "")
      .split(",")
      .filter((i) => /^\d{1,18}$/.test(i))
      .slice(0, 2000),
  };
}

function toQuery(
  f: ReportFilters,
  current: URLSearchParams,
  defaultPreset: ReportPreset,
): string {
  const params = new URLSearchParams(current.toString());
  for (const key of OWNED_KEYS) params.delete(key);

  if (f.preset !== defaultPreset) params.set("date", f.preset);
  if (f.preset === "custom" || f.preset === "custom_date") {
    if (f.from) params.set("from", f.from);
    if (f.to) params.set("to", f.to);
  }
  if (f.dateField !== DEFAULT_DATE_FIELD) params.set("df", f.dateField);
  if (f.countries.length > 0) params.set("cc", f.countries.join(","));
  if (f.merchantId) params.set("merchant", f.merchantId);
  if (f.agencyId) params.set("agency", f.agencyId);
  if (f.productId) params.set("product", f.productId);
  if (f.agentId) params.set("agent", f.agentId);
  if (f.type) params.set("type", f.type);
  if (f.orderIds && f.orderIds.length > 0) params.set("ids", f.orderIds.join(","));

  const q = params.toString();
  return q ? `?${q}` : "";
}

export interface ReportData {
  filters: ReportFilters;
  /** The page's own default period — "untouched" is measured against this. */
  defaultPreset: ReportPreset;
  /** This page can narrow to pasted order ids (shows the filter box). */
  supportsOrderIds: boolean;
  setFilters: (next: Partial<ReportFilters>) => void;
  clearFilter: (key: keyof ReportFilters | "date") => void;
  reset: () => void;
  /** How many non-default filters are active — the badge on the Filters button. */
  activeCount: number;
  /** Any filter touched (date preset counts). Gates the "Clear filters" button. */
  dirty: boolean;
  /** Today, pinned once per mount. */
  today: string;
  range: ResolvedRange;
  /** The equal-length window immediately before `range` (delta chips only). */
  prevRange: ResolvedRange;
  buckets: Bucket[];
  /** Ready-to-send input for `fetchReport` (needs the ISO→id market map applied). */
  apiInput: Omit<ReportFilterInput, "countryIds"> & { countryCodes: string[] };
  // ── mock-derived, for the sibling pages only ──
  rows: DayMetrics[];
  prevRows: DayMetrics[];
  totals: Totals;
  prevTotals: Totals;
}

/**
 * `defaultPreset` lets one page open on a different period than the shared
 * "last 30 days" (Operation Performance opens on the current month) without
 * changing what an untouched URL means on the other report pages.
 */
export function useReportFilters(
  {
    defaultPreset = DEFAULT_PRESET,
    orderIds: supportsOrderIds = false,
  }: { defaultPreset?: ReportPreset; orderIds?: boolean } = {},
): ReportData {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [today] = React.useState(() => iso(new Date()));

  const filters = React.useMemo(
    () => parseFilters(new URLSearchParams(params.toString()), defaultPreset),
    [params, defaultPreset],
  );

  const setFilters = React.useCallback(
    (next: Partial<ReportFilters>) => {
      const current = new URLSearchParams(params.toString());
      router.replace(
        pathname + toQuery({ ...filters, ...next }, current, defaultPreset),
        { scroll: false },
      );
    },
    [filters, params, pathname, router, defaultPreset],
  );

  const clearFilter = React.useCallback(
    (key: keyof ReportFilters | "date") => {
      const patch: Partial<ReportFilters> =
        key === "date" || key === "preset"
          ? { preset: defaultPreset, from: "", to: "" }
          : key === "dateField"
            ? { dateField: DEFAULT_DATE_FIELD }
            : key === "countries"
              ? { countries: [] }
              : { [key]: undefined };
      setFilters(patch);
    },
    [setFilters, defaultPreset],
  );

  const reset = React.useCallback(() => {
    const next = new URLSearchParams(params.toString());
    for (const key of OWNED_KEYS) next.delete(key);
    const q = next.toString();
    router.replace(pathname + (q ? `?${q}` : ""), { scroll: false });
  }, [params, pathname, router]);

  const dirty =
    filters.preset !== defaultPreset ||
    filters.dateField !== DEFAULT_DATE_FIELD ||
    filters.countries.length > 0 ||
    !!filters.merchantId ||
    !!filters.agencyId ||
    !!filters.productId ||
    !!filters.agentId ||
    !!filters.type ||
    (filters.orderIds?.length ?? 0) > 0;

  const activeCount =
    (filters.preset !== defaultPreset ? 1 : 0) +
    (filters.dateField !== DEFAULT_DATE_FIELD ? 1 : 0) +
    (filters.countries.length > 0 ? 1 : 0) +
    (filters.merchantId ? 1 : 0) +
    (filters.agencyId ? 1 : 0) +
    (filters.productId ? 1 : 0) +
    (filters.agentId ? 1 : 0) +
    (filters.type ? 1 : 0) +
    ((filters.orderIds?.length ?? 0) > 0 ? 1 : 0);

  const range = React.useMemo(
    () => resolveRange(filters.preset, today, filters.from, filters.to),
    [filters.preset, filters.from, filters.to, today],
  );
  const prevRange = React.useMemo(() => previousRange(range), [range]);
  const buckets = React.useMemo(() => bucketize(range), [range]);

  const apiInput = React.useMemo(
    () => ({
      from: range.from,
      to: range.to,
      dateField: filters.dateField,
      countryCodes: filters.countries,
      merchantId: filters.merchantId,
      agencyId: filters.agencyId,
      productId: filters.productId,
      agentId: filters.agentId,
      ...(filters.type === "services"
        ? { types: ["call_center", "logistic", "full_operation"] as Array<"call_center" | "logistic" | "full_operation"> }
        : { type: filters.type }),
      orderIds: filters.orderIds,
    }),
    [range.from, range.to, filters.dateField, filters.countries, filters.merchantId, filters.agencyId, filters.productId, filters.agentId, filters.type, filters.orderIds],
  );

  // ── mock series, kept for the sibling prototype pages ──
  const countryKey = filters.countries.join(",");
  const rows = React.useMemo(
    () => seriesFor(countryKey ? countryKey.split(",") : [], range.days),
    [countryKey, range.days],
  );
  const prevRows = React.useMemo(
    () => seriesFor(countryKey ? countryKey.split(",") : [], prevRange.days),
    [countryKey, prevRange.days],
  );
  const totals = React.useMemo(() => totalsOf(rows), [rows]);
  const prevTotals = React.useMemo(() => totalsOf(prevRows), [prevRows]);

  return {
    filters,
    defaultPreset,
    supportsOrderIds,
    setFilters,
    clearFilter,
    reset,
    activeCount,
    dirty,
    today,
    range,
    prevRange,
    buckets,
    apiInput,
    rows,
    prevRows,
    totals,
    prevTotals,
  };
}
