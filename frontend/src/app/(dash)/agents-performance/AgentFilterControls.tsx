"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { MultiPicker, type PickerOption } from "@/components/analytics/MultiPicker";
import {
  BAND_LABEL,
  SENIORITIES,
  TEAMS,
  agentsForMarkets,
  type Band,
  type Seniority,
  type Team,
} from "@/lib/analytics/agents";
import type { AgentFilterState } from "./useAgentFilters";

const BAND_DOT: Record<Band, string> = {
  over: "bg-emerald-500",
  on: "bg-primary-500",
  near: "bg-amber-500",
  under: "bg-red-500",
};

/**
 * The second row of the filter bar: who, rather than when and where.
 *
 * Team and seniority are TOGGLE CHIPS, not another dropdown. There are three of
 * each and they are the coarse cut a supervisor reaches for constantly; burying
 * six always-relevant options behind two more clicks to keep the bar tidy would
 * be tidiness bought with the user's time.
 */
export function AgentFilterControls({
  filters,
  countries,
}: {
  filters: AgentFilterState;
  /** Selected markets — the roster picker only offers desks that cover them. */
  countries: string[];
}) {
  const roster = React.useMemo(() => agentsForMarkets(countries), [countries]);

  const agentOptions: PickerOption[] = React.useMemo(
    () =>
      roster.map((a) => ({
        value: a.id,
        label: a.name,
        hint: a.team,
        keywords: `${a.id} ${a.seniority}`,
        icon: <Avatar name={a.name} />,
      })),
    [roster],
  );

  const bandOptions: PickerOption[] = (Object.keys(BAND_LABEL) as Band[]).map((b) => ({
    value: b,
    label: BAND_LABEL[b],
    icon: <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", BAND_DOT[b])} />,
  }));

  return (
    <>
      <MultiPicker
        options={agentOptions}
        value={filters.agents.filter((id) => roster.some((a) => a.id === id))}
        onChange={(agents) => filters.set({ agents })}
        allLabel="All agents"
        noun="agents"
        icon={<PeopleIcon />}
      />

      <ChipGroup
        label="Team"
        options={TEAMS}
        value={filters.teams}
        onChange={(teams) => filters.set({ teams: teams as Team[] })}
      />

      <ChipGroup
        label="Level"
        options={SENIORITIES}
        value={filters.seniorities}
        onChange={(seniorities) => filters.set({ seniorities: seniorities as Seniority[] })}
      />

      <MultiPicker
        options={bandOptions}
        value={filters.bands}
        onChange={(bands) => filters.set({ bands: bands as Band[] })}
        allLabel="Any attainment"
        noun="bands"
        searchable={false}
        icon={<TargetIcon />}
      />

      <SearchBox value={filters.query} onCommit={(query) => filters.set({ query })} />

      {filters.dirty && (
        <button
          type="button"
          onClick={filters.clear}
          className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          Clear people filters
        </button>
      )}
    </>
  );
}

/** Multi-toggle chips for a handful of mutually compatible values. */
function ChipGroup({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly string[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
        {label}
      </span>
      {options.map((o) => {
        const active = value.includes(o);
        return (
          <button
            key={o}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active ? value.filter((v) => v !== o) : [...value, o])}
            className={cn(
              "h-9 rounded-[var(--radius-md)] border px-2.5 text-[12px] font-semibold transition-colors",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
              active
                ? "border-primary-400 bg-primary-50 text-primary-700 dark:bg-primary-500/15 dark:text-primary-200"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]",
            )}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Search that writes to the URL on a debounce.
 *
 * The input is local state and only COMMITS after a pause. Pushing a
 * `router.replace` on every keystroke re-runs the whole page's memo chain per
 * character and fills the address bar with half-typed names; committing on
 * blur alone loses the other half of the interaction, where you type three
 * letters and watch the table narrow.
 */
function SearchBox({ value, onCommit }: { value: string; onCommit: (value: string) => void }) {
  const [text, setText] = React.useState(value);

  /**
   * Adopt external changes (a pasted link, the Clear button) without fighting
   * the user mid-word. Compared during render against the last committed value
   * rather than synced in an effect: an effect would let one keystroke render
   * with the stale text before correcting it.
   */
  const [lastCommitted, setLastCommitted] = React.useState(value);
  if (lastCommitted !== value) {
    setLastCommitted(value);
    setText(value);
  }

  React.useEffect(() => {
    if (text === value) return;
    const timer = setTimeout(() => onCommit(text), 300);
    return () => clearTimeout(timer);
  }, [text, value, onCommit]);

  return (
    <div className="relative">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 start-2.5 flex items-center text-[var(--text-muted)]">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
          <path
            d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.35-4.35"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Search agent or team"
        aria-label="Search agent or team"
        className="h-9 w-[190px] rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] ps-8 pe-2.5 text-[12.5px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-[var(--ring)]"
      />
    </div>
  );
}

/** Initials chip — the roster has no photos, and a grey circle says nothing. */
export function Avatar({ name, size = 20 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  // Hue from the name, so a given agent is the same colour everywhere on the
  // page and the eye can track one person down a 360-row table.
  const hue = [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: `hsl(${hue} 70% 92%)`,
        color: `hsl(${hue} 65% 32%)`,
      }}
    >
      {initials}
    </span>
  );
}

function PeopleIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
      <path
        d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function TargetIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden className="shrink-0">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="5" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
    </svg>
  );
}
