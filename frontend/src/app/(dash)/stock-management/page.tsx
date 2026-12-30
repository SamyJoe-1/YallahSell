"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { CountryFlag } from "@/lib/flag";
import { ImageZoom } from "@/components/ui/ImageZoom";
import { CopyUrlButton } from "@/components/product/CopyUrlButton";
import { StockSkuActions } from "@/components/stock/StockSkuActions";
import { ExpiredStockInline } from "@/components/stock/PerishableSkuPanel";
import { PerishableIcon } from "@/components/stock/PerishableIcon";
import { fetchPerishableStatus, type PerishableStatus } from "@/lib/api/perishable";
import { ProductTitleLink } from "@/components/product/ProductTitleLink";
import { StatCard } from "@/components/analytics/StatCard";
import { ChartCard } from "@/components/analytics/ChartCard";
import { StockFilterBar } from "@/components/stock/StockFilterBar";
import { StockExportAll } from "@/components/stock/StockExport";
import { StockSyncAll } from "@/components/stock/StockSyncAll";
import { StockTable, type StockColumn, type StockSort } from "@/components/stock/StockTable";
import { useStockFilters } from "@/components/stock/useStockFilters";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { OrderQuickView } from "../orders/OrderQuickView";
import { fetchDialCodes } from "@/lib/api/geo";
import {
  fetchStockMovements,
  fetchStockSkus,
  type StockBand,
  type StockMovementPage,
  type StockMovementRow,
  type StockMoveSortField,
  type StockSkuPage,
  type StockSkuRow,
  type StockSkuSortField,
} from "@/lib/api/stock-report";

/**
 * STOCK MANAGEMENT (Reports section) — table-first.
 *
 * ONE shared filter bar drives two server-paginated, server-sorted tables:
 *   1. the per-SKU stock inc/dec ledger (row tinted by direction)
 *   2. the SKU roster with its live count + alert band
 * A thin tile row sits above; there are no charts — the tables are the report.
 */

const nf = new Intl.NumberFormat("en-US");

/** One line, never wrapped, hard-capped at 25 characters. */
function ProductName({
  title,
  link,
}: {
  title: string;
  link?: { productId: string; slug: string | null; storefront: "public" | "private" | null };
}) {
  const t = title.trim();
  const short = t.length > 25 ? `${t.slice(0, 25)}…` : t;
  return (
    <span
      className="block truncate whitespace-nowrap text-[var(--text)]"
      title={t}
    >
      {link ? (
        <ProductTitleLink {...link}>{short}</ProductTitleLink>
      ) : (
        short
      )}
    </span>
  );
}

export default function StockManagementPage() {
  const data = useStockFilters();
  const { filterKey } = data;

  // A merchant (`reports.viewOwn`, no `reports.view`) only ever sees his own
  // SKUs and his own orders here — every row's Ownership cell would just repeat
  // his name, so the column is dropped for him on both tables.
  const staff = !!useDashboardUser()?.permissions?.includes("reports.view");

  // Merchant dashboard only (Part D): the "Order" column opens the order's
  // popup IN PLACE rather than navigating to /orders/[id] — the row already
  // carries everything needed to identify the order, so there is no reason to
  // leave this page. Admin keeps the existing navigate-to-detail behavior.
  const [quickViewOrderId, setQuickViewOrderId] = React.useState<string | null>(null);

  const mvColumns = React.useMemo(() => {
    const cols = staff
      ? movementColumns
      : movementColumns
          .filter((c) => c.key !== "ownership" && c.key !== "by")
          .map((c) =>
            c.key === "order"
              ? { ...c, render: (r: StockMovementRow) => <OrderCellMerchant row={r} onOpen={setQuickViewOrderId} /> }
              : c,
          );
    return cols;
  }, [staff]);

  // Merchant dashboard only (Part C): the real `stock` figure is hidden and
  // the "Displayed" column is relabeled "Stock" in its place — the merchant
  // never sees the true count, only what the storefront shows.
  const perms = useDashboardUser()?.permissions;
  const canViewSku = !!perms?.includes("products.view");
  const canEditSku = !!perms?.includes("products.stock");
  // QS sync + allocation are ADMIN-ONLY grants no seller holds; every button
  // below needs its own one (and the merchant dashboard never shows them).
  const canSync = staff && !!perms?.includes("stock.sync");
  const canApply = staff && !!perms?.includes("stock.sync-apply");
  const canAllocate = staff && !!perms?.includes("stock.allocate");
  // Perishable status of the products on the current SKU page — ONE call per
  // page (staff only), filled in after the rows paint. productId → status.
  const [perishable, setPerishable] = React.useState<Map<number, PerishableStatus>>(new Map());
  const skColumns = React.useMemo(() => {
    if (staff) {
      const accountCol: StockColumn<StockSkuRow> = {
        key: "account",
        label: "Account",
        render: (r) => (
          <span className={r.accountLabel ? "" : "text-[var(--text-muted)]"}>
            {r.accountLabel ?? "—"}
          </span>
        ),
      };
      const staffCols: Array<StockColumn<StockSkuRow>> = [];
      const statusOf = (r: StockSkuRow): PerishableStatus | undefined => {
        const st = perishable.get(Number(r.productId));
        return st?.perishable ? st : undefined;
      };
      for (const base of skuColumns) {
        let c = base;
        if (base.key === "sku") {
          c = {
            ...base,
            render: (r) => {
              const st = statusOf(r);
              return (
                <span className="flex min-w-0 items-center gap-1">
                  {base.render(r)}
                  {st && <PerishableIcon productId={Number(r.productId)} status={st} />}
                </span>
              );
            },
          };
        } else if (base.key === "stock") {
          c = {
            ...base,
            render: (r) => {
              const sku = statusOf(r)?.skus.find((x) => x.skuId === r.skuId);
              return (
                <span className="inline-flex flex-col items-end gap-1">
                  {base.render(r)}
                  {sku && (
                    <ExpiredStockInline skuId={r.skuId} value={sku.expiredStock} canEdit={canEditSku} />
                  )}
                </span>
              );
            },
          };
        }
        staffCols.push(c);
        if (c.key === "ownership") staffCols.push(accountCol);
      }
      // Actions: staff only, never on the merchant dashboard. Same grants as
      // /products/[id]/stock (View = products.view, Edit = products.stock).
      if (!canViewSku && !canEditSku) return staffCols;
      const actions: StockColumn<StockSkuRow> = {
        key: "actions",
        label: "Actions",
        align: "end",
        render: (r) => (
          <StockSkuActions
            row={r}
            canView={canViewSku}
            canEdit={canEditSku}
            canSync={canSync}
            canAllocate={canAllocate}
            perishable={!!perishable.get(Number(r.productId))?.perishable}
            onSaved={() => {
              setSkReload((n) => n + 1);
              setMvReload((n) => n + 1);
            }}
          />
        ),
      };
      return [...staffCols, actions];
    }
    return skuColumns
      .filter((c) => c.key !== "ownership" && c.key !== "stock")
      .map((c) => (c.key === "displayed" ? { ...c, label: "Stock" } : c));
  }, [staff, canViewSku, canEditSku, canSync, canAllocate, perishable]);

  const [codeToId, setCodeToId] = React.useState<Map<string, number>>(new Map());
  React.useEffect(() => {
    fetchDialCodes()
      .then((list) => setCodeToId(new Map(list.map((d) => [d.code, d.countryId]))))
      .catch(() => undefined);
  }, []);
  const ready = data.filters.countries.length === 0 || codeToId.size > 0;
  const apiFilter = React.useMemo(
    () => (ready ? data.buildApiFilter(codeToId) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filterKey, ready, codeToId],
  );

  // ── movements table state ────────────────────────────────────────────────
  const [mvPage, setMvPage] = React.useState(1);
  const [mvSize, setMvSize] = React.useState(10);
  const [mvSort, setMvSort] = React.useState<StockSort>({ field: "AT", dir: "DESC" });
  const [mv, setMv] = React.useState<StockMovementPage | null>(null);
  const [mvLoading, setMvLoading] = React.useState(true);

  // ── SKU table state ──────────────────────────────────────────────────────
  const [skPage, setSkPage] = React.useState(1);
  const [skSize, setSkSize] = React.useState(10);
  const [skSort, setSkSort] = React.useState<StockSort>({ field: "CREATED", dir: "DESC" });
  const [sk, setSk] = React.useState<StockSkuPage | null>(null);
  const [skLoading, setSkLoading] = React.useState(true);
  const [skReload, setSkReload] = React.useState(0);
  const [mvReload, setMvReload] = React.useState(0);

  const [error, setError] = React.useState<string | null>(null);

  // Filter changed underneath us — snap both tables back to page 1, DURING
  // render (React's "adjust state on prop change" pattern), so a fetch never
  // fires for page 9 of a result that now has two pages.
  const [lastFilterKey, setLastFilterKey] = React.useState(filterKey);
  if (lastFilterKey !== filterKey) {
    setLastFilterKey(filterKey);
    setMvPage(1);
    setSkPage(1);
  }

  React.useEffect(() => {
    if (!apiFilter) return;
    let alive = true;
    setMvLoading(true);
    fetchStockMovements(apiFilter, {
      page: mvPage,
      pageSize: mvSize,
      sortField: mvSort.field as StockMoveSortField,
      sortDir: mvSort.dir,
    })
      .then((p) => alive && setMv(p))
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setMvLoading(false));
    return () => {
      alive = false;
    };
  }, [apiFilter, mvPage, mvSize, mvSort, mvReload]);

  React.useEffect(() => {
    if (!apiFilter) return;
    let alive = true;
    setSkLoading(true);
    fetchStockSkus(apiFilter, {
      page: skPage,
      pageSize: skSize,
      sortField: skSort.field as StockSkuSortField,
      sortDir: skSort.dir,
    })
      .then((p) => {
        if (!alive) return;
        setSk(p);
        if (!staff) return;
        fetchPerishableStatus(p.rows.map((r) => Number(r.productId)))
          .then((list) => alive && setPerishable(new Map(list.map((x) => [x.productId, x]))))
          .catch(() => undefined); // degrade: no expired column / reset-split for this page
      })
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setSkLoading(false));
    return () => {
      alive = false;
    };
  }, [apiFilter, skPage, skSize, skSort, skReload, staff]);

  const netMoved = (mv?.unitsIn ?? 0) - (mv?.unitsOut ?? 0);

  return (
    <div className="pb-10">
      <header className="mb-4">
        <div className="cs-report-bar sticky top-0 z-30 -mx-4 flex flex-wrap items-center gap-2 border-b border-[var(--border)]/70 bg-[var(--bg)]/85 px-4 py-2.5 backdrop-blur-xl print:hidden sm:-mx-7 sm:px-7">
          <StockFilterBar data={data} range={data.range} />
          <div className="ms-auto flex shrink-0 items-center gap-2">
            <StockExportAll filter={apiFilter} />
          </div>
        </div>
      </header>

      {/* Merchant dashboard only (Part D): the popup this page opens in place
          of navigating to /orders/[id]. Keyed by order id so re-opening a
          different order is always a fresh fetch, same convention as the
          orders list. */}
      <OrderQuickView
        key={quickViewOrderId ?? "none"}
        open={quickViewOrderId !== null}
        orderId={quickViewOrderId}
        onClose={() => setQuickViewOrderId(null)}
      />

      {error && (
        <div className="mb-4 rounded-[var(--radius-lg)] border border-danger/40 bg-danger/10 px-4 py-3 text-[13px] text-danger">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <StatCard
          label="Total stock"
          sub={
            data.filters.saleType === "DROPSHIPPING"
              ? "Drop-shipping"
              : data.filters.saleType === "SERVICES"
                ? "Services"
                : "Drop-shipping + Services"
          }
          tone="brand"
          hasDelta={false}
          value={sk ? nf.format(sk.totalStock) : "—"}
        />
        <StatCard
          label="SKUs in view"
          tone="brand"
          hasDelta={false}
          value={sk ? nf.format(sk.totalSkus) : "—"}
        />
        <StatCard
          label="Out of stock"
          tone="danger"
          hasDelta={false}
          value={sk ? nf.format(sk.outOfStock) : "—"}
        />
        <StatCard
          label="Low stock (1–20)"
          tone="amber"
          hasDelta={false}
          value={sk ? nf.format(sk.lowStock) : "—"}
        />
        <StatCard
          label="Net units moved"
          sub={mv ? `+${nf.format(mv.unitsIn)} in · −${nf.format(mv.unitsOut)} out` : undefined}
          tone={netMoved >= 0 ? "success" : "danger"}
          hasDelta={false}
          value={mv ? `${netMoved >= 0 ? "+" : ""}${nf.format(netMoved)}` : "—"}
        />
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3">
        <ChartCard
          title="Stock movements"
          footer={
            mv?.capped
              ? "The filter matched too many SKUs — some are not shown. Narrow it (merchant, product, country or SKU) for the complete ledger."
              : undefined
          }
        >
          <StockTable
            rows={mv?.rows ?? []}
            columns={mvColumns}
            rowKey={(r) => r.id}
            page={mvPage}
            pageSize={mvSize}
            total={mv?.total ?? 0}
            onPageChange={setMvPage}
            onPageSizeChange={(s) => {
              setMvSize(s);
              setMvPage(1);
            }}
            sort={mvSort}
            onSortChange={(s) => {
              setMvSort(s);
              setMvPage(1);
            }}
            loading={mvLoading}
            noun="movements"
            minWidth={900}
            rowClassName={(r) =>
              r.changeKind === "INC"
                ? "border-s-2 border-s-emerald-500 bg-emerald-500/[0.05]"
                : "border-s-2 border-s-rose-500 bg-rose-500/[0.05]"
            }
          />
        </ChartCard>

        <ChartCard
          title="Product List"
          actions={
            canSync || canAllocate ? (
              <StockSyncAll
                canSync={canSync}
                canApply={canApply}
                canAllocate={canAllocate}
                onDone={() => {
                  setSkReload((n) => n + 1);
                  setMvPage(1);
                  setMvReload((n) => n + 1);
                }}
              />
            ) : undefined
          }
        >
          <StockTable
            rows={sk?.rows ?? []}
            columns={skColumns}
            rowKey={(r) => r.skuId}
            page={skPage}
            pageSize={skSize}
            total={sk?.total ?? 0}
            onPageChange={setSkPage}
            onPageSizeChange={(s) => {
              setSkSize(s);
              setSkPage(1);
            }}
            sort={skSort}
            onSortChange={(s) => {
              setSkSort(s);
              setSkPage(1);
            }}
            loading={skLoading}
            noun="SKUs"
            minWidth={820}
          />
        </ChartCard>
      </div>
    </div>
  );
}

// ── cells ──────────────────────────────────────────────────────────────────

function OwnershipChip({
  ownership,
  name,
}: {
  ownership: "MARKETPLACE" | "MERCHANT";
  name: string | null;
}) {
  return ownership === "MARKETPLACE" ? (
    <span className="inline-flex items-center rounded-full bg-primary-500/12 px-2 py-0.5 text-[11px] font-semibold text-primary-700 dark:text-primary-300">
      Marketplace
    </span>
  ) : (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-violet-500/12 px-2 py-0.5 text-[11px] font-semibold text-violet-700 dark:text-violet-300"
      title={name ?? "Merchant"}
    >
      {name ?? "Merchant"}
    </span>
  );
}

const STATUS_LABEL: Record<string, string> = {
  WFD: "WFD",
  RETURNED: "Returned",
  PENDING: "Pending",
  ARCHIVED: "Archived",
  MANUAL: "Manual",
  PURCHASE: "Purchase",
  DECLINED_PURCHASE: "Declined Purchase",
};
const STATUS_TONE: Record<string, string> = {
  WFD: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  RETURNED: "bg-amber-500/12 text-amber-700 dark:text-amber-300",
  PENDING: "bg-zinc-500/12 text-zinc-600 dark:text-zinc-300",
  ARCHIVED: "bg-zinc-500/12 text-zinc-600 dark:text-zinc-300",
  MANUAL: "bg-fuchsia-500/12 text-fuchsia-700 dark:text-fuchsia-300",
  PURCHASE: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  DECLINED_PURCHASE: "bg-red-500/12 text-red-700 dark:text-red-300",
};

const BAND_TONE: Record<StockBand, string> = {
  OUT: "bg-red-500/12 text-red-700 dark:text-red-300",
  CRITICAL: "bg-red-500/12 text-red-700 dark:text-red-300",
  LOW: "bg-amber-500/12 text-amber-700 dark:text-amber-300",
  OK: "bg-primary-500/12 text-primary-700 dark:text-primary-300",
};

/**
 * Merchant dashboard's "Order" cell (Part D) — opens the order's popup in
 * place instead of navigating to /orders/[id]. Same visual chip as the admin
 * cell, a button instead of a link.
 */
function OrderCellMerchant({
  row,
  onOpen,
}: {
  row: StockMovementRow;
  onOpen: (id: string) => void;
}) {
  if (!row.orderId) {
    return <span className="text-[var(--text-muted)]">—</span>;
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(row.orderId!)}
      className="tabular-nums font-semibold text-primary-600 hover:underline dark:text-primary-400"
    >
      #{row.orderId}
    </button>
  );
}

function SkuCell({
  code,
  variety,
  country,
}: {
  code: string;
  variety: string | null;
  country: string;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <CountryFlag code={country} size={14} className="shrink-0 rounded-[2px]" />
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-mono text-[12px] font-semibold text-[var(--text)]">
          {code}
        </span>
        {variety && (
          <span className="truncate text-[10.5px] text-[var(--text-muted)]">
            {variety}
          </span>
        )}
      </span>
    </span>
  );
}

const movementColumns: Array<StockColumn<StockMovementRow>> = [
  {
    key: "at",
    label: "Date",
    sortField: "AT",
    render: (r) => (
      <span className="whitespace-nowrap tabular-nums text-[var(--text-muted)]">
        {r.at.replace("T", " ").slice(0, 16)}
      </span>
    ),
  },
  {
    key: "sku",
    label: "SKU",
    sortField: "SKU",
    render: (r) => (
      <SkuCell code={r.skuCode} variety={r.variety} country={r.countryCode} />
    ),
  },
  {
    key: "product",
    label: "Product",
    sortField: "PRODUCT",
    render: (r) => <ProductName title={r.productTitle} />,
  },
  {
    key: "ownership",
    label: "Ownership",
    sortField: "OWNERSHIP",
    render: (r) => <OwnershipChip ownership={r.ownership} name={r.ownerName} />,
  },
  {
    key: "by",
    label: "By",
    render: (r) => (
      <span className="block max-w-[140px] truncate text-[var(--text)]" title={r.byName ?? ""}>
        {r.byName ?? "—"}
      </span>
    ),
  },
  {
    key: "order",
    label: "Order",
    secondary: true,
    render: (r) =>
      r.orderId ? (
        <Link
          href={`/orders/${r.orderId}`}
          className="tabular-nums font-semibold text-primary-600 hover:underline dark:text-primary-400"
        >
          #{r.orderId}
        </Link>
      ) : (
        <span className="text-[var(--text-muted)]">—</span>
      ),
  },
  {
    key: "status",
    label: "Status at move",
    sortField: "STATUS",
    render: (r) => (
      <span
        className={cn(
          "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
          STATUS_TONE[r.statusAtMove],
        )}
      >
        {STATUS_LABEL[r.statusAtMove] ?? r.statusAtMove}
        {r.purchaseRef ? ` ${r.purchaseRef}` : null}
      </span>
    ),
  },
  {
    key: "qty",
    label: "Qty",
    align: "end",
    sortField: "QTY",
    render: (r) => (
      <span
        className={cn(
          "tabular-nums font-bold",
          r.changeKind === "INC"
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-rose-600 dark:text-rose-400",
        )}
      >
        {r.qty > 0 ? `+${r.qty}` : r.qty}
      </span>
    ),
  },
  {
    key: "after",
    label: "Stock after",
    align: "end",
    sortField: "STOCK_AFTER",
    render: (r) => (
      <span className="tabular-nums font-semibold text-[var(--text)]">
        {nf.format(r.stockAfter)}
      </span>
    ),
  },
];

const skuColumns: Array<StockColumn<StockSkuRow>> = [
  {
    key: "sku",
    label: "SKU",
    sortField: "SKU",
    render: (r) => (
      <span className="flex min-w-0 items-center gap-2.5">
        {r.productThumbnail ? (
          <ImageZoom
            src={r.productThumbnail}
            alt={r.productTitle}
            width={36}
            height={36}
            wrapperClassName="shrink-0 rounded"
            className="h-9 w-9 rounded object-cover"
          />
        ) : (
          <span className="h-9 w-9 shrink-0 rounded bg-[var(--surface-2,rgba(128,128,128,0.15))]" />
        )}
        <span className="flex min-w-0 flex-col gap-0.5">
          <ProductName
            title={r.productTitle}
            link={{ productId: r.productId, slug: r.productSlug, storefront: r.productStorefront }}
          />
          <span className="flex min-w-0 items-center gap-1">
            <SkuCell code={r.skuCode} variety={r.variety} country={r.countryCode} />
            <CopyUrlButton url={r.skuCode} label="Copy SKU" />
          </span>
        </span>
      </span>
    ),
  },
  {
    key: "ownership",
    label: "Owner",
    sortField: "OWNERSHIP",
    render: (r) => <OwnershipChip ownership={r.ownership} name={r.ownerName} />,
  },
  {
    key: "displayed",
    label: "Displayed",
    align: "end",
    secondary: true,
    render: (r) => (
      <span className="tabular-nums text-[var(--text-muted)]">
        {nf.format(r.virtualStock)}
      </span>
    ),
  },
  {
    key: "stock",
    label: "Stock",
    align: "end",
    sortField: "STOCK",
    render: (r) => (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12px] font-bold tabular-nums",
          BAND_TONE[r.band],
        )}
      >
        {nf.format(r.stock)}
      </span>
    ),
  },
];
