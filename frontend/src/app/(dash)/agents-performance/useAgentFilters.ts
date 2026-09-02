"use client";

import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BAND_LABEL, type Band, type Seniority, type Team } from "@/lib/analytics/agents";

/**
 * The Agent-performance page's OWN filters, stored in the URL beside the shared
 * period/market ones.
 *
 * Two hooks against one query string works because `useReportFilters` deletes
 * and rewrites only the keys it owns, and this one only touches the keys below.
 * Neither clobbers the other, so a link carries the whole board — period,
 * markets, roster, band and search — which is the only way "look at Rania's bad
 * week" is a thing you can send someone.
 */

const OWNED_KEYS = ["ag", "team", "sen", "band", "q"] as const;

export interface AgentFilters {
  /** Agent ids. Empty = the whole roster in scope for the selected markets. */
  agents: string[];
  teams: Team[];
  seniorities: Seniority[];
  /** Attainment bands to keep. Empty = all. */
  bands: Band[];
  /** Free text over agent name, id and team. */
  query: string;
}

const TEAM_SET = new Set<string>(["Maghreb", "Gulf", "Levant"]);
const SEN_SET = new Set<string>(["Lead", "Senior", "Junior"]);
const BAND_SET = new Set<string>(Object.keys(BAND_LABEL));

function list(params: URLSearchParams, key: string): string[] {
  return (params.get(key) ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
}

export interface AgentFilterState extends AgentFilters {
  set: (next: Partial<AgentFilters>) => void;
  clear: () => void;
  /** Any of these filters active — drives the "Clear" affordance. */
  dirty: boolean;
  /**
   * Changes whenever the row set changes. Handed to each table so pagination
   * returns to page 1 instead of stranding the reader on an empty page 9.
   */
  key: string;
}

export function useAgentFilters(): AgentFilterState {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const filters = React.useMemo<AgentFilters>(() => {
    const p = new URLSearchParams(params.toString());
    return {
      agents: list(p, "ag").filter((v) => /^AG-\d{2}$/.test(v)),
      teams: list(p, "team").filter((v) => TEAM_SET.has(v)) as Team[],
      seniorities: list(p, "sen").filter((v) => SEN_SET.has(v)) as Seniority[],
      bands: list(p, "band").filter((v) => BAND_SET.has(v)) as Band[],
      query: p.get("q") ?? "",
    };
  }, [params]);

  const set = React.useCallback(
    (next: Partial<AgentFilters>) => {
      const merged = { ...filters, ...next };
      const p = new URLSearchParams(params.toString());
      for (const key of OWNED_KEYS) p.delete(key);
      if (merged.agents.length > 0) p.set("ag", merged.agents.join(","));
      if (merged.teams.length > 0) p.set("team", merged.teams.join(","));
      if (merged.seniorities.length > 0) p.set("sen", merged.seniorities.join(","));
      if (merged.bands.length > 0) p.set("band", merged.bands.join(","));
      if (merged.query.trim()) p.set("q", merged.query.trim());
      const q = p.toString();
      router.replace(pathname + (q ? `?${q}` : ""), { scroll: false });
    },
    [filters, params, pathname, router],
  );

  const clear = React.useCallback(() => {
    const p = new URLSearchParams(params.toString());
    for (const key of OWNED_KEYS) p.delete(key);
    const q = p.toString();
    router.replace(pathname + (q ? `?${q}` : ""), { scroll: false });
  }, [params, pathname, router]);

  const dirty =
    filters.agents.length > 0 ||
    filters.teams.length > 0 ||
    filters.seniorities.length > 0 ||
    filters.bands.length > 0 ||
    filters.query.trim().length > 0;

  return {
    ...filters,
    set,
    clear,
    dirty,
    key: [
      filters.agents.join("+"),
      filters.teams.join("+"),
      filters.seniorities.join("+"),
      filters.bands.join("+"),
      filters.query.trim().toLowerCase(),
    ].join("|"),
  };
}
