"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import * as React from "react";
import { useExpiryPrompt, withExpiry } from "@/components/stock/ExpiryDatePrompt";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { controlClass } from "@/components/form/Field";
import {
  failuresToErrors,
  maxLength,
  reportValidation,
  validateValues,
  type FormSchema,
} from "@/lib/form";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";

import { ProductNav } from "./ProductNav";
import { StockMovementsTable } from "./StockMovementsTable";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import {
  adjustSkuStock,
  describeVariety,
  fetchSkuStock,
  type SkuStockDetail,
} from "@/lib/api/product-pages";

interface StockValues extends Record<string, unknown> {
  stock: number;
  virtual: number;
  reason: string;
}

const STOCK_SCHEMA: FormSchema<StockValues> = {
  stock: { label: "Real stock", rules: [] },
  virtual: { label: "Public stock", rules: [] },
  reason: { label: "Reason", rules: [maxLength(255)] },
};

/**
 * PART 3 (detail) — one SKU's stock, and every unit that moved in or out of it.
 *
 * THE TWO NUMBERS ARE INDEPENDENT INPUTS, which is what the owner asked for:
 *   • Stock  — real physical units. Ours. What orders decrement.
 *   • Public — what the storefront shows. Starts equal to Stock; may be set
 *              lower deliberately. Never higher, because a storefront promising
 *              units that do not exist is an oversell with a nicer name.
 * Typing into Stock carries Public with it while the two are still equal, so
 * the common case ("we received 50 more") is one field, and the uncommon one
 * ("show 30 of the 50") is still available.
 *
 * THE SAVE IS AN ATOMIC CONDITIONAL WRITE. The page sends the stock figure it
 * displayed, and the server's UPDATE only matches if the row still holds it.
 * An admin who opened this at 40 units and types 45 while three sell underneath
 * them gets a conflict, not three resurrected units.
 *
 * THE MOVEMENT LOG IS REAL. The server merges `order_stock_moves` (a confirm
 * deducts, a return/reset/archive puts back) with the manual-correction rows in
 * `activity_log`, newest first, and walks the running balance back from the
 * SKU's current stock. `hasMore` is true when older rows exist beyond the
 * window; the note under the table says so rather than paginating — this is a
 * cold path nobody scrolls for years of history on.
 */
export function SkuStockPage({
  productId,
  skuId,
}: {
  productId: number;
  skuId: string;
}) {
  const user = useDashboardUser();
  const isMerchant = hasMerchantActions(user?.roleKey);
  const canEdit = (user?.permissions ?? []).includes("products.stock");

  const [detail, setDetail] = React.useState<SkuStockDetail | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [saved, setSaved] = React.useState(false);

  const [stock, setStock] = React.useState("0");
  const [virtual, setVirtual] = React.useState("0");
  const [reason, setReason] = React.useState("");
  const expiry = useExpiryPrompt();

  /** What the server said when this page painted — the compare-and-swap value. */
  const expectedRef = React.useRef(0);
  /** Public − Real; editing Real moves Public by the same amount. */
  const gapRef = React.useRef(0);

  const load = React.useCallback(() => {
    fetchSkuStock(productId, skuId)
      .then((d) => {
        setLoadError(null);
        setDetail(d);
        setStock(String(d.sku.stock));
        setVirtual(String(d.sku.virtualStock));
        expectedRef.current = d.sku.stock;
        gapRef.current = d.sku.virtualStock - d.sku.stock;
      })
      .catch((e: unknown) =>
        setLoadError(e instanceof Error ? e.message : "Could not load this SKU."),
      );
  }, [productId, skuId]);

  React.useEffect(load, [load]);

  /**
   * Editing real stock moves public stock by the SAME amount, so a deliberate
   * gap (real 900 / public 800) survives a restock or a correction
   * (real 700 / public 600). Typing public directly resets the gap.
   */
  const changeStock = (v: string): void => {
    setStock(v);
    const next = Math.max(0, Math.floor(Number(v) || 0));
    setVirtual(String(Math.max(0, next + gapRef.current)));
  };

  const changeVirtual = (v: string): void => {
    setVirtual(v);
    gapRef.current =
      Math.max(0, Math.floor(Number(v) || 0)) - Math.max(0, Math.floor(Number(stock) || 0));
  };

  const submit = async (): Promise<void> => {
    const s = Math.max(0, Math.floor(Number(stock) || 0));
    const v = Math.max(0, Math.floor(Number(virtual) || 0));

    const found = validateValues(STOCK_SCHEMA, { stock: s, virtual: v, reason });
    setFieldErrors(failuresToErrors(found));
    if (!reportValidation(found)) return;

    setBusy(true);
    setSaved(false);
    try {
      const added = s - expectedRef.current;
      const updated = await withExpiry(
        expiry.ask,
        added > 0 && detail ? [{ key: skuId, skuCode: detail.sku.code, qty: added }] : [],
        (dates) =>
          adjustSkuStock(productId, {
            skuId,
            stock: s,
            virtualStock: v,
            expectedStock: expectedRef.current,
            reason: reason.trim() || undefined,
            expiresAt: dates?.[skuId],
          }),
      );
      if (!updated) return;
      setSaved(true);
      setReason("");
      notify.success("Stock adjusted");
      expectedRef.current = updated.stock;
      // Re-read for the ledger, which now has one more entry to show.
      load();
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={load}>
          Retry
        </Button>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="h-64 animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]" />
    );
  }

  const { sku, movements, hasMore } = detail;
  const owned = Boolean(sku.ownerSellerId);
  const editable = canEdit && !owned;
  const delta = (Math.floor(Number(stock) || 0)) - expectedRef.current;

  return (
    <div className="space-y-4">
      {expiry.element}
      <ProductNav productId={productId} />

      {/*
        This is the one page below the four tabs, so it keeps a single line of
        identity — WHICH SKU you are adjusting. Without it the units on screen
        belong to no visible thing, which is a different problem from the
        "Part N" block the tabs dropped.
      */}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Link
          href={`/products/${productId}/stock`}
          className="text-xs font-semibold text-[var(--brand)] hover:underline"
        >
          ← All SKUs
        </Link>
        <span className="text-sm font-semibold">{sku.code}</span>
        <span className="text-xs text-[var(--text-muted)]">
          {describeVariety(sku)} · {sku.countryCode}
        </span>
      </div>

      {owned && (
        <p className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-body)]">
          These are a seller&apos;s own units — their record of goods physically
          held, not ours to edit. Read-only.
        </p>
      )}

      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 className="mb-3 text-sm font-semibold tracking-tight">Units</h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Cell
            label="Real stock"
            hint="Ours. What orders decrement. Never shown to buyers."
            name="stock"
          >
            <input
              className={controlClass(Boolean(fieldErrors.stock))}
              type="number"
              min={0}
              step={1}
              value={stock}
              disabled={!editable}
              onChange={(e) => changeStock(e.target.value)}
            />
          </Cell>

          {!isMerchant && (
          <Cell
            label="Public stock"
            hint="What the storefront shows. Equal by default; may be held lower."
            name="virtual"
            error={fieldErrors.virtual}
          >
            <input
              className={controlClass(Boolean(fieldErrors.virtual))}
              type="number"
              min={0}
              step={1}
              value={virtual}
              disabled={!editable}
              aria-invalid={fieldErrors.virtual ? true : undefined}
              onChange={(e) => changeVirtual(e.target.value)}
            />
          </Cell>
          )}

          <Cell label="Change" hint="Against the figure this page loaded.">
            <div className="flex h-10 items-center">
              <span
                className={
                  delta === 0
                    ? "text-sm text-[var(--text-muted)]"
                    : delta > 0
                      ? "text-sm font-semibold text-success"
                      : "text-sm font-semibold text-danger"
                }
              >
                {delta === 0 ? "—" : `${delta > 0 ? "+" : ""}${delta} units`}
              </span>
            </div>
          </Cell>

          <Cell
            label="Reason"
            hint="Recorded on the activity log, not the row."
            name="reason"
            error={fieldErrors.reason}
          >
            <input
              className={controlClass(Boolean(fieldErrors.reason))}
              value={reason}
              disabled={!editable}
              placeholder="Restock, count correction…"
              onChange={(e) => setReason(e.target.value)}
            />
          </Cell>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
          {saved && <span className="text-xs font-semibold text-success">Saved</span>}
          {editable && (
            <Button size="sm" disabled={busy || delta === 0 && virtual === String(sku.virtualStock)} onClick={() => void submit()}>
              {busy && <Spinner />}
              Adjust stock
            </Button>
          )}
        </div>
      </section>

      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-3">
          <h2 className="text-sm font-semibold tracking-tight">Movement log</h2>
        </div>

        <StockMovementsTable
          movements={movements}
          hasMore={hasMore}
          emptyLabel="Nothing has moved through this SKU yet."
        />
      </section>
    </div>
  );
}

/**
 * A labelled cell in the Units row. Not `FieldShell` — one of these holds a
 * computed figure rather than a control — but it carries the same two hooks
 * the form layer needs: a `data-field` anchor to scroll to, and an sr-only
 * error slot.
 */
function Cell({
  label,
  hint,
  name,
  error,
  children,
}: {
  label: string;
  hint?: string;
  name?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1" data-field={name}>
      <span
        className={`text-[11px] font-semibold uppercase tracking-wide ${
          error ? "text-danger" : "text-[var(--text-body)]"
        }`}
      >
        {label}
      </span>
      {children}
      {hint && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}
      {error && (
        <span role="alert" className="sr-only">
          {error}
        </span>
      )}
    </div>
  );
}
