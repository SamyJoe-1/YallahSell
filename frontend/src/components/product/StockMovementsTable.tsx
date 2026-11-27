"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import { useDashboardUser } from "@/components/shell/DashboardShell";
import type { StockMovement } from "@/lib/api/product-pages";
import { useRowsViewport } from "@/lib/useRowsViewport";
import { SALE_TYPE_LABEL, type SaleType } from "./SaleTypeSections";

/**
 * The real stock-movement ledger, ONE table shared by two places:
 *
 *   • The outer Stock tab (`StockPage`) — every SKU of the product, unfiltered.
 *   • The per-SKU stock page (`SkuStockPage`) — the same table, already
 *     narrowed to one SKU by the query it was handed (`fetchSkuStock`).
 *
 * Same seven columns either way, in this exact order: Date | SKU | Label |
 * Type | Merchant | In/Out | Balance. The per-SKU page repeating its own code
 * down the SKU column is a deliberate non-issue — a second, leaner table for
 * that view would be the same data behind a different shape, and every future
 * change to a column would need to land twice.
 */
/** Marketplace (the platform's own stock) or the merchant who owns it. */
function OwnershipChip({ saleType, name }: { saleType: string; name?: string }) {
  return saleType === "wholesale" ? (
    <span
      className="inline-flex max-w-[11rem] items-center truncate rounded-full bg-violet-500/12 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300"
      title={name ?? "Merchant"}
    >
      {name ?? "Merchant"}
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-primary-500/12 px-2 py-0.5 text-[11px] font-semibold text-primary-700 dark:text-primary-300">
      Marketplace
    </span>
  );
}

export function StockMovementsTable({
  movements,
  hasMore,
  emptyLabel = "Nothing has moved through stock yet.",
  visibleRows,
  ownerOf,
}: {
  movements: StockMovement[];
  hasMore: boolean;
  emptyLabel?: string;
  /** Show this many rows, then scroll vertically (the header stays put). Omit to show all. */
  visibleRows?: number;
  /** Who OWNS the stock of a SKU (the merchant of a Services SKU); the page already holds its SKUs. */
  ownerOf?: (skuId: string) => string | undefined;
}) {
  // A merchant only ever sees his own SKUs here, so who owns them is noise.
  const hideOwnership = hasMerchantActions(useDashboardUser()?.roleKey);
  // Hook first — it must run on every render, before the early return.
  const { boxRef, style } = useRowsViewport(visibleRows ?? Number.MAX_SAFE_INTEGER);
  if (movements.length === 0) {
    return (
      <p className="p-8 text-center text-sm text-[var(--text-body)]">{emptyLabel}</p>
    );
  }

  return (
    <div>
      <div ref={boxRef} className="overflow-auto" style={style}>
      <table className="w-full min-w-[54rem] text-sm">
        <thead className="sticky top-0 z-10 bg-[var(--surface-muted)] text-[11px] uppercase tracking-wide text-[var(--text-body)]">
          <tr>
            <th className="px-4 py-2.5 text-start font-semibold">Date</th>
            <th className="px-4 py-2.5 text-start font-semibold">SKU</th>
            <th className="px-4 py-2.5 text-start font-semibold">Label</th>
            <th className="px-4 py-2.5 text-start font-semibold">Type</th>
            {!hideOwnership && (
              <th className="px-4 py-2.5 text-start font-semibold">Ownership</th>
            )}
            <th className="px-4 py-2.5 text-start font-semibold">By</th>
            <th className="px-4 py-2.5 text-end font-semibold">In / Out</th>
            <th className="px-4 py-2.5 text-end font-semibold">Balance</th>
          </tr>
        </thead>
        <tbody>
          {movements.map((m) => (
            <tr key={m.id} className="border-t border-[var(--border)]">
              <td className="whitespace-nowrap px-4 py-2.5 text-xs text-[var(--text-body)]">
                {new Date(m.at).toLocaleString()}
              </td>
              <td className="px-4 py-2.5 font-mono text-xs">{m.skuCode}</td>
              <td className="px-4 py-2.5">{m.summary}</td>
              <td className="px-4 py-2.5 text-xs text-[var(--text-body)]">
                {SALE_TYPE_LABEL[m.saleType as SaleType] ?? m.saleType}
              </td>
              {!hideOwnership && (
                <td className="px-4 py-2.5">
                  <OwnershipChip
                    saleType={m.saleType}
                    name={ownerOf?.(m.skuId) ?? m.merchantName}
                  />
                </td>
              )}
              <td className="px-4 py-2.5 text-xs">
                {m.actorLabel ? (
                  <span className="font-medium text-[var(--text)]">{m.actorLabel}</span>
                ) : (
                  <span className="text-[var(--text-muted)]">System</span>
                )}
              </td>
              <td
                className={`px-4 py-2.5 text-end font-semibold ${
                  m.delta > 0 ? "text-success" : "text-danger"
                }`}
              >
                {m.delta > 0 ? `+${m.delta}` : m.delta}
              </td>
              <td className="px-4 py-2.5 text-end">{m.balance}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>

      {hasMore && (
        <p className="border-t border-[var(--border)] px-4 py-2.5 text-center text-xs text-[var(--text-body)]">
          Showing the {movements.length} most recent movements. Older history
          exists.
        </p>
      )}
    </div>
  );
}
