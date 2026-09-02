"use client";

import * as React from "react";
import { GlassDropdown } from "@/components/shell/GlassDropdown";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/cn";
import {
  downloadCsv,
  downloadXlsx,
  exportFilename,
  printReport,
  type Sheet,
} from "@/lib/analytics/export";
import type { ReportFilters, ResolvedRange } from "@/lib/analytics/types";

interface Props {
  /**
   * Built ON DEMAND, not on every render. Composing five sheets out of a
   * 90-day window is real work, and a report page re-renders on every hover of
   * every chart — paying for an export nobody asked for, sixty times a second.
   */
  buildSheets: () => Sheet[];
  filters: ReportFilters;
  range: ResolvedRange;
  /** Filename stem, e.g. "Reports". */
  base: string;
}

/**
 * Export control: Excel, CSV, PDF.
 *
 * All three describe the SAME window and markets that are on screen. There is
 * no separate "export scope" dialog on purpose — a second place to choose a
 * date range is a second place for it to disagree with the first, and the
 * filter bar is already the answer to "what am I looking at".
 */
export function ExportMenu({ buildSheets, filters, range, base }: Props) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  const run = (kind: "xlsx" | "csv" | "pdf") => {
    setOpen(false);
    setBusy(kind);
    /**
     * Yield a task so the menu closes and the spinner paints before the main
     * thread goes away to serialise a workbook.
     *
     * `setTimeout`, NOT `requestAnimationFrame`. A background or hidden tab
     * never gets an animation frame, so an rAF-deferred export is one that
     * silently never happens the moment the user clicks Export and switches
     * tabs — which, for a job that takes a second, is exactly what people do.
     * A timer fires regardless of visibility.
     */
    setTimeout(() => {
      try {
        if (kind === "pdf") {
          printReport();
        } else {
          const sheets = buildSheets();
          if (kind === "xlsx") {
            downloadXlsx(sheets, exportFilename(base, filters, range, "xlsx"));
            notify.success(`${sheets.length} sheets exported for ${range.label}.`, {
              title: "Excel export ready",
            });
          } else {
            downloadCsv(sheets[0], exportFilename(base, filters, range, "csv"));
            notify.success(`"${sheets[0].name}" exported for ${range.label}.`, {
              title: "CSV export ready",
            });
          }
        }
      } catch (err) {
        // An export that fails silently teaches people the button is broken and
        // they stop using it; say so, and keep the detail out of the toast.
        notify.error(
          err instanceof Error ? err.message : "The file could not be generated.",
          { title: "Export failed" },
        );
      } finally {
        setBusy(null);
      }
    }, 0);
  };

  return (
    <GlassDropdown
      open={open}
      onOpenChange={setOpen}
      panelClassName="cs-pop-solid w-64 p-1.5"
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          disabled={busy !== null}
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-[var(--radius-md)] px-3 text-[12.5px] font-semibold",
            "bg-primary-600 text-white shadow-sm transition-all hover:bg-primary-500 hover:shadow-md",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] disabled:opacity-60",
          )}
        >
          {busy ? (
            <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
          ) : (
            <DownloadIcon />
          )}
          Export
          <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden>
            <path d="M2 4.5 6 8.5 10 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    >
      <MenuItem
        title="Excel workbook"
        detail=".xlsx · every table, one sheet each"
        onClick={() => run("xlsx")}
        icon={<SheetIcon />}
      />
      <MenuItem
        title="CSV"
        detail="First table only · for pipelines and BI"
        onClick={() => run("csv")}
        icon={<CsvIcon />}
      />
      <MenuItem
        title="PDF"
        detail="Print layout · charts stay vector"
        onClick={() => run("pdf")}
        icon={<PdfIcon />}
      />
      <p className="mt-1 border-t border-[var(--border)]/60 px-2.5 pb-1 pt-2 text-[10.5px] leading-snug text-[var(--text-muted)]">
        Every file carries the active period and markets in its header and its
        filename.
      </p>
    </GlassDropdown>
  );
}

function MenuItem({
  title,
  detail,
  icon,
  onClick,
}: {
  title: string;
  detail: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-start gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-start transition-colors hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      <span className="mt-0.5 shrink-0 text-[var(--text-muted)]">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[12.5px] font-semibold text-[var(--text)]">{title}</span>
        <span className="block text-[11px] text-[var(--text-muted)]">{detail}</span>
      </span>
    </button>
  );
}

const ICON = { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", "aria-hidden": true } as const;

function DownloadIcon() {
  return (
    <svg {...ICON} width={14} height={14}>
      <path d="M12 3v11m0 0 4-4m-4 4-4-4M4 19h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
function SheetIcon() {
  return (
    <svg {...ICON}>
      <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.7" />
      <path d="M3 9h18M9 9v11M15 9v11" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}
function CsvIcon() {
  return (
    <svg {...ICON}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M14 3v5h5M8.5 13h7M8.5 16.5h4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}
function PdfIcon() {
  return (
    <svg {...ICON}>
      <path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M14 3v5h5" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M9 17v-4h1.4a1.3 1.3 0 0 1 0 2.6H9M14 17v-4h1.5a1.4 1.4 0 0 1 1.4 1.4v1.2a1.4 1.4 0 0 1-1.4 1.4H14Z" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
