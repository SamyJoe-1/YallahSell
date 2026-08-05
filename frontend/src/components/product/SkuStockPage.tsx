"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { fieldClass } from "@/components/form/Field";
import { ProductNav } from "./ProductNav";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import {
  adjustSkuStock,
  describeVariety,
  fetchSkuStock,
  type SkuStockDetail,
} from "@/lib/api/product-pages";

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
 * THE MOVEMENT LOG IS A PROTOTYPE. There is no `stock_movements` table yet, so
 * the server returns fixture rows flagged `prototype`, and this page says so
 * out loud. The shape is the real one — append-only, keyed on the SKU, running
 * balance stored — so wiring the table in later changes the loader and not this
 * component.
 */
export function SkuStockPage({
  productId,
  skuId,
}: {
  productId: number;
  skuId: string;
}) {
  const user = useDashboardUser();
  const canEdit = (user?.permissions ?? []).includes("products.stock");

  const [detail, setDetail] = React.useState<SkuStockDetail | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const [stock, setStock] = React.useState("0");
  const [virtual, setVirtual] = React.useState("0");
  const [reason, setReason] = React.useState("");

  /** What the server said when this page painted — the compare-and-swap value. */
  const expectedRef = React.useRef(0);

  const load = React.useCallback(() => {
    fetchSkuStock(productId, skuId)
      .then((d) => {
        setLoadError(null);
        setDetail(d);
        setStock(String(d.sku.stock));
        setVirtual(String(d.sku.virtualStock));
        expectedRef.current = d.sku.stock;
      })
      .catch((e: unknown) =>
        setLoadError(e instanceof Error ? e.message : "Could not load this SKU."),
      );
  }, [productId, skuId]);

  React.useEffect(load, [load]);

  /**
   * Editing real stock drags public stock along ONLY while the two agree.
   * Once someone has deliberately held public below real, a restock must not
   * silently undo that decision.
   */
  const changeStock = (v: string): void => {
    const linked = stock === virtual;
    setStock(v);
    if (linked) setVirtual(v);
  };

  const submit = async (): Promise<void> => {
    const s = Math.max(0, Math.floor(Number(stock) || 0));
    const v = Math.max(0, Math.floor(Number(virtual) || 0));
    if (v > s) {
      setError(
        `Public stock (${v}) cannot be higher than real stock (${s}) — the storefront would promise units that do not exist.`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const updated = await adjustSkuStock(productId, {
        skuId,
        stock: s,
        virtualStock: v,
        expectedStock: expectedRef.current,
        reason: reason.trim() || undefined,
      });
      setSaved(true);
      setReason("");
      expectedRef.current = updated.stock;
      // Re-read for the ledger, which now has one more entry to show.
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The adjustment failed.");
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

  const { sku, movements } = detail;
  const owned = Boolean(sku.ownerSellerId);
  const editable = canEdit && !owned;
  const delta = (Math.floor(Number(stock) || 0)) - expectedRef.current;

  return (
    <div className="space-y-4">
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
          >
            <input
              className={fieldClass}
              type="number"
              min={0}
              step={1}
              value={stock}
              disabled={!editable}
              onChange={(e) => changeStock(e.target.value)}
            />
          </Cell>

          <Cell
            label="Public stock"
            hint="What the storefront shows. Equal by default; may be held lower."
          >
            <input
              className={fieldClass}
              type="number"
              min={0}
              step={1}
              value={virtual}
              disabled={!editable}
              onChange={(e) => setVirtual(e.target.value)}
            />
          </Cell>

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

          <Cell label="Reason" hint="Recorded on the activity log, not the row.">
            <input
              className={fieldClass}
              value={reason}
              disabled={!editable}
              placeholder="Restock, count correction…"
              onChange={(e) => setReason(e.target.value)}
            />
          </Cell>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-4">
          {saved && <span className="text-xs font-semibold text-success">Saved</span>}
          {error && <span className="text-xs font-medium text-danger">{error}</span>}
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
          {movements.some((m) => m.prototype) && (
            <span
              className="rounded-full bg-warning/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-warning"
              title="There is no stock_movements table yet. These rows are placeholder data in the shape the real ledger will return."
            >
              Prototype data
            </span>
          )}
        </div>

        {movements.length === 0 ? (
          <p className="p-8 text-center text-sm text-[var(--text-body)]">
            Nothing has moved through this SKU yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[42rem] text-sm">
              <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase tracking-wide text-[var(--text-body)]">
                <tr>
                  <th className="px-4 py-2.5 text-start font-semibold">When</th>
                  <th className="px-4 py-2.5 text-start font-semibold">Movement</th>
                  <th className="px-4 py-2.5 text-start font-semibold">Reference</th>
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
                    <td className="px-4 py-2.5">{m.summary}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[var(--text-body)]">
                      {m.reference ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-[var(--text-body)]">
                      {m.actorLabel ?? "—"}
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
        )}
      </section>
    </div>
  );
}

function Cell({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {label}
      </span>
      {children}
      {hint && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}
    </div>
  );
}
