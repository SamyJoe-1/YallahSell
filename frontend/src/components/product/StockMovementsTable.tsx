import type { StockMovement } from "@/lib/api/product-pages";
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
export function StockMovementsTable({
  movements,
  hasMore,
  emptyLabel = "Nothing has moved through stock yet.",
}: {
  movements: StockMovement[];
  hasMore: boolean;
  emptyLabel?: string;
}) {
  if (movements.length === 0) {
    return (
      <p className="p-8 text-center text-sm text-[var(--text-body)]">{emptyLabel}</p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[54rem] text-sm">
        <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase tracking-wide text-[var(--text-body)]">
          <tr>
            <th className="px-4 py-2.5 text-start font-semibold">Date</th>
            <th className="px-4 py-2.5 text-start font-semibold">SKU</th>
            <th className="px-4 py-2.5 text-start font-semibold">Label</th>
            <th className="px-4 py-2.5 text-start font-semibold">Type</th>
            <th className="px-4 py-2.5 text-start font-semibold">Merchant</th>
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
              <td className="px-4 py-2.5 text-xs text-[var(--text-body)]">
                {m.merchantName ?? ""}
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

      {hasMore && (
        <p className="border-t border-[var(--border)] px-4 py-2.5 text-center text-xs text-[var(--text-body)]">
          Showing the {movements.length} most recent movements. Older history
          exists.
        </p>
      )}
    </div>
  );
}
