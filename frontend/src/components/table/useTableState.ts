"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { DatePreset, FilterDef, TableState } from "./types";

/**
 * Table state ⇄ URL.
 *
 * The URL is the state, not a copy of it. Every mutation goes through
 * `replace()` with the new query string and the component re-derives from
 * `useSearchParams` — so there is exactly one place the truth lives, and
 * "shared link", "reload" and "browser Back" all work without a line of code
 * dedicated to any of them.
 *
 * `replace`, not `push`: typing in the search box must not deposit one history
 * entry per keystroke and turn Back into a game.
 */

const DEFAULT_PER_PAGE = 25;
/**
 * `all`, not `this_month`. See the note on AdminListArgs.datePreset: a
 * this-month default empties every list on the 1st of each month, with no error
 * to explain it. The three defaults (here, api/admin.ts, AdminListArgs) must
 * agree — a mismatch means the date chip shows one window while the server
 * applies another.
 *
 * A single page may override this for ITS table via `useTableState`'s second
 * argument (Orders wants "this month" as its landing window). The override is
 * per-instance and never touches this module-wide default, so every other list
 * keeps `all`.
 */
const DEFAULT_PRESET: DatePreset = "all";

export interface UseTableStateResult {
  state: TableState;
  setPage: (page: number) => void;
  setPerPage: (n: number) => void;
  setSort: (key: string) => void;
  setFilter: (key: string, value: string | string[] | undefined) => void;
  setFilters: (patch: Record<string, string | string[] | undefined>) => void;
  setDate: (preset: DatePreset, from?: string, to?: string) => void;
  /**
   * Filters + date in ONE commit. The panel's Apply button used to call
   * `setFilters` then `setDate` back to back — two separate `commit()` calls
   * in the same synchronous handler, each rebuilding its URL from the same
   * pre-apply `params` snapshot (React hasn't re-rendered between them), so
   * the second call's `router.replace()` always overwrote the first: every
   * filter picked in the panel was silently wiped the instant Apply ran, on
   * every list page. One mutation, one commit, so there is nothing left to
   * race.
   */
  applyFilters: (
    patch: Record<string, string | string[] | undefined>,
    date: { preset: DatePreset; from?: string; to?: string },
  ) => void;
  clearFilter: (key: string) => void;
  clearAll: () => void;
  /** Filters currently narrowing the list, for the chip row. Date is excluded
   *  unless it differs from the default — see `activeCount`. */
  activeCount: number;
}

function parse(
  params: URLSearchParams,
  filters: FilterDef[],
  defaultPreset: DatePreset,
  defaultSort?: string,
): TableState {
  const values: Record<string, string | string[] | undefined> = {};
  for (const f of filters) {
    const raw = params.getAll(f.key);
    if (raw.length === 0) continue;
    values[f.key] =
      f.kind === "multiselect" ||
      f.kind === "asyncmultiselect" ||
      f.kind === "tagselect"
        ? raw
        : raw[0];
  }
  const dirRaw = params.get("dir");
  return {
    page: Math.max(1, Number(params.get("page") ?? 1) || 1),
    perPage: Number(params.get("perPage") ?? DEFAULT_PER_PAGE) || DEFAULT_PER_PAGE,
    sort: params.get("sort") ?? defaultSort,
    dir: dirRaw === "asc" ? "asc" : "desc",
    datePreset: (params.get("date") as DatePreset) || defaultPreset,
    dateFrom: params.get("from") ?? undefined,
    dateTo: params.get("to") ?? undefined,
    values,
  };
}

export function useTableState(
  filters: FilterDef[],
  /**
   * The date window this table lands on before the user touches anything.
   * Defaults to the module-wide `all`; a page passes `"this_month"` etc. to
   * scope its own list. It is also the value "Clear all" and an untouched URL
   * resolve to, so the chip row correctly shows no active date filter while it
   * is in effect.
   */
  defaultPreset: DatePreset = DEFAULT_PRESET,
  /** Column sorted (descending) while the URL names none. */
  defaultSort?: string,
): UseTableStateResult {
  const pathname = usePathname();
  const params = useSearchParams();

  const state = React.useMemo(
    () => parse(new URLSearchParams(params.toString()), filters, defaultPreset, defaultSort),
    [params, filters, defaultPreset, defaultSort],
  );

  const commit = React.useCallback(
    (mutate: (p: URLSearchParams) => void, resetPage = true) => {
      const p = new URLSearchParams(params.toString());
      mutate(p);
      // ANY change to what is being looked at returns to page 1. Filtering a
      // 4-page list while sitting on page 3 otherwise lands on an empty page
      // that looks like "no results" — the filter appears broken when it
      // worked perfectly.
      if (resetPage) p.delete("page");
      const qs = p.toString();
      // Native history, NOT router.replace. Filter/sort/page are client state
      // that only lives in the query; the page itself does not change. Going
      // through the router made Next look up the route in its client page
      // cache — and when the page had been opened from the server with a
      // filter (refresh, new tab, shared link) that entry carried the old URL,
      // so Next wrote `?merchantId=24` straight back: Clear did nothing, and
      // the filter reappeared on return. Next syncs history.replaceState into
      // useSearchParams, so the table re-renders from the new URL with no
      // router round trip and no cache involved.
      window.history.replaceState(null, "", qs ? `${pathname}?${qs}` : pathname);
    },
    [params, pathname],
  );

  const setFilterOn = (
    p: URLSearchParams,
    key: string,
    value: string | string[] | undefined,
  ): void => {
    p.delete(key);
    if (Array.isArray(value)) {
      for (const v of value) p.append(key, v);
    } else if (value !== undefined && value !== "") {
      p.set(key, value);
    }
  };

  const setDateOn = (
    p: URLSearchParams,
    preset: DatePreset,
    from?: string,
    to?: string,
  ): void => {
    if (preset === defaultPreset) p.delete("date");
    else p.set("date", preset);
    p.delete("from");
    p.delete("to");
    if (preset === "custom" || preset === "custom_date") {
      if (from) p.set("from", from);
      if (to) p.set("to", to);
    }
  };

  return {
    state,

    setPage: (page) =>
      commit((p) => {
        if (page <= 1) p.delete("page");
        else p.set("page", String(page));
      }, false),

    setPerPage: (n) =>
      commit((p) => {
        if (n === DEFAULT_PER_PAGE) p.delete("perPage");
        else p.set("perPage", String(n));
      }),

    // Same column toggles direction; a new column starts descending, because
    // "newest / biggest first" is what someone means the first time they click.
    setSort: (key) =>
      commit((p) => {
        const cur = p.get("sort") ?? defaultSort;
        const dir = p.get("dir") === "asc" ? "asc" : "desc";
        if (cur === key) {
          p.set("sort", key);
          p.set("dir", dir === "asc" ? "desc" : "asc");
        } else {
          p.set("sort", key);
          p.set("dir", "desc");
        }
      }),

    setFilter: (key, value) => commit((p) => setFilterOn(p, key, value)),

    setFilters: (patch) =>
      commit((p) => {
        for (const [k, v] of Object.entries(patch)) setFilterOn(p, k, v);
      }),

    setDate: (preset, from, to) => commit((p) => setDateOn(p, preset, from, to)),

    applyFilters: (patch, date) =>
      commit((p) => {
        for (const [k, v] of Object.entries(patch)) setFilterOn(p, k, v);
        setDateOn(p, date.preset, date.from, date.to);
      }),

    clearFilter: (key) => commit((p) => p.delete(key)),

    // Clears filters, KEEPS sort and page size. Those are how the user prefers
    // to read the table, not what they are looking for — resetting them makes
    // "clear filters" feel like it did more than it was asked to.
    clearAll: () =>
      commit((p) => {
        for (const f of filters) p.delete(f.key);
        p.delete("date");
        p.delete("from");
        p.delete("to");
      }),

    activeCount:
      Object.values(state.values).filter(
        (v) => v !== undefined && (!Array.isArray(v) || v.length > 0),
      ).length + (state.datePreset === defaultPreset ? 0 : 1),
  };
}
