"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { ProductNav } from "./ProductNav";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { StockMovementsTable } from "./StockMovementsTable";
import {
  describeVariety,
  fetchProductStock,
  fetchProductStockMovements,
  type ProductStockMovements,
  type StockSku,
} from "@/lib/api/product-pages";
import {
  PLATFORM_OWNER,
  SkuGroupCard,
  splitBySaleType,
} from "./SaleTypeSections";

/**
 * PART 3 (list) — every SKU of this product, and what it holds.
 *
 * TWO NUMBERS, ON PURPOSE:
 *   • Stock   — real physical units. Admin truth, and what the order path
 *               decrements. Nobody outside the platform ever sees it.
 *   • Public  — what the storefront shows. Equal to Stock by default, and
 *               settable lower on purpose (a buffer held back, scarcity).
 * They are equal on a healthy SKU, and the list says so rather than making
 * anyone compare two columns to notice.
 *
 * The list does not edit. Stock is changed one SKU at a time, on that SKU's own
 * page, with one atomic conditional write — a "save all rows" button here would
 * hold row locks across every SKU of a 6-market product while customers are
 * trying to buy them.
 */
export function StockPage({ productId }: { productId: number }) {
  // The SKU editor is not a merchant surface — no link into it from here.
  const user = useDashboardUser();
  const canEditSkus =
    user?.roleKey !== "merchant" && !!user?.permissions.includes("products.skus");
  const [rows, setRows] = React.useState<StockSku[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    fetchProductStock(productId)
      .then((r) => {
        setError(null);
        setRows(r);
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Could not load the stock."),
      );
  }, [productId]);

  React.useEffect(load, [load]);

  if (error) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center">
        <p className="text-sm text-danger">{error}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={load}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ProductNav productId={productId} />

      {!rows ? (
        <div className="h-40 animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]" />
      ) : rows.length === 0 ? (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-10 text-center">
          <p className="text-sm font-medium">No SKUs yet.</p>
          <p className="mt-1 text-xs text-[var(--text-body)]">
            A product holds stock per SKU, and this one has none. Add a market on
            the Markets &amp; SKUs page first.
          </p>
          {canEditSkus && (
            <Link href={`/products/${productId}/skus`}>
              <Button size="sm" variant="outline" className="mt-3">
                Go to Markets &amp; SKUs
              </Button>
            </Link>
          )}
        </div>
      ) : (
        <>
          <StockTables productId={productId} rows={rows} canEditSkus={canEditSkus} />
          <ProductMovementsSection productId={productId} />
        </>
      )}
    </div>
  );
}

/**
 * The real movement ledger, EVERY SKU of this product at once — the same
 * merged source `SkuStockPage` shows for one SKU, just unfiltered. Its own
 * load/error state: a ledger hiccup must not take the SKU roster above it
 * down with it.
 */
function ProductMovementsSection({ productId }: { productId: number }) {
  const [data, setData] = React.useState<ProductStockMovements | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    fetchProductStockMovements(productId)
      .then((r) => {
        setError(null);
        setData(r);
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Could not load the movement log."),
      );
  }, [productId]);

  React.useEffect(load, [load]);

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-3">
        <h2 className="text-sm font-semibold tracking-tight">Movement log</h2>
      </div>

      {error ? (
        <div className="p-8 text-center">
          <p className="text-sm text-danger">{error}</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={load}>
            Retry
          </Button>
        </div>
      ) : !data ? (
        <div className="h-24 animate-pulse bg-[var(--surface-muted)]" />
      ) : (
        <StockMovementsTable
          movements={data.movements}
          hasMore={data.hasMore}
          emptyLabel="Nothing has moved through stock yet."
        />
      )}
    </section>
  );
}

/**
 * One table, or two.
 *
 * See SaleTypeSections: a product selling one way renders exactly what it
 * always did; a product selling both gets a titled section per type, because a
 * merchant's units and the platform's must never read as one running total.
 */
function StockTables({
  productId,
  rows,
  canEditSkus,
}: {
  productId: number;
  rows: StockSku[];
  canEditSkus: boolean;
}) {
  const sections = splitBySaleType(rows);
  const split = sections.length > 1;

  return (
    <div className="space-y-5">
      {sections.map((section) => (
        <SkuGroupCard
          key={section.saleType}
          saleType={section.saleType}
          /*
            One merchant → name him in the header, exactly like the SKUs page.
            Several → the header cannot name them all, so it says so and the
            per-row Merchant column below carries the detail. Either way the
            slot is filled: an empty Owner is what made the two tables
            indistinguishable in the first place.
          */
          owner={
            section.saleType === "dropshipping"
              ? PLATFORM_OWNER
              : ownerLabel(section.rows)
          }
          skuCount={section.rows.length}
          split={split}
        >
          <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase tracking-wide text-[var(--text-body)]">
              <tr>
                <th className="px-4 py-2.5 text-start font-semibold">SKU</th>
                <th className="px-4 py-2.5 text-start font-semibold">Combination</th>
                <th className="px-4 py-2.5 text-start font-semibold">Market</th>
                {section.saleType === "wholesale" && (
                  <th className="px-4 py-2.5 text-start font-semibold">Merchant</th>
                )}
                <th className="px-4 py-2.5 text-end font-semibold">Stock</th>
                <th className="px-4 py-2.5 text-end font-semibold">Public</th>
                <th className="px-4 py-2.5 text-end font-semibold" />
              </tr>
            </thead>
            <tbody>
              {section.rows.map((sku) => (
                <tr key={sku.id} className="border-t border-[var(--border)]">
                  <td className="px-4 py-2.5 font-mono text-xs">
                    {sku.code}
                    {sku.ownerSellerId && (
                      <span
                        className="ms-2 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-body)]"
                        title="A seller's own units. Their record of goods physically held — not ours to edit."
                      >
                        Seller
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">{describeVariety(sku)}</td>
                  <td className="px-4 py-2.5">{sku.countryCode}</td>
                  {section.saleType === "wholesale" && (
                    <td className="px-4 py-2.5">
                      {/* Never blank: an attributed row with no name shown reads
                          as unowned stock, which is the opposite of the truth. */}
                      {sku.merchantName ?? (
                        <span className="text-xs text-danger">Merchant missing</span>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-2.5 text-end">
                    {sku.stock === 0 ? (
                      <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                        0
                      </span>
                    ) : (
                      <span className="font-semibold">{sku.stock}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-end">
                    <span
                      className={
                        sku.virtualStock === sku.stock
                          ? "text-[var(--text-muted)]"
                          : "font-semibold text-warning"
                      }
                      title={
                        sku.virtualStock === sku.stock
                          ? "Matches real stock"
                          : "Deliberately held below real stock — the storefront shows this number"
                      }
                    >
                      {sku.virtualStock}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-end">
                    <div className="flex items-center justify-end gap-1.5">
                      <Link href={`/products/${productId}/skus`}>
                        <Button size="sm" variant="outline" className="h-7 px-2.5 text-xs">
                          View
                        </Button>
                      </Link>
                      {/* Edit opens this SKU's stock page; View is the plain
                          redirect to the SKUs tab (no scroll-to/highlight). */}
                      {canEditSkus && (
                        <Link href={`/products/${productId}/stock/${sku.id}`}>
                          <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs">
                            Edit
                          </Button>
                        </Link>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </SkuGroupCard>
      ))}
    </div>
  );
}

/** "Demo Seller" for one merchant, "3 merchants" for several. */
function ownerLabel(rows: StockSku[]): string {
  const names = [...new Set(rows.map((r) => r.merchantName ?? "Merchant missing"))];
  return names.length === 1 ? names[0] : `${names.length} merchants`;
}
