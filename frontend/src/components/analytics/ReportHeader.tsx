"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { ExportMenu } from "./ExportMenu";
import { ReportFilterBar } from "./ReportFilterBar";
import { marketName } from "@/lib/analytics/mock";
import type { Sheet } from "@/lib/analytics/export";
import type { ReportData } from "./useReportFilters";

interface Props {
  title: string;
  /** Optional strap line. `/reports` passes none — the numbers speak. */
  description?: string;
  data: ReportData;
  buildSheets: () => Sheet[] | Promise<Sheet[]>;
  /**
   * PDF = the browser print of THIS page (WYSIWYG) instead of a server-built
   * document. For pages that have no server PDF of their own — without this the
   * menu falls back to the Reports money document, which is not what the page shows.
   */
  printPdf?: boolean;
  /** Filename stem for exports. */
  exportBase: string;
  /**
   * Extra controls, rendered on their own row under the filter bar. Used by
   * pages whose filters go beyond the shared set (the agent board adds roster,
   * team, seniority, attainment band and a search box).
   */
  extra?: React.ReactNode;
  /**
   * `/reports` layout: drop the page title block and fold the export control
   * into the end of the (sticky) filter row as a small button. The three
   * prototype sibling pages keep the titled header.
   */
  compact?: boolean;
  /**
   * Server-side export pair. Omitted = `/reports`; `/insights` passes its own
   * so the PDF it downloads is the insights document, not the money report.
   */
  server?: React.ComponentProps<typeof ExportMenu>["server"];
}

/**
 * Page title, filter bar and export control — the same header on every report
 * page.
 *
 * The FILTER ROW is sticky (the title is not): on a page this tall the filters
 * are the one control reached for repeatedly, and scrolling to the top to
 * change a window before scrolling back down is the interaction that makes
 * people screenshot dashboards instead of using them.
 */
export function ReportHeader({
  title,
  description,
  data,
  buildSheets,
  exportBase,
  extra,
  compact,
  server,
  printPdf,
}: Props) {
  const { filters, range } = data;

  const exportMenu = (
    <ExportMenu
      buildSheets={buildSheets}
      filters={filters}
      range={range}
      base={exportBase}
      reportInput={printPdf ? undefined : data.apiInput}
      server={server}
      compact={compact}
    />
  );

  return (
    <header className="cs-report-header mb-4">
      {!compact && (
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="font-display text-[22px] font-semibold leading-tight tracking-tight text-[var(--text)]">
              {title}
            </h1>
            {description && (
              <p className="mt-0.5 max-w-2xl text-[12.5px] leading-snug text-[var(--text-muted)]">
                {description}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 print:hidden">{exportMenu}</div>
        </div>
      )}

      <div
        className={cn(
          "cs-report-bar sticky top-0 z-30 -mx-4 flex flex-wrap items-center gap-2 border-b border-[var(--border)]/70 bg-[var(--bg)]/85 px-4 py-2.5 backdrop-blur-xl print:hidden sm:-mx-7 sm:px-7",
          !compact && "mt-3",
        )}
      >
        <ReportFilterBar data={data} />

        {compact && (
          <div className="ms-auto flex items-center print:hidden">{exportMenu}</div>
        )}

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
        {filters.countries.length === 0
          ? "All markets"
          : filters.countries.map(marketName).join(", ")}{" "}
        · generated {new Date().toLocaleString("en-GB")}
      </p>
    </header>
  );
}
