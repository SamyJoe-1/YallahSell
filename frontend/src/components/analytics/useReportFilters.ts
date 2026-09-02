"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useRouter } from "next/navigation";
import {
  bucketize,
  iso,
  previousRange,
  resolveRange,
} from "@/lib/analytics/range";
import { seriesFor, totalsOf } from "@/lib/analytics/mock";
import type { Bucket, DatePresetKey, DayMetrics, ReportFilters, ResolvedRange, Totals } from "@/lib/analytics/types";

/**
 * Report filter state, stored in the URL.
 *
 * The URL is the state container, not `useState`, because a report IS its
 * filters: "August, Morocco + Saudi" has to survive a refresh, a back button
 * and — most of all — being pasted into a chat. A local-state filter bar
 * produces screenshots as the only way to share what you are looking at.
 *
 * Navigation uses `router.replace` with `scroll: false`: changing a date range
 * is not a new place in history (twenty preset clicks would bury the page the
 * user came from), and re-anchoring to the top on every filter change makes
 * the lower charts unusable.
 *
 * NOTE: this uses `useRouter` directly rather than the app's `useAppRouter`.
 * That wrapper exists to raise the global navigation loader on page-to-page
 * moves; a filter change is a same-page query edit, and flashing a full-page
 * loading bar on every click of a segmented control is worse than no feedback.
 */

const DEFAULTS: ReportFilters = {
  preset: "last_30",
  from: "",
  to: "",
  countries: [],
  compare: true,
};

function parseFilters(params: URLSearchParams): ReportFilters {
  const preset = (params.get("preset") ?? DEFAULTS.preset) as DatePresetKey;
  const countries = (params.get("cc") ?? "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter((c) => /^[A-Z]{2}$/.test(c));
  return {
    preset,
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    countries,
    compare: params.get("cmp") !== "0",
  };
}

/** The query keys this hook owns. Everything else in the URL is left alone. */
const OWNED_KEYS = ["preset", "from", "to", "cc", "cmp"] as const;

/**
 * Only non-default values are written, so a clean report has a clean URL.
 *
 * `current` is threaded through and PRESERVED: a page may add filters of its
 * own to the same URL (the agent page adds agents, teams, a band and a search
 * term), and rebuilding the query from scratch would silently drop them the
 * first time somebody touched a date preset — a filter bar that quietly resets
 * half of itself is worse than one that never worked.
 */
function toQuery(f: ReportFilters, current: URLSearchParams): string {
  const params = new URLSearchParams(current.toString());
  for (const key of OWNED_KEYS) params.delete(key);

  if (f.preset !== DEFAULTS.preset) params.set("preset", f.preset);
  if (f.preset === "custom") {
    if (f.from) params.set("from", f.from);
    if (f.to) params.set("to", f.to);
  }
  if (f.countries.length > 0) params.set("cc", f.countries.join(","));
  if (!f.compare) params.set("cmp", "0");

  const q = params.toString();
  return q ? `?${q}` : "";
}

export interface ReportData {
  filters: ReportFilters;
  setFilters: (next: Partial<ReportFilters>) => void;
  reset: () => void;
  /** Today, pinned once per mount — see `resolveRange`. */
  today: string;
  range: ResolvedRange;
  /** The equal-length window immediately before `range`. */
  prevRange: ResolvedRange;
  buckets: Bucket[];
  /** One row per day in `range`, aggregated over the selected markets. */
  rows: DayMetrics[];
  prevRows: DayMetrics[];
  totals: Totals;
  prevTotals: Totals;
}

export function useReportFilters(): ReportData {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  /**
   * Pinned at mount. If every consumer called `new Date()` the page could
   * straddle midnight mid-render and produce a KPI card and a chart describing
   * two different windows — and every memo below would miss on every render.
   */
  const [today] = React.useState(() => iso(new Date()));

  const filters = React.useMemo(
    () => parseFilters(new URLSearchParams(params.toString())),
    [params],
  );

  const setFilters = React.useCallback(
    (next: Partial<ReportFilters>) => {
      const current = new URLSearchParams(params.toString());
      router.replace(pathname + toQuery({ ...filters, ...next }, current), { scroll: false });
    },
    [filters, params, pathname, router],
  );

  /**
   * Clears this hook's keys only. A page with filters of its own resets those
   * through its own control — "Reset" on the date bar must not silently wipe an
   * agent selection the user cannot see from where they clicked.
   */
  const reset = React.useCallback(() => {
    const next = new URLSearchParams(params.toString());
    for (const key of OWNED_KEYS) next.delete(key);
    const q = next.toString();
    router.replace(pathname + (q ? `?${q}` : ""), { scroll: false });
  }, [params, pathname, router]);

  const range = React.useMemo(
    () => resolveRange(filters.preset, today, filters.from, filters.to),
    [filters.preset, filters.from, filters.to, today],
  );
  const prevRange = React.useMemo(() => previousRange(range), [range]);
  const buckets = React.useMemo(() => bucketize(range), [range]);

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
    setFilters,
    reset,
    today,
    range,
    prevRange,
    buckets,
    rows,
    prevRows,
    totals,
    prevTotals,
  };
}
