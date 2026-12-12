"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { CountryFlag } from "@/lib/flag";
import { cn } from "@/lib/cn";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { AllocateDialog } from "@/components/stock/AllocateDialog";
import { useExpiryPrompt, withExpiry } from "@/components/stock/ExpiryDatePrompt";
import { fetchSkuLists, setSkuListTotal, type SkuListEntry } from "@/lib/api/sku-list";

/**
 * 073 — the product's PHYSICAL SKUs, under the Drop-shipping / Services
 * switches on the Markets & SKUs page: one line per SKU code with its total
 * stock and what is still unallocated.
 *
 * Editing the total (a `products.stock` holder) changes the total only — when
 * several owners share the SKU the difference becomes unallocated and the
 * Allocate pop-up opens on it straight away. With one owner the owner moves
 * with it. "Allocate" shows only while something is left to allocate.
 */
export function PhysicalSkuTable({
  productId,
  canStock,
  reloadKey,
  onChanged,
}: {
  productId: number;
  canStock: boolean;
  /** Bumped by the page after a save, so the table re-reads. */
  reloadKey: number;
  /** A total or allocation changed owner stock — the page should re-read. */
  onChanged: () => void;
}): React.JSX.Element | null {
  const [rows, setRows] = React.useState<SkuListEntry[] | null>(null);
  const [drafts, setDrafts] = React.useState<Record<string, string>>({});
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [allocateIds, setAllocateIds] = React.useState<string[] | null>(null);
  const [tick, setTick] = React.useState(0);
  const expiry = useExpiryPrompt();

  React.useEffect(() => {
    let alive = true;
    fetchSkuLists({ productId })
      .then((r) => {
        if (!alive) return;
        setRows(r);
        setDrafts({});
      })
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, [productId, reloadKey, tick]);

  if (!rows || rows.length === 0) return null;

  const saveTotal = async (e: SkuListEntry): Promise<void> => {
    const raw = drafts[e.id];
    const next = Math.max(0, Math.trunc(Number(raw)));
    if (raw === undefined || !Number.isFinite(next) || next === e.stock) return;
    setBusyId(e.id);
    try {
      const added = next - e.stock;
      const saved = await withExpiry(
        expiry.ask,
        added > 0 ? [{ key: e.id, skuCode: e.code, qty: added }] : [],
        (dates) =>
          setSkuListTotal({ skuListId: e.id, stock: next, expectedStock: e.stock, expiresAt: dates?.[e.id] }),
      );
      if (!saved) return;
      notify.success(`${e.code}: physical stock ${e.stock} → ${saved.stock}`);
      setTick((t) => t + 1);
      onChanged();
      if (saved.unallocated !== 0) setAllocateIds([saved.id]);
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--border)]">
      <table className="w-full text-[12.5px] max-sm:block">
        <thead className="max-sm:hidden">
          <tr className="text-[10.5px] uppercase tracking-wide text-[var(--text-muted)]">
            <th className="px-3 py-1.5 text-start font-semibold">SKU</th>
            <th className="px-3 py-1.5 text-end font-semibold">Total stock</th>
            <th className="px-3 py-1.5 text-end font-semibold">Unallocated</th>
            <th className="px-3 py-1.5" />
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {rows.map((e) => (
            <tr
              key={e.id}
              // Below `sm` each row is a card: SKU on its own line, then the numbers.
              className="border-t border-[var(--border)]/60 max-sm:flex max-sm:flex-wrap max-sm:items-start max-sm:gap-4 max-sm:p-3 max-sm:first:border-t-0"
            >
              <td className="px-3 py-1.5 max-sm:w-full max-sm:p-0">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <CountryFlag code={e.countryCode} size={14} className="rounded-[2px]" />
                  <span className="whitespace-nowrap font-mono font-semibold text-[var(--text)]">{e.code}</span>
                  <span className="text-[10.5px] text-[var(--text-muted)]">
                    {[e.isDropshipping && "Drop-shipping", e.isServices && "Services"].filter(Boolean).join(" · ")}
                    {e.owners.length > 1 ? ` · ${e.owners.length} owners` : ""}
                  </span>
                </span>
              </td>
              <td className="px-3 py-1.5 text-end max-sm:p-0 max-sm:text-start">
                <span className="mb-1 block text-[10.5px] font-normal uppercase text-[var(--text-muted)] sm:hidden">Total stock</span>
                {canStock ? (
                  <input
                    type="number"
                    min={0}
                    step={1}
                    disabled={busyId === e.id}
                    value={drafts[e.id] ?? String(e.stock)}
                    onChange={(ev) => setDrafts((d) => ({ ...d, [e.id]: ev.target.value }))}
                    onBlur={() => void saveTotal(e)}
                    onKeyDown={(ev) => {
                      if (ev.key === "Enter") (ev.target as HTMLInputElement).blur();
                    }}
                    className="h-7 w-24 rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-2 text-end tabular-nums"
                    aria-label={`Total stock of ${e.code}`}
                  />
                ) : (
                  <span className="tabular-nums">{e.stock}</span>
                )}
              </td>
              <td
                className={cn(
                  "px-3 py-1.5 text-end font-semibold tabular-nums max-sm:p-0 max-sm:text-start",
                  e.unallocated > 0 && "text-warning",
                  e.unallocated < 0 && "text-danger",
                  e.unallocated === 0 && "text-[var(--text-muted)]",
                )}
              >
                <span className="mb-1 block text-[10.5px] font-normal uppercase text-[var(--text-muted)] sm:hidden">Unallocated</span>
                {e.unallocated > 0 ? "+" : ""}
                {e.unallocated}
              </td>
              <td className="px-3 py-1.5 text-end max-sm:ms-auto max-sm:self-end max-sm:p-0">
                {canStock && e.unallocated !== 0 && (
                  <Button
                    size="sm"
                    variant="warning"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => setAllocateIds([e.id])}
                  >
                    Allocate
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {expiry.element}
      <AllocateDialog
        open={allocateIds !== null}
        ids={allocateIds ?? undefined}
        onClose={() => setAllocateIds(null)}
        onDone={() => {
          setTick((t) => t + 1);
          onChanged();
        }}
      />
    </div>
  );
}
