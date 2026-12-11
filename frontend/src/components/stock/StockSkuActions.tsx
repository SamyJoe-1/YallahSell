"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Modal, Spinner } from "@/components/ui/Modal";
import { controlClass } from "@/components/form/Field";
import { StockMovementsTable } from "@/components/product/StockMovementsTable";
import { notify, popup } from "@/lib/notify";
import { syncStockRow } from "@/lib/api/qs-stock-sync";
import { AllocateDialog } from "@/components/stock/AllocateDialog";
import { friendlyMessage } from "@/lib/useResource";
import {
  adjustSkuStock,
  fetchSkuStock,
  type SkuStockDetail,
} from "@/lib/api/product-pages";
import type { StockSkuRow } from "@/lib/api/stock-report";
import { useExpiryPrompt, withExpiry } from "@/components/stock/ExpiryDatePrompt";
import { PerishableSkuActions } from "@/components/stock/PerishableSkuPanel";

/**
 * Row actions for the Stock Management "Product List" — the same two things
 * `/products/[id]/stock` offers, on the same permissions and the same API:
 *
 *   View → `products.view`  · the SKU's real movement ledger (`adminSkuStock`)
 *   Edit → `products.stock` · `adminAdjustSkuStock`, the atomic conditional write
 *          with the compare-and-swap `expectedStock`, activity-log row and
 *          stock-band / cache side effects exactly as the SKU stock page.
 *
 * Edit rules: changing Real stock moves Public by the SAME amount, so the gap
 * between them is kept (real 900 / public 800 → real 700 / public 600); typing
 * Public never touches Real; Public may be set above or below Real;
 * a seller's own units are read-only.
 */
export function StockSkuActions({
  row,
  canView,
  canEdit,
  canSync,
  canAllocate,
  perishable = false,
  onSaved,
}: {
  row: StockSkuRow;
  /** The SKU's product is perishable — the Edit dialog offers Reset expiry / Split. */
  perishable?: boolean;
  canView: boolean;
  canEdit: boolean;
  /** `stock.sync` — admin only; the Syncing button does not exist without it. */
  canSync: boolean;
  /** `stock.allocate` — admin only; without it a pooled sync just reports the leftover. */
  canAllocate: boolean;
  onSaved: () => void;
}): React.JSX.Element {
  const [mode, setMode] = React.useState<"view" | "edit" | null>(null);
  const [syncing, setSyncing] = React.useState(false);
  const [allocateId, setAllocateId] = React.useState<string | null>(null);
  const close = React.useCallback(() => setMode(null), []);

  // Syncing = ask QS first; only a SKU that exists there is modified.
  const sync = async (): Promise<void> => {
    const ok = await popup.confirm({
      type: "warning",
      title: "Sync this SKU from QS?",
      message: `${row.skuCode}: we will check this SKU on the QS account and, if it exists there, set its stock to the QS quantity. The change is logged in Stock Movements under your name.`,
      confirmText: "Sync",
      cancelText: "Cancel",
      showCancel: true,
    });
    if (!ok) return;
    setSyncing(true);
    try {
      const r = await syncStockRow(row.skuId);
      if (!r) notify.error("Nothing was synced.");
      else if (r.status === "updated") {
        notify.success(`Stock synced from QS: ${r.before} → ${r.after}`);
        onSaved();
      } else if (r.status === "unallocated") {
        // Several owners share this SKU — QS set the physical total; who gets
        // the difference is a person's decision.
        notify.success(r.message);
        onSaved();
        if (canAllocate) setAllocateId(r.skuListId);
      } else if (r.status === "unchanged") {
        notify.success(`Already matches QS (${r.after}).`);
      } else if (r.status === "not_found") {
        notify.error("Inventory not found on QS for this SKU.");
      } else {
        notify.error(r.message || "The SKU could not be synced.");
      }
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="flex items-center justify-end gap-1.5">
      {canView && (
        <Button size="sm" variant="success" className="h-7 px-2.5 text-xs" onClick={() => setMode("view")}>
          View
        </Button>
      )}
      {canEdit && (
        <Button size="sm" variant="primary" className="h-7 px-2.5 text-xs" onClick={() => setMode("edit")}>
          Edit
        </Button>
      )}
      {canSync && (
        <Button
          size="sm"
          variant="warning"
          className="h-7 px-2.5 text-xs"
          loading={syncing}
          onClick={() => void sync()}
        >
          Syncing
        </Button>
      )}
      <AllocateDialog
        open={allocateId !== null}
        ids={allocateId ? [allocateId] : undefined}
        onClose={() => setAllocateId(null)}
        onDone={onSaved}
      />
      {mode && (
        <SkuDialog
          key={mode}
          mode={mode}
          row={row}
          perishable={perishable}
          onClose={close}
          onSaved={() => {
            close();
            onSaved();
          }}
        />
      )}
    </div>
  );
}

function SkuDialog({
  mode,
  row,
  perishable,
  onClose,
  onSaved,
}: {
  mode: "view" | "edit";
  row: StockSkuRow;
  perishable: boolean;
  onClose: () => void;
  onSaved: () => void;
}): React.JSX.Element {
  const productId = Number(row.productId);
  const [detail, setDetail] = React.useState<SkuStockDetail | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const [stock, setStock] = React.useState("0");
  const [virtual, setVirtual] = React.useState("0");
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [expectedStock, setExpectedStock] = React.useState(0);
  const expiry = useExpiryPrompt();
  /** Public − Real. Editing Real moves Public by the same amount, keeping this gap. */
  const gap = React.useRef(0);

  React.useEffect(() => {
    let alive = true;
    fetchSkuStock(productId, row.skuId)
      .then((d) => {
        if (!alive) return;
        setDetail(d);
        setStock(String(d.sku.stock));
        setVirtual(String(d.sku.virtualStock));
        setExpectedStock(d.sku.stock);
        gap.current = d.sku.virtualStock - d.sku.stock;
      })
      .catch((e: unknown) => {
        if (alive) setLoadError(e instanceof Error ? e.message : "Could not load this SKU.");
      });
    return () => {
      alive = false;
    };
  }, [productId, row.skuId]);

  const changeStock = (v: string): void => {
    setStock(v);
    const next = Math.max(0, Math.floor(Number(v) || 0));
    setVirtual(String(Math.max(0, next + gap.current)));
  };

  const changeVirtual = (v: string): void => {
    setVirtual(v);
    gap.current = Math.max(0, Math.floor(Number(v) || 0)) - Math.max(0, Math.floor(Number(stock) || 0));
  };

  const owned = Boolean(detail?.sku.ownerSellerId);
  const s = Math.max(0, Math.floor(Number(stock) || 0));
  const v = Math.max(0, Math.floor(Number(virtual) || 0));
  const delta = s - expectedStock;
  const unchanged = detail ? delta === 0 && v === detail.sku.virtualStock : true;

  const submit = async (): Promise<void> => {
    if (reason.length > 255) {
      setError("Reason must be at most 255 characters");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const done = await withExpiry(
        expiry.ask,
        delta > 0 ? [{ key: row.skuId, skuCode: row.skuCode, qty: delta }] : [],
        (dates) =>
          adjustSkuStock(productId, {
            skuId: row.skuId,
            stock: s,
            virtualStock: v,
            expectedStock,
            reason: reason.trim() || undefined,
            expiresAt: dates?.[row.skuId],
          }),
      );
      if (!done) {
        setBusy(false);
        return;
      }
      notify.success("Stock adjusted");
      onSaved();
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
      setBusy(false);
    }
  };

  const title = (
    <span>
      {mode === "view" ? "Stock movements" : "Edit stock"} ·{" "}
      <span className="font-mono text-[0.9em]">{row.skuCode}</span>
    </span>
  );

  if (mode === "view") {
    return (
      <Modal open onClose={onClose} title={title} description={row.productTitle} size="xl" loading={!detail && !loadError}>
        {loadError ? (
          <p className="p-6 text-center text-sm text-danger">{loadError}</p>
        ) : detail ? (
          <StockMovementsTable
            movements={detail.movements}
            hasMore={detail.hasMore}
            emptyLabel="Nothing has moved through this SKU yet."
          />
        ) : null}
      </Modal>
    );
  }

  const editable = !!detail && !owned;
  return (
    <>
    {expiry.element}
    <Modal
      open
      onClose={onClose}
      busy={busy}
      title={title}
      description={row.productTitle}
      loading={!detail && !loadError}
      footer={
        <>
          <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {editable && (
            <Button size="sm" disabled={busy || unchanged} onClick={() => void submit()}>
              {busy && <Spinner />}
              Adjust stock
            </Button>
          )}
        </>
      }
    >
      {loadError ? (
        <p className="p-2 text-center text-sm text-danger">{loadError}</p>
      ) : (
        <div className="space-y-3">
          {owned && (
            <p className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-body)]">
              These are a seller&apos;s own units — their record of goods physically held, not ours to edit. Read-only.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">Real stock</span>
              <input
                className={controlClass(false)}
                type="number"
                min={0}
                step={1}
                value={stock}
                disabled={!editable}
                onChange={(e) => changeStock(e.target.value)}
              />
              <span className="text-[11px] text-[var(--text-muted)]">Ours. What orders decrement. Never shown to buyers.</span>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">Public stock</span>
              <input
                className={controlClass(Boolean(error))}
                type="number"
                min={0}
                step={1}
                value={virtual}
                disabled={!editable}
                aria-invalid={error ? true : undefined}
                onChange={(e) => changeVirtual(e.target.value)}
              />
              <span className="text-[11px] text-[var(--text-muted)]">What the storefront shows. Equal by default; may be held lower.</span>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">Reason</span>
            <input
              className={controlClass(false)}
              value={reason}
              disabled={!editable}
              placeholder="Restock, count correction…"
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <div className="text-xs">
            Change:{" "}
            <span className={delta === 0 ? "text-[var(--text-muted)]" : delta > 0 ? "font-semibold text-success" : "font-semibold text-danger"}>
              {delta === 0 ? "—" : `${delta > 0 ? "+" : ""}${delta} units`}
            </span>
          </div>
          {error && (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          )}
          {editable && detail && perishable && (
            <PerishableSkuActions
              productId={productId}
              skuId={row.skuId}
              skuCode={row.skuCode}
              stock={detail.sku.stock}
              onChanged={onSaved}
            />
          )}
        </div>
      )}
    </Modal>
    </>
  );
}
