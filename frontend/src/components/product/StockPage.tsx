"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import * as React from "react";
import { ProductPerishableIcon } from "@/components/stock/PerishableIcon";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";
import { fieldClass } from "@/components/form/Field";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  confirmTotalChange,
  isExcessRefusal,
  setSkuRowCode,
  setSkuRowStock,
} from "@/lib/api/sku-list";
import { useRowsViewport } from "@/lib/useRowsViewport";
import { ProductNav } from "./ProductNav";
import { isExpiryRequired, useExpiryPrompt } from "@/components/stock/ExpiryDatePrompt";
import { PerishableSkuActions } from "@/components/stock/PerishableSkuPanel";
import {
  fetchPerishableStatus,
} from "@/lib/api/perishable";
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
 * THREE ACTIONS PER ROW:
 *   View   (green)  the SKU's own stock page — its movement ledger.
 *   Edit   (blue)   makes the row's SKU code, Stock and Public stock editable
 *                   IN THIS TABLE; one Save button saves every edited row.
 *   Delete (red)    archives the SKU (preview + confirm; restorable).
 *
 * SAVE IS ONE ROW AT A TIME UNDER THE HOOD, in sequence — each row is its own
 * short atomic write, so saving a 6-market product never holds row locks across
 * all of its SKUs while customers are buying them. A stock edit that changes
 * the SKU's physical total asks for a confirmation first (see `confirmTotalChange`).
 */
/** Set when the product is perishable (drives the Expiration button). */
const PerishCtx = React.createContext<{ reload: () => void } | null>(null);

/** "Expiration" button for a perishable platform row. */
function SkuBatchActions({ productId, sku }: { productId: number; sku: StockSku }) {
  const p = React.useContext(PerishCtx);
  if (!p || sku.ownerSellerId) return null;
  return (
    <PerishableSkuActions
      productId={productId}
      skuId={sku.id}
      skuCode={sku.code}
      stock={sku.stock}
      onChanged={p.reload}
    />
  );
}

export function StockPage({ productId }: { productId: number }) {
  // The SKU editor is not a merchant surface — no link into it from here.
  const user = useDashboardUser();
  const isMerchant = hasMerchantActions(user?.roleKey);
  const expiry = useExpiryPrompt();
  const canEditSkus =
    !hasMerchantActions(user?.roleKey) && !!user?.permissions.includes("products.skus");
  const perms = user?.permissions ?? [];
  const canEditStock = perms.includes("products.stock");
  const canEditCode = perms.includes("products.skus");
  const canDelete = perms.includes("products.delete");
  const [rows, setRows] = React.useState<StockSku[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  /** Rows currently in edit mode, with what was typed. */
  const [edits, setEdits] = React.useState<Record<string, RowEdit>>({});
  const [saving, setSaving] = React.useState(false);
  const [deleteId, setDeleteId] = React.useState<string | null>(null);

  const [perish, setPerish] = React.useState(false);

  const load = React.useCallback(() => {
    fetchProductStock(productId)
      .then((r) => {
        setError(null);
        setRows(r);
      })
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "Could not load the stock."),
      );
    if (isMerchant) return;
    // Is the product perishable? (shows the Expiration button)
    fetchPerishableStatus([productId])
      .then(([st]) => setPerish(Boolean(st?.perishable)))
      .catch(() => setPerish(false));
  }, [productId, isMerchant]);

  React.useEffect(load, [load]);

  const startEdit = (sku: StockSku): void =>
    setEdits((e) =>
      sku.id in e
        ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== sku.id))
        : {
            ...e,
            [sku.id]: {
              code: sku.code,
              stock: String(sku.stock),
              pub: String(sku.virtualStock),
              pubTouched: false,
            },
          },
    );
  const patchEdit = (id: string, next: Partial<RowEdit>): void =>
    setEdits((e) => (id in e ? { ...e, [id]: { ...e[id], ...next } } : e));

  const changed = (sku: StockSku, ed: RowEdit): { code: boolean; stock: boolean; pub: boolean } => ({
    code: ed.code.trim() !== sku.code,
    stock: Number(ed.stock) !== sku.stock,
    pub: Number(ed.pub) !== sku.virtualStock,
  });
  const dirtyIds = Object.keys(edits).filter((id) => {
    const sku = rows?.find((r) => r.id === id);
    return sku ? Object.values(changed(sku, edits[id])).some(Boolean) : false;
  });

  /** Save every edited row, one after another; a failed row stays in edit mode. */
  const saveAll = async (): Promise<void> => {
    if (!rows) return;
    // Validate everything first — nothing is sent if any box is wrong.
    for (const id of dirtyIds) {
      const sku = rows.find((r) => r.id === id)!;
      const ed = edits[id];
      const n = Number(ed.stock);
      const v = Number(ed.pub);
      if (!Number.isInteger(n) || n < 0 || !Number.isInteger(v) || v < 0) {
        notify.error(`${sku.code}: stock and public stock must be whole numbers, 0 or more.`);
        return;
      }
      if (!ed.code.trim() || ed.code.trim().length > 64) {
        notify.error(`${sku.code}: the SKU code must be 1–64 characters.`);
        return;
      }
    }
    setSaving(true);
    let done = 0;
    const failed: string[] = [];
    try {
      for (const id of dirtyIds) {
        const sku = rows.find((r) => r.id === id)!;
        const ed = edits[id];
        const ch = changed(sku, ed);
        try {
          if (ch.stock || ch.pub) {
            const added = Number(ed.stock) - sku.stock;
            let confirmExcess = false;
            let expiresAt: string | undefined;
            let cancelled = false;
            // At most one refusal of each kind: the excess confirm and the
            // perishable expiry prompt (increases on a perishable product only).
            for (;;) {
              try {
                await setSkuRowStock({
                  skuId: id,
                  stock: Number(ed.stock),
                  expectedStock: sku.stock,
                  virtualStock: Number(ed.pub),
                  confirmExcess,
                  expiresAt,
                });
                break;
              } catch (e) {
                if (!confirmExcess && isExcessRefusal(e)) {
                  // Changes the SKU's physical total — the person decides.
                  if (!(await confirmTotalChange(e))) {
                    cancelled = true;
                    break;
                  }
                  confirmExcess = true;
                } else if (!expiresAt && added > 0 && isExpiryRequired(e)) {
                  const dates = await expiry.ask([{ key: id, skuCode: sku.code, qty: added }]);
                  if (!dates) {
                    cancelled = true;
                    break;
                  }
                  expiresAt = dates[id];
                } else throw e;
              }
            }
            if (cancelled) {
              failed.push(sku.code);
              continue;
            }
          }
          if (ch.code) await setSkuRowCode(id, ed.code.trim());
          done++;
          setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== id)));
        } catch (err) {
          const { message, reference } = friendlyMessage(err);
          notify.error(`${sku.code}: ${message}`, { reference: reference ?? undefined });
          failed.push(sku.code);
        }
      }
    } finally {
      setSaving(false);
      load();
    }
    if (done > 0) notify.success(`${done} SKU${done === 1 ? "" : "s"} saved`);
  };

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
      {expiry.element}
      <ProductNav productId={productId} />

      <ArchiveDialog
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        entity="sku"
        id={deleteId}
        onDone={() => {
          setDeleteId(null);
          setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== deleteId)));
          load();
        }}
      />

      {Object.keys(edits).length > 0 && (
        <div className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-[var(--radius-lg)] border border-primary-500/40 bg-[var(--surface)] px-4 py-2.5 shadow-md">
          <span className="text-sm text-[var(--text-body)]">
            {dirtyIds.length === 0
              ? "Editing — change a SKU code, Stock or Public stock."
              : `${dirtyIds.length} SKU${dirtyIds.length === 1 ? "" : "s"} changed.`}
          </span>
          <div className="ms-auto flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={saving} onClick={() => setEdits({})}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" disabled={saving || dirtyIds.length === 0} onClick={() => void saveAll()}>
              {saving && <Spinner />}
              Save changes
            </Button>
          </div>
        </div>
      )}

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
        <PerishCtx.Provider value={perish ? { reload: load } : null}>
          <StockTables
            productId={productId}
            rows={rows}
            edits={edits}
            disabled={saving}
            canEditStock={canEditStock}
            canEditCode={canEditCode}
            canDelete={canDelete}
            showPublic={!isMerchant}
            onEdit={startEdit}
            onPatch={patchEdit}
            onDelete={setDeleteId}
          />
          <ProductMovementsSection
            productId={productId}
            ownerOf={(id) => rows.find((r) => r.id === id)?.merchantName}
          />
        </PerishCtx.Provider>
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
function ProductMovementsSection({
  productId,
  ownerOf,
}: {
  productId: number;
  ownerOf: (skuId: string) => string | undefined;
}) {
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
        <ProductPerishableIcon productId={productId} />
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
          visibleRows={10}
          ownerOf={ownerOf}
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
/** What was typed into one row while it is in edit mode. */
interface RowEdit {
  code: string;
  stock: string;
  pub: string;
  /** The person typed Public themselves — stop moving it with Stock. */
  pubTouched: boolean;
}

function StockTables({
  productId,
  rows,
  edits,
  disabled,
  canEditStock,
  canEditCode,
  canDelete,
  showPublic,
  onEdit,
  onPatch,
  onDelete,
}: {
  productId: number;
  rows: StockSku[];
  edits: Record<string, RowEdit>;
  disabled: boolean;
  canEditStock: boolean;
  canEditCode: boolean;
  canDelete: boolean;
  showPublic: boolean;
  onEdit: (sku: StockSku) => void;
  onPatch: (id: string, next: Partial<RowEdit>) => void;
  onDelete: (id: string) => void;
}) {
  const sections = splitBySaleType(rows);
  const split = sections.length > 1;

  return (
    <div className="space-y-5">
      {sections.map((section) => (
        <SkuSection
          key={section.saleType}
          section={section}
          split={split}
          productId={productId}
          edits={edits}
          disabled={disabled}
          canEditStock={canEditStock}
          canEditCode={canEditCode}
          canDelete={canDelete}
          showPublic={showPublic}
          onEdit={onEdit}
          onPatch={onPatch}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}

/** A box matches when any of these contains what was typed — all already loaded, so no query. */
function matches(sku: StockSku, q: string): boolean {
  const needle = q.trim().toLowerCase();
  if (!needle) return true;
  return [sku.code, describeVariety(sku), sku.countryCode, sku.merchantName ?? "", String(sku.stock), String(sku.virtualStock)]
    .some((v) => v.toLowerCase().includes(needle));
}

/** One table (Drop-shipping or Services) with its own live search. */
function SkuSection({
  section,
  split,
  productId,
  edits,
  disabled,
  canEditStock,
  canEditCode,
  canDelete,
  showPublic,
  onEdit,
  onPatch,
  onDelete,
}: {
  section: { saleType: "dropshipping" | "wholesale"; rows: StockSku[] };
  split: boolean;
  productId: number;
  edits: Record<string, RowEdit>;
  disabled: boolean;
  canEditStock: boolean;
  canEditCode: boolean;
  canDelete: boolean;
  showPublic: boolean;
  onEdit: (sku: StockSku) => void;
  onPatch: (id: string, next: Partial<RowEdit>) => void;
  onDelete: (id: string) => void;
}) {
  const [q, setQ] = React.useState("");
  // Filtering is front-end only. A row being edited always stays visible, so
  // typing in the search box can never hide an unsaved change.
  const shown = section.rows.filter((r) => r.id in edits || matches(r, q));
  const sectionActions = (
    <input
      type="search"
      aria-label={`Search ${section.saleType === "wholesale" ? "Services" : "Drop-shipping"} SKUs`}
      placeholder="Search…"
      value={q}
      onChange={(e) => setQ(e.target.value)}
      className="h-8 w-44 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-xs outline-none focus:border-[var(--color-primary)]"
    />
  );
  return (
        <SkuGroupCard
          actions={sectionActions}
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
          {/* Five rows are visible; any more scroll vertically, header pinned. */}
          <SkuScrollBox count={shown.length}>
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="sticky top-0 z-10 bg-[var(--surface-muted)] text-[11px] uppercase tracking-wide text-[var(--text-body)]">
              <tr>
                <th className="px-4 py-2.5 text-start font-semibold">SKU</th>
                <th className="px-4 py-2.5 text-start font-semibold">Combination</th>
                <th className="px-4 py-2.5 text-start font-semibold">Market</th>
                {section.saleType === "wholesale" && (
                  <th className="px-4 py-2.5 text-start font-semibold">Merchant</th>
                )}
                <th className="px-4 py-2.5 text-end font-semibold">Stock</th>
                {showPublic && (
                  <th className="px-4 py-2.5 text-end font-semibold">Public</th>
                )}
                <th className="px-4 py-2.5 text-end font-semibold" />
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-xs text-[var(--text-muted)]">
                    No SKU matches “{q}”.
                  </td>
                </tr>
              )}
              {shown.map((sku) => (
                <tr key={sku.id} className="border-t border-[var(--border)]">
                  <td className="px-4 py-2.5 font-mono text-xs">
                    {edits[sku.id] && canEditCode ? (
                      <input
                        aria-label={`SKU code of ${sku.code}`}
                        className={`${fieldClass} h-8 min-w-[10rem] font-mono text-xs`}
                        value={edits[sku.id].code}
                        disabled={disabled}
                        onChange={(e) => onPatch(sku.id, { code: e.target.value })}
                      />
                    ) : (
                      sku.code
                    )}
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
                    {edits[sku.id] && canEditStock ? (
                      <input
                        aria-label={`Stock of ${sku.code}`}
                        className={`${fieldClass} ms-auto h-8 w-24 text-end`}
                        type="number"
                        min={0}
                        step={1}
                        value={edits[sku.id].stock}
                        disabled={disabled}
                        onChange={(e) => {
                          const ed = edits[sku.id];
                          const next = e.target.value;
                          // Public moves with Stock by the same amount (the gap
                          // between them is kept) until it is typed by hand.
                          const pub = ed.pubTouched
                            ? ed.pub
                            : String(Math.max(0, sku.virtualStock + (Math.floor(Number(next) || 0) - sku.stock)));
                          onPatch(sku.id, { stock: next, pub });
                        }}
                      />
                    ) : sku.stock === 0 ? (
                      <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                        0
                      </span>
                    ) : (
                      <span className="font-semibold">{sku.stock}</span>
                    )}
                  </td>
                  {showPublic && (
                  <td className="px-4 py-2.5 text-end">
                    {edits[sku.id] && canEditStock ? (
                      <input
                        aria-label={`Public stock of ${sku.code}`}
                        className={`${fieldClass} ms-auto h-8 w-24 text-end`}
                        type="number"
                        min={0}
                        step={1}
                        value={edits[sku.id].pub}
                        disabled={disabled}
                        onChange={(e) => onPatch(sku.id, { pub: e.target.value, pubTouched: true })}
                      />
                    ) : (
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
                    )}
                  </td>
                  )}
                  <td className="px-4 py-2.5 text-end">
                    <div className="flex items-center justify-end gap-1.5">
                      <SkuBatchActions productId={productId} sku={sku} />
                      <Link href={`/products/${productId}/stock/${sku.id}`}>
                        <Button size="sm" variant="success" className="h-7 px-2.5 text-xs">
                          View
                        </Button>
                      </Link>
                      {(canEditStock || canEditCode) && !sku.ownerSellerId && (
                        <Button
                          size="sm"
                          variant="primary"
                          className={`h-7 px-2.5 text-xs ${edits[sku.id] ? "ring-2 ring-primary-300" : ""}`}
                          disabled={disabled}
                          aria-pressed={Boolean(edits[sku.id])}
                          onClick={() => onEdit(sku)}
                        >
                          Edit
                        </Button>
                      )}
                      {canDelete && !sku.ownerSellerId && (
                        <Button
                          size="sm"
                          variant="danger"
                          className="h-7 px-2.5 text-xs"
                          disabled={disabled}
                          onClick={() => onDelete(sku.id)}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </SkuScrollBox>
        </SkuGroupCard>
  );
}

/** The scroll box of one SKU table: exactly 5 rows tall (measured), then it scrolls. */
function SkuScrollBox({ children, count }: { children: React.ReactNode; count: number }) {
  // `count` = rows currently shown, so the 5-row cap is re-measured as the live filter narrows them.
  const { boxRef, style } = useRowsViewport(5, count);
  return (
    <div
      ref={boxRef}
      style={style}
      className="overflow-auto rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]"
    >
      {children}
    </div>
  );
}

/** "Demo Seller" for one merchant, "3 merchants" for several. */
function ownerLabel(rows: StockSku[]): string {
  const names = [...new Set(rows.map((r) => r.merchantName ?? "Merchant missing"))];
  return names.length === 1 ? names[0] : `${names.length} merchants`;
}
