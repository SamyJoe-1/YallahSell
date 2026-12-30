"use client";

import * as React from "react";
import { GlassDropdown } from "@/components/shell/GlassDropdown";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { authStore } from "@/lib/auth-store";
import { downloadUrl } from "@/lib/api-url";
import { downloadXlsx, type Sheet } from "@/lib/analytics/export";
import {
  fetchStockMovements,
  fetchStockSkus,
  pollStockExportJob,
  startStockExport,
  type StockExportTable,
  type StockReportFilterInput,
} from "@/lib/api/stock-report";

/**
 * Stock Management export (059/E) — ONE consolidated trigger for both tables:
 * xlsx (client-side, loops each query for its whole filtered set, two sheets)
 * and PDF (backend job — one dense document, table 2 starting on a fresh
 * page). Mirrors the report pages' xlsx/PDF split.
 */

const XLSX_ROW_CAP = 20_000;
const PAGE = 200;

async function downloadJobFile(url: string, filename: string): Promise<void> {
  const res = await fetch(downloadUrl(url), {
    headers: { Authorization: `Bearer ${authStore.access ?? ""}` },
  });
  if (!res.ok) throw new Error(`download ${res.status}`);
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
}

export async function movementSheet(filter: StockReportFilterInput): Promise<Sheet> {
  const rows: Array<Array<string | number | null>> = [];
  let withBy = false;
  for (let page = 1; (page - 1) * PAGE < XLSX_ROW_CAP; page++) {
    const res = await fetchStockMovements(filter, {
      page,
      pageSize: PAGE,
      sortField: "AT",
      sortDir: "DESC",
    });
    for (const r of res.rows) {
      rows.push([
        r.at.replace("T", " ").slice(0, 16),
        r.skuCode + (r.variety ? ` (${r.variety})` : ""),
        r.productTitle,
        r.ownership === "MERCHANT"
          ? `Merchant${r.ownerName ? ` — ${r.ownerName}` : ""}`
          : "Marketplace",
        r.byName ?? null,
        r.orderId ? `#${r.orderId}` : r.purchaseRef,
        r.statusAtMove.replace("_", " "),
        r.qty,
        r.stockAfter,
      ]);
      if (r.byName) withBy = true;
    }
    if (res.rows.length < PAGE || page * PAGE >= res.total) break;
  }
  // "By" (who moved the stock) is shown to staff only — the server never sends
  // it to a merchant, so a merchant's file has no such column at all.
  const columns: Sheet["columns"] = [
    { header: "Date", width: 17 },
    { header: "SKU", width: 26 },
    { header: "Product", width: 34 },
    { header: "Ownership", width: 20 },
    { header: "By", width: 22 },
    { header: "Order", width: 10 },
    { header: "Status at move", width: 14 },
    { header: "Qty", width: 8, format: "int" },
    { header: "Stock after", width: 12, format: "int" },
  ];
  if (!withBy) {
    columns.splice(4, 1);
    for (const r of rows) r.splice(4, 1);
  }
  return { name: "Stock movements", columns, rows };
}

export async function skuSheet(filter: StockReportFilterInput): Promise<Sheet> {
  const rows: Array<Array<string | number | null>> = [];
  // The QS account column exists only when the server sent account data — it
  // does that for staff and never for a merchant, so a merchant's file has no
  // such column at all.
  let withAccount = false;
  for (let page = 1; (page - 1) * PAGE < XLSX_ROW_CAP; page++) {
    const res = await fetchStockSkus(filter, {
      page,
      pageSize: PAGE,
      sortField: "CREATED",
      sortDir: "DESC",
    });
    for (const r of res.rows) {
      if (r.skuListId) withAccount = true;
      rows.push([
        r.skuCode + (r.variety ? ` (${r.variety})` : ""),
        r.productTitle,
        r.countryCode,
        r.ownership === "MERCHANT"
          ? `Merchant${r.ownerName ? ` — ${r.ownerName}` : ""}`
          : "Marketplace",
        r.accountLabel ?? "—",
        r.stock,
        r.virtualStock,
        r.band,
      ]);
    }
    if (res.rows.length < PAGE || page * PAGE >= res.total) break;
  }
  return {
    name: "SKU roster",
    columns: [
      { header: "SKU", width: 26 },
      { header: "Product", width: 34 },
      { header: "Country", width: 10 },
      { header: "Ownership", width: 20 },
      ...(withAccount ? [{ header: "Account", width: 24 }] : []),
      { header: "Stock", width: 8, format: "int" as const },
      { header: "Displayed", width: 10, format: "int" as const },
      { header: "Band", width: 10 },
    ],
    rows: withAccount ? rows : rows.map((r) => r.filter((_, i) => i !== 4)),
  };
}

/**
 * ONE export trigger for the whole page (059/E) — replaced the old pair of
 * per-table buttons. Both tables, current filter, one document:
 *   xlsx  two sheets ("Stock movements", "SKU roster") in one workbook.
 *   PDF   table 1's rows, then table 2 starting on a fresh page
 *         (`StockExportTable.BOTH`, server-side — see stock-report-export.service).
 */
export function StockExportAll({
  filter,
  base = "Stock_management",
}: {
  /** `null` while the country id map is still loading. */
  filter: StockReportFilterInput | null;
  base?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  const run = (kind: "xlsx" | "pdf"): void => {
    if (!filter) return;
    setOpen(false);
    setBusy(kind);
    setTimeout(async () => {
      try {
        const stamp = `${filter.from}_${filter.to}`;
        if (kind === "xlsx") {
          const [movements, skus] = await Promise.all([
            movementSheet(filter),
            skuSheet(filter),
          ]);
          downloadXlsx([movements, skus], `${base}_${stamp}.xlsx`);
          notify.success(
            `${movements.rows.length + skus.rows.length} rows exported across 2 sheets.`,
            { title: "Excel export ready" },
          );
        } else {
          const table: StockExportTable = "BOTH";
          let job = await startStockExport(filter, table, "PDF");
          for (
            let i = 0;
            i < 150 && (job.status === "queued" || job.status === "running");
            i++
          ) {
            await new Promise((r) => setTimeout(r, 800));
            job = await pollStockExportJob(job.id);
          }
          if (job.status !== "ready" || !job.downloadUrl) {
            throw new Error(job.error ?? "The export did not finish.");
          }
          await downloadJobFile(
            job.downloadUrl,
            job.filename ?? `${base}_${stamp}.pdf`,
          );
          notify.success("PDF export ready.", { title: "PDF export ready" });
        }
      } catch (err) {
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
      panelClassName="cs-pop-solid w-60 p-1.5"
      trigger={({ toggle }) => (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={toggle}
          disabled={busy !== null || !filter}
        >
          {busy ? (
            <span
              aria-hidden
              className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
            />
          ) : (
            <DownloadIcon />
          )}
          Export
        </Button>
      )}
    >
      <MenuItem
        title="Excel workbook"
        detail=".xlsx · both tables, 2 sheets"
        onClick={() => run("xlsx")}
      />
      <MenuItem
        title="PDF"
        detail="Dense document · both tables, table 2 on a new page"
        onClick={() => run("pdf")}
      />
    </GlassDropdown>
  );
}

function MenuItem({
  title,
  detail,
  onClick,
}: {
  title: string;
  detail: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-start gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-start transition-colors hover:bg-[var(--surface-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
    >
      <span className="min-w-0">
        <span className="block text-[12.5px] font-semibold text-[var(--text)]">
          {title}
        </span>
        <span className="block text-[11px] text-[var(--text-muted)]">
          {detail}
        </span>
      </span>
    </button>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3v11m0 0 4-4m-4 4-4-4M4 19h16"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
