"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Switch } from "@/components/ui/Switch";
import { DatePicker } from "@/components/ui/DatePicker";
import { CountryPicker } from "./CountryPicker";
import { ExportMenu } from "./ExportMenu";
import { PRESET_LABELS, PRESET_ORDER } from "@/lib/analytics/range";
import { marketName } from "@/lib/analytics/mock";
import type { Sheet } from "@/lib/analytics/export";
import type { DatePresetKey } from "@/lib/analytics/types";
import type { ReportData } from "./useReportFilters";

interface Props {
  title: string;
  description: string;
  data: ReportData;
  buildSheets: () => Sheet[];
  /** Filename stem for exports. */
  exportBase: string;
  /**
   * Extra controls, rendered as a second row INSIDE the sticky bar. Used by
   * pages whose filters go beyond period + market (the agent board adds
   * roster, team, seniority, attainment band and a search box). They live in
   * the same pinned strip rather than in a panel of their own so that "what am
   * I looking at" is answered in one place and scrolls as one thing.
   */
  extra?: React.ReactNode;
}

/**
 * Page title, filter bar and export control — the same header on all three
 * report pages.
 *
 * The FILTER ROW is sticky (the title is not). On a page this tall the filters
 * are the one control you reach for repeatedly, and scrolling back to the top
 * to change a date range before scrolling back down to the chart you were
 * reading is the interaction that makes people screenshot dashboards instead
 * of using them.
 */
export function ReportHeader({
  title,
  description,
  data,
  buildSheets,
  exportBase,
  extra,
}: Props) {
  const { filters, setFilters, reset, range, today } = data;
  const dirty =
    filters.preset !== "last_30" || filters.countries.length > 0 || !filters.compare;

  return (
    <header className="cs-report-header mb-4">
      {/*
        The TITLE scrolls away; only the control row below stays pinned. A
        sticky block carrying a heading, a description and two rows of controls
        costs ~150px of every screenful on a nine-panel page — on a laptop that
        is a quarter of the viewport permanently spent on text the reader
        finished with after the first second.
      */}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="font-display text-[22px] font-semibold leading-tight tracking-tight text-[var(--text)]">
            {title}
          </h1>
          <p className="mt-0.5 max-w-2xl text-[12.5px] leading-snug text-[var(--text-muted)]">
            {description}
          </p>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5">
            <Switch
              checked={filters.compare}
              onCheckedChange={(compare) => setFilters({ compare })}
              aria-label="Compare with the previous period"
              className="h-5 w-9"
            />
            <span className="text-[12px] font-semibold text-[var(--text)]">Compare</span>
          </label>
          <ExportMenu buildSheets={buildSheets} filters={filters} range={range} base={exportBase} />
        </div>
      </div>

      <div className="cs-report-bar sticky top-0 z-30 -mx-4 mt-3 flex flex-wrap items-center gap-2 border-b border-[var(--border)]/70 bg-[var(--bg)]/85 px-4 py-2.5 backdrop-blur-xl print:hidden sm:-mx-7 sm:px-7">
        <div
          role="radiogroup"
          aria-label="Date range"
          className="cs-scroll-thin flex max-w-full items-center gap-1 overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-0.5"
        >
          {PRESET_ORDER.map((preset) => (
            <PresetPill
              key={preset}
              preset={preset}
              active={filters.preset === preset}
              onSelect={() =>
                setFilters(
                  // Seed a custom range with the window already on screen, so
                  // switching to "Custom" never blanks the page while the user
                  // picks two dates.
                  preset === "custom"
                    ? { preset, from: filters.from || range.from, to: filters.to || range.to }
                    : { preset },
                )
              }
            />
          ))}
        </div>

        {filters.preset === "custom" && (
          <div className="flex items-center gap-1.5">
            <DatePicker
              value={filters.from || range.from}
              onChange={(from) => setFilters({ from: from ?? "" })}
              max={filters.to || today}
              aria-label="From date"
              className="h-9 w-[142px] text-[12.5px]"
            />
            <span className="text-[12px] text-[var(--text-muted)]">to</span>
            <DatePicker
              value={filters.to || range.to}
              onChange={(to) => setFilters({ to: to ?? "" })}
              min={filters.from}
              max={today}
              aria-label="To date"
              className="h-9 w-[142px] text-[12.5px]"
            />
          </div>
        )}

        <CountryPicker value={filters.countries} onChange={(countries) => setFilters({ countries })} />

        {dirty && (
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-md)] px-2.5 text-[12px] font-semibold text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Reset
          </button>
        )}

        <ScopeSummary data={data} />

        {extra && (
          <div className="flex w-full flex-wrap items-center gap-2 border-t border-[var(--border)]/50 pt-2">
            {extra}
          </div>
        )}
      </div>

      {/* Print-only provenance: a PDF of a dashboard is worthless if the reader
          cannot tell what window and markets it covers. */}
      <p className="hidden text-[11px] text-[var(--text-muted)] print:mt-2 print:block">
        {range.label} · {range.days.length} days ·{" "}
        {filters.countries.length === 0 ? "All markets" : filters.countries.map(marketName).join(", ")} ·
        generated {new Date().toLocaleString("en-GB")}
      </p>
    </header>
  );
}

function PresetPill({
  preset,
  active,
  onSelect,
}: {
  preset: DatePresetKey;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={cn(
        "shrink-0 whitespace-nowrap rounded-[calc(var(--radius-md)-3px)] px-2.5 py-1.5 text-[12px] font-semibold transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        active
          ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
          : "text-[var(--text-muted)] hover:text-[var(--text)]",
      )}
    >
      {PRESET_LABELS[preset]}
    </button>
  );
}

/** The one-line answer to "what exactly am I looking at". */
function ScopeSummary({ data }: { data: ReportData }) {
  const { range, prevRange, filters } = data;
  return (
    <p className="ms-auto hidden items-center gap-1.5 text-[11.5px] text-[var(--text-muted)] lg:flex">
      <CalendarIcon />
      <span className="font-semibold text-[var(--text)]">{range.label}</span>
      <span aria-hidden>·</span>
      <span>{range.days.length}d</span>
      {filters.compare && (
        <>
          <span aria-hidden>·</span>
          <span>vs {prevRange.label}</span>
        </>
      )}
    </p>
  );
}

function CalendarIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
