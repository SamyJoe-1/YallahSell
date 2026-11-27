"use client";

import { symbolLabel } from "@/lib/currency";
import * as React from "react";
import { cn } from "@/lib/cn";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchDialCodes } from "@/lib/api/geo";
import { ImageZoom } from "@/components/ui/ImageZoom";
import {
  fetchCrossSellBoard,
  saveCrossSell,
  type CrossSellBoard,
  type CrossSellCandidate,
} from "@/lib/api/pricing";

/**
 * WHAT ONE SKU IS OFFERED BESIDE, AND AT WHAT PRICE (036 — SKU→SKU).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * TWO MODES, ONE BOARD
 * ═════════════════════════════════════════════════════════════════════════════
 *   view — ONLY the SKUs this source is already cross-sold with. Edit the
 *          price, or remove the link. No search — it is a short, known list.
 *   add  — the WHOLE same-country catalogue for this owner: the linked ones
 *          (flagged, editable) and everything not yet linked. Search to narrow.
 *
 * Both save the same way: the list goes up WHOLE, targets left out are unlinked.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * COUNTRY IS THE HARD SCOPE
 * ═════════════════════════════════════════════════════════════════════════════
 * The board only ever shows SKUs in the SOURCE SKU's country — the server
 * enforces it and a cross-country edge is not even storable. Nothing to choose
 * here; it just is.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * VALIDATION IS DEFERRED TO SAVE
 * ═════════════════════════════════════════════════════════════════════════════
 * Ticking a SKU does NOT immediately flash "price required". Errors appear only
 * after Save is pressed with something wrong, and clear as you fix them.
 */

interface Picked {
  /** skuId → the price string being edited. */
  [skuId: string]: string;
}

export interface CrossSellDialogProps {
  open: boolean;
  mode: "view" | "add";
  onClose: () => void;
  sourceSkuId: string | null;
  sourceCode?: string;
  merchantKey: string;
  merchantLabel?: string;
  onSaved: () => void;
}

export function CrossSellDialog({
  open,
  mode,
  onClose,
  sourceSkuId,
  sourceCode,
  merchantKey,
  merchantLabel,
  onSaved,
}: CrossSellDialogProps) {
  const [board, setBoard] = React.useState<CrossSellBoard | null>(null);
  const [picked, setPicked] = React.useState<Picked>({});
  const [search, setSearch] = React.useState("");
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  /** Errors are shown only after a Save attempt. */
  const [attempted, setAttempted] = React.useState(false);

  const [flags, setFlags] = React.useState<Record<number, string | null>>({});
  React.useEffect(() => {
    fetchDialCodes()
      .then((list) =>
        setFlags(Object.fromEntries(list.map((d) => [d.countryId, d.flagSvg]))),
      )
      .catch(() => undefined);
  }, []);

  // Debounced search — a LIKE over the catalogue, not per keystroke. "view"
  // mode has no search box, so this never fires there.
  const [term, setTerm] = React.useState("");
  React.useEffect(() => {
    const id = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(id);
  }, [search]);

  React.useEffect(() => {
    if (!open || sourceSkuId == null) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetchCrossSellBoard(
      sourceSkuId,
      merchantKey,
      mode === "add" ? term || undefined : undefined,
      mode === "view",
    )
      .then((b) => {
        if (cancelled) return;
        setBoard(b);
        // Seed the editor from what is already linked + priced, so a save
        // right after opening doesn't silently unprice anything.
        setPicked((prev) => {
          const next: Picked = { ...prev };
          for (const c of b.candidates) {
            for (const s of c.skus) {
              if (s.crossSellPrice != null && next[s.skuId] === undefined) {
                next[s.skuId] = s.crossSellPrice;
              }
            }
          }
          return next;
        });
      })
      .catch((e) => {
        if (!cancelled) setLoadError(friendlyMessage(e).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, sourceSkuId, merchantKey, term, mode]);

  // Full reset only on close.
  React.useEffect(() => {
    if (open) return;
    setPicked({});
    setSearch("");
    setTerm("");
    setBoard(null);
    setAttempted(false);
  }, [open]);

  function toggleSku(skuId: string, autoPrice?: string): void {
    setPicked((prev) => {
      const next = { ...prev };
      if (next[skuId] !== undefined) delete next[skuId];
      else next[skuId] = autoPrice ?? "";
      return next;
    });
  }

  const errors = React.useMemo(() => {
    const out: Record<string, string> = {};
    if (!board || !attempted) return out;
    for (const c of board.candidates) {
      for (const s of c.skus) {
        const v = picked[s.skuId];
        if (v === undefined) continue;
        const raw = v.trim();
        if (raw === "") out[s.skuId] = "Price required";
        else if (!/^\d+(\.\d{1,2})?$/.test(raw)) out[s.skuId] = "Amount only";
        else if (s.minPrice !== undefined && Number(raw) < Number(s.minPrice)) {
          out[s.skuId] = `Min ${s.minPrice}`;
        }
      }
    }
    return out;
  }, [board, picked, attempted]);

  const count = Object.keys(picked).length;

  function validate(): boolean {
    if (!board) return false;
    for (const c of board.candidates) {
      for (const s of c.skus) {
        const v = picked[s.skuId];
        if (v === undefined) continue;
        const raw = v.trim();
        if (raw === "" || !/^\d+(\.\d{1,2})?$/.test(raw)) return false;
        if (s.minPrice !== undefined && Number(raw) < Number(s.minPrice)) return false;
      }
    }
    return true;
  }

  async function onSave(): Promise<void> {
    if (sourceSkuId == null) return;
    setAttempted(true);
    if (!validate()) {
      notify.error("Some cross-sell prices are missing or below the minimum.");
      return;
    }
    setBusy(true);
    try {
      const targets = Object.entries(picked).map(([skuId, price]) => ({
        skuId,
        price: price.trim(),
      }));
      const n = await saveCrossSell(sourceSkuId, merchantKey, targets, mode === "view");
      notify.success(`Cross-sell list saved (${n} variant${n === 1 ? "" : "s"}).`);
      onSaved();
      onClose();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "view" ? "Cross-sell — current" : "Cross-sell — add";
  const desc = [
    sourceCode ?? board?.sourceCode,
    board?.countryCode,
    merchantKey === "0" ? "Drop-shipping" : `Services — ${merchantLabel ?? ""}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      loading={loading && board === null}
      size="xl"
      title={title}
      description={desc}
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[var(--text-muted)]">
            {count} variant{count === 1 ? "" : "s"} selected
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={onSave} loading={busy}>
              Save
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        {mode === "add" ? (
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search products…"
            className="h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-[var(--ring)]/30"
          />
        ) : null}

        {loadError ? <p className="text-sm text-danger">{loadError}</p> : null}

        {board && board.candidates.length === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">
            {mode === "view"
              ? "This variant has no cross-sells yet — use Add."
              : merchantKey === "0"
                ? "No other drop-shipping variants in this country."
                : "This account holds no other variants in this country."}
          </p>
        ) : null}

        <div className="grid max-h-[26rem] grid-cols-1 gap-2 overflow-y-auto pe-1 sm:grid-cols-2">
          {board?.candidates.map((c) => {
            const chosen = c.skus.filter((s) => picked[s.skuId] !== undefined);
            const isSelected = chosen.length > 0;
            return (
              <div
                key={c.productId}
                className={cn(
                  "rounded-[var(--radius-md)] border p-2 transition-colors",
                  isSelected
                    ? "border-primary-500 ring-1 ring-primary-500/30"
                    : "border-[var(--border)]",
                )}
              >
                <div className="flex w-full items-center gap-2">
                  {c.thumbnail ? (
                    <ImageZoom
                      src={c.thumbnail}
                      alt={c.title}
                      width={32}
                      height={32}
                      className="h-8 w-8 rounded object-cover"
                    />
                  ) : (
                    <span className="h-8 w-8 rounded bg-[var(--surface-muted)]" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{c.title}</span>
                    <span className="block text-xs text-[var(--text-muted)]">
                      {c.skus.length} variant{c.skus.length === 1 ? "" : "s"}
                      {isSelected ? ` · ${chosen.length} selected` : ""}
                    </span>
                  </span>
                </div>

                <ul className="mt-2 space-y-1 border-t border-[var(--border)] pt-2">
                  {c.skus.map((s) => {
                    const on = picked[s.skuId] !== undefined;
                    const err = errors[s.skuId];
                    return (
                      <li key={s.skuId} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() =>
                            toggleSku(
                              s.skuId,
                              board?.autoFill ? s.autoPrice : undefined,
                            )
                          }
                          className="h-4 w-4 accent-[var(--color-primary)]"
                          aria-label={`Offer ${s.code}`}
                        />
                        {flags[s.countryId] ? (
                          // eslint-disable-next-line @next/next/no-img-element -- 14px flag.
                          <img
                            src={flags[s.countryId]!}
                            alt={s.countryCode}
                            width={14}
                            height={10}
                            className="shrink-0 rounded-[2px]"
                          />
                        ) : null}
                        <span className="min-w-0 flex-1 truncate text-xs">
                          {s.code}
                          {s.variety ? (
                            <span className="text-[var(--text-muted)]"> · {s.variety}</span>
                          ) : null}
                        </span>
                        <span className="flex h-8 w-32 shrink-0 items-stretch overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border)]">
                          <span className="flex select-none items-center border-e border-[var(--border)] bg-[var(--surface-muted)] px-1.5 text-[10px] text-[var(--text-muted)]">
                            {symbolLabel(s.currencySymbol)}
                          </span>
                          <input
                            inputMode="decimal"
                            disabled={!on}
                            value={picked[s.skuId] ?? ""}
                            onChange={(e) =>
                              setPicked((p) => ({ ...p, [s.skuId]: e.target.value }))
                            }
                            placeholder={s.minPrice ? `Min ${s.minPrice}` : "Price"}
                            className={cn(
                              "h-full w-full border-0 bg-transparent px-1.5 text-xs tabular-nums outline-none disabled:opacity-50",
                              err && "text-danger",
                            )}
                          />
                        </span>
                        {on ? (
                          <button
                            type="button"
                            onClick={() => toggleSku(s.skuId)}
                            aria-label={`Remove ${s.code}`}
                            className="shrink-0 rounded p-1 text-[var(--text-muted)] transition-colors hover:bg-danger/10 hover:text-danger"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                              <path d="M6 6l12 12M18 6L6 18" />
                            </svg>
                          </button>
                        ) : (
                          <span className="w-[22px] shrink-0" />
                        )}
                      </li>
                    );
                  })}
                </ul>
                {c.skus.some((s) => errors[s.skuId]) ? (
                  <p className="mt-1 text-xs text-danger">
                    {c.skus.map((s) => errors[s.skuId]).find(Boolean)}
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
