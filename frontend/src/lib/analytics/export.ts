import { buildXlsx, type Sheet } from "./xlsx";
import { marketName } from "./mock";
import type { ReportFilters, ResolvedRange } from "./types";
import { PRESET_LABELS } from "./range";

export type { Sheet } from "./xlsx";

/**
 * Export plumbing shared by the three report pages.
 *
 * One rule runs through all of it: an exported file must carry the filter
 * context that produced it. A spreadsheet called `report.xlsx` holding numbers
 * for "some window, some countries" is worse than no export — someone will
 * forward it, and nobody downstream can tell what it measures. Every sheet
 * therefore opens with the window, the markets and the generated-at stamp, and
 * every filename encodes the window too.
 */

/** `Reports_2026-08-01_2026-08-31_MA-SA.xlsx` — self-describing on disk. */
export function exportFilename(base: string, filters: ReportFilters, range: ResolvedRange, ext: string): string {
  const scope =
    filters.countries.length === 0
      ? "all-markets"
      : filters.countries.slice(0, 4).join("-") + (filters.countries.length > 4 ? "-etc" : "");
  return `${base}_${range.from}_${range.to}_${scope}.${ext}`;
}

/** The provenance block written above the header row of every sheet. */
export function exportNotes(title: string, filters: ReportFilters, range: ResolvedRange): string[] {
  const markets =
    filters.countries.length === 0
      ? "All markets"
      : filters.countries.map(marketName).join(", ");
  return [
    `YallahSell — ${title}`,
    `Period: ${PRESET_LABELS[filters.preset]} (${range.from} to ${range.to}, ${range.days.length} days)`,
    `Markets: ${markets}`,
    `Generated: ${new Date().toLocaleString("en-GB")}`,
  ];
}

/**
 * Hand a Blob to the browser as a download.
 *
 * The object URL is revoked on the next frame, not immediately: revoking in the
 * same tick races the navigation the click starts, and Firefox in particular
 * ends up downloading a zero-byte file.
 */
function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function downloadXlsx(sheets: Sheet[], filename: string): void {
  download(buildXlsx(sheets), filename);
}

/**
 * CSV of the FIRST sheet only, with a UTF-8 BOM.
 *
 * The BOM is the whole reason this is not a plain join: without it Excel on
 * Windows reads the file as the system codepage and every Arabic customer name
 * and every accented city arrives as mojibake. CSV is offered alongside xlsx
 * because it is what pipelines and BI tools ingest — a human opens the xlsx.
 */
export function downloadCsv(sheet: Sheet, filename: string): void {
  const cell = (v: string | number | null | undefined): string => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [];
  for (const note of sheet.notes ?? []) lines.push(cell(note));
  if ((sheet.notes ?? []).length > 0) lines.push("");
  lines.push(sheet.columns.map((c) => cell(c.header)).join(","));
  for (const row of sheet.rows) lines.push(row.map(cell).join(","));
  download(
    new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }),
    filename,
  );
}

/**
 * PDF via the browser's own print pipeline ("Save as PDF").
 *
 * Deliberately not a JS PDF library. The charts on these pages are SVG, and the
 * print path renders them as VECTOR — infinitely sharp, selectable text, real
 * page breaks, correct in both LTR and RTL. Every canvas-rasterising exporter
 * gives back a blurry bitmap of the same screen, at 10x the bundle. The layout
 * work lives in the `@media print` block in globals.css.
 *
 * `beforeprint`/`afterprint` are not used to toggle state: Safari fires them
 * inconsistently, and a page stuck in "print mode" because the event never
 * arrived is a much worse failure than a slightly generic header.
 */
export function printReport(): void {
  window.print();
}
