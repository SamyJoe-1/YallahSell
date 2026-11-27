"use client";

import { symbolLabel } from "@/lib/currency";
import * as React from "react";
import { cn } from "@/lib/cn";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { fetchDialCodes } from "@/lib/api/geo";
import {
  fetchProductPricing,
  saveProductPricing,
  type PricingGroup,
  type PricingSkuRow,
  type ProductPricing,
} from "@/lib/api/pricing";
import { CrossSellDialog } from "./CrossSellDialog";

/**
 * ONE dialog for everything a product sells for (035).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THE TWO GROUPS LOOK DIFFERENT
 * ═════════════════════════════════════════════════════════════════════════════
 * They are two businesses, and the SAME COLUMN HEADING means two opposite
 * things in them. Rendering one table with a mode flag would have hidden that:
 *
 *   Drop-shipping   "Cost" is OUR COST — read-only, with the "?" saying so.
 *                   "Selling price" (043) is the optional configured PRIMARY
 *                   price: empty resolves to `cost + operation` (± the country's
 *                   primary margin), anything typed must clear `cost +
 *                   operation`. "Up-sell" is optional; empty resolves to cost +
 *                   the country's auto amount, and anything typed must clear the
 *                   minimum.
 *   Services        "Price" is THE MERCHANT'S OWN SELLING PRICE — editable,
 *                   optional, and purely informational. "Up-sell" is optional
 *                   with NO fallback: empty means he does not offer up-sell and
 *                   the button will not appear on his orders.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * VALIDATION HAPPENS UNDER THE CURSOR, AND AGAIN ON THE SERVER
 * ═════════════════════════════════════════════════════════════════════════════
 * Every row arrives carrying its own `minPrice` and `autoPrice`, already
 * resolved for that SKU's cost and country. The field turns red the moment the
 * number goes under, and Save stays disabled while any row is invalid — but the
 * server re-derives and re-checks all of it regardless. This is the courtesy;
 * `PricingService` is the gate.
 *
 * Cross-sell is a BUTTON IN HERE rather than a second row action, because it is
 * the same question ("what does this product sell for, and beside what") asked
 * about a different table. Two entry points would have meant two places to
 * forget the permission.
 */

/** The editable state of one row — strings only, never parsed. See api/pricing. */
interface Draft {
  sellPrice: string;
  upSellPrice: string;
  /** 044 — giveaway flag. A plain boolean, unrelated to the price fields. */
  isFreeGift: boolean;
  /** 116 — selective (hand-picked, default) | opened (every priced SKU). */
  crossSellMode: "selective" | "opened";
}

function draftOf(row: PricingSkuRow): Draft {
  return {
    sellPrice: row.sellPrice ?? "",
    upSellPrice: row.upSellPrice ?? "",
    isFreeGift: row.isFreeGift,
    crossSellMode: row.crossSellMode ?? "selective",
  };
}

/**
 * Why a value is not acceptable, or null.
 *
 * Comparison is on NUMBERS here and on Decimals server-side, and that is fine:
 * this decides whether to paint a field red, not what gets stored. A row that
 * disagrees at the seventh decimal fails the server check and reports it. What
 * must never happen is the reverse — the client accepting something the server
 * refuses — and a JS float is not looser than a Decimal at two places.
 */
function priceError(value: string, min?: string): string | null {
  const raw = value.trim();
  if (raw === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return "Amount only, up to 2 decimals";
  if (min !== undefined && Number(raw) < Number(min)) return `Minimum ${min}`;
  return null;
}

export interface PricingDialogProps {
  open: boolean;
  onClose: () => void;
  productId: number | null;
  /** Fallback title while the payload loads. */
  productTitle?: string | null;
  /** False for a viewer without `products.pricing` — read-only, no Save. */
  canEdit: boolean;
}

export function PricingDialog({
  open,
  onClose,
  productId,
  productTitle,
  canEdit,
}: PricingDialogProps) {
  const [data, setData] = React.useState<ProductPricing | null>(null);
  const [drafts, setDrafts] = React.useState<Record<string, Draft>>({});
  const [loading, setLoading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  /**
   * The open cross-sell editor: which SOURCE SKU row, its group, and the mode.
   *   view — only what this SKU is already cross-sold with (edit price / delete).
   *   add  — the whole same-country catalogue (mine and not).
   */
  const [crossSell, setCrossSell] = React.useState<{
    row: PricingSkuRow;
    group: PricingGroup;
    mode: "view" | "add";
  } | null>(null);

  // countryId → flag SVG, for the flag that sits before each SKU code. One
  // reference-tier fetch, shared with the same list the Orders page uses.
  const [flags, setFlags] = React.useState<Record<number, string | null>>({});
  React.useEffect(() => {
    fetchDialCodes()
      .then((list) =>
        setFlags(Object.fromEntries(list.map((d) => [d.countryId, d.flagSvg]))),
      )
      .catch(() => undefined);
  }, []);

  const load = React.useCallback(() => {
    if (productId == null) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetchProductPricing(productId)
      .then((p) => {
        if (cancelled) return;
        setData(p);
        const next: Record<string, Draft> = {};
        for (const g of p.groups) {
          for (const r of g.rows) next[`${g.merchantKey}:${r.skuId}`] = draftOf(r);
        }
        setDrafts(next);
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
  }, [productId]);

  React.useEffect(() => {
    if (!open) return;
    // The dialog is already on screen by now — Modal never waits on this. See
    // the contract at the top of Modal.tsx.
    setData(null);
    setDrafts({});
    setBusy(false);
    return load();
  }, [open, load]);

  const errors = React.useMemo(() => {
    const out: Record<string, string | null> = {};
    if (!data) return out;
    for (const g of data.groups) {
      for (const r of g.rows) {
        const key = `${g.merchantKey}:${r.skuId}`;
        const d = drafts[key];
        if (!d) continue;
        // The floor is a drop-shipping rule. On Services the merchant sets his
        // own numbers and nothing of ours bounds them.
        out[`${key}:up`] = priceError(d.upSellPrice, r.minPrice);
        // Drop-shipping (platform) "Selling price" is floored at cost + operation
        // (043); on Services `sellPrice` is the merchant's own, unbounded.
        out[`${key}:sell`] = priceError(
          d.sellPrice,
          g.merchantKey === "0" ? r.primaryMinPrice : undefined,
        );
      }
    }
    return out;
  }, [data, drafts]);

  const hasError = Object.values(errors).some(Boolean);

  const dirty = React.useMemo(() => {
    if (!data) return false;
    for (const g of data.groups) {
      for (const r of g.rows) {
        const key = `${g.merchantKey}:${r.skuId}`;
        const d = drafts[key];
        if (!d) continue;
        const o = draftOf(r);
        if (
          d.sellPrice !== o.sellPrice ||
          d.upSellPrice !== o.upSellPrice ||
          d.isFreeGift !== o.isFreeGift ||
          d.crossSellMode !== o.crossSellMode
        )
          return true;
      }
    }
    return false;
  }, [data, drafts]);

  const set = (key: string, patch: Partial<Draft>): void =>
    setDrafts((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));

  async function onSave(): Promise<void> {
    if (!data || productId == null) return;
    setBusy(true);
    try {
      // ONLY CHANGED ROWS GO UP. Sending the whole grid would work, but it
      // would also rewrite — and re-timestamp — every row a merchant priced
      // months ago because somebody opened the dialog and pressed Save.
      const rows = data.groups.flatMap((g) =>
        g.rows
          .filter((r) => {
            const d = drafts[`${g.merchantKey}:${r.skuId}`];
            const o = draftOf(r);
            return (
              d &&
              (d.sellPrice !== o.sellPrice ||
                d.upSellPrice !== o.upSellPrice ||
                d.isFreeGift !== o.isFreeGift ||
                d.crossSellMode !== o.crossSellMode)
            );
          })
          .map((r) => {
            const d = drafts[`${g.merchantKey}:${r.skuId}`];
            return {
              skuId: r.skuId,
              merchantKey: g.merchantKey,
              // Empty string is sent deliberately — it is how the server is
              // told to CLEAR a price, which is a real and different act from
              // leaving it alone.
              // 043: platform now stores a primary selling price too.
              sellPrice: d.sellPrice.trim(),
              upSellPrice: d.upSellPrice.trim(),
              // 044: giveaway flag, always sent for a submitted row.
              isFreeGift: d.isFreeGift,
              // 116: per-SKU cross-sell mode, always sent for a submitted row.
              crossSellMode: d.crossSellMode,
            };
          }),
      );
      const n = await saveProductPricing(productId, rows);
      notify.success(`Pricing saved (${n} variant${n === 1 ? "" : "s"}).`);
      load();
    } catch (e) {
      const { message, reference } = friendlyMessage(e);
      notify.error(message, { reference: reference ?? undefined });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        busy={busy}
        loading={loading}
        size="xl"
        title="Pricing"
        description={data?.title ?? productTitle ?? undefined}
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" onClick={onClose} disabled={busy}>
              Close
            </Button>
            {canEdit ? (
              <Button onClick={onSave} loading={busy} disabled={!dirty || hasError}>
                Save
              </Button>
            ) : null}
          </div>
        }
      >
        {loadError ? (
          <p className="text-sm text-danger">{loadError}</p>
        ) : !data ? null : (
          <div className="space-y-6">
            {data.groups.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)]">
                This product has no variants yet, so there is nothing to price.
              </p>
            ) : null}

            {data.groups.map((g) => {
              const platform = g.merchantKey === "0";
              return (
                <section key={g.merchantKey} className="space-y-2">
                  <h3 className="text-sm font-semibold">
                    {platform ? "Drop-shipping" : `Services — ${g.merchantLabel}`}
                  </h3>

                  <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
                    <table
                      className={cn(
                        "w-full text-sm",
                        platform ? "min-w-[60rem]" : "min-w-[50rem]",
                      )}
                    >
                      <thead className="bg-[var(--surface-muted)] text-start">
                        <tr>
                          <th className="p-2 text-start font-medium">SKU</th>
                          <th className="p-2 text-start font-medium">
                            {platform ? "Cost" : "Price"}
                            <PriceHint platform={platform} />
                          </th>
                          {/* 043: the configured PRIMARY selling price, drop-shipping only. */}
                          {platform ? (
                            <th className="p-2 text-start font-medium">Selling price</th>
                          ) : null}
                          <th className="p-2 text-start font-medium">Up-sell</th>
                          {/* 116 — Opened / Selective, per SKU. */}
                          <th className="p-2 text-start font-medium">Cross-sell</th>
                          <th className="p-2 text-start font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.rows.map((r) => {
                          const key = `${g.merchantKey}:${r.skuId}`;
                          const d = drafts[key] ?? {
                            sellPrice: "",
                            upSellPrice: "",
                            isFreeGift: false,
                            crossSellMode: "selective" as const,
                          };
                          const upErr = errors[`${key}:up`];
                          const sellErr = errors[`${key}:sell`];
                          return (
                            <tr key={key} className="border-t border-[var(--border)]">
                              <td className="p-2 align-top">
                                <div className="flex items-center gap-1.5 whitespace-nowrap font-medium">
                                  {flags[r.countryId] ? (
                                    // eslint-disable-next-line @next/next/no-img-element -- 16px flag; next/image buys nothing.
                                    <img
                                      src={flags[r.countryId]!}
                                      alt={r.countryCode}
                                      width={16}
                                      height={12}
                                      className="shrink-0 rounded-[2px]"
                                    />
                                  ) : null}
                                  <span>{r.code}</span>
                                </div>
                                {r.variety ? (
                                  <div className="text-xs text-[var(--text-muted)]">
                                    {r.variety}
                                  </div>
                                ) : null}
                              </td>
                              <td className="p-2 align-top">
                                {platform ? (
                                  // OUR COST. Read-only here on purpose: it is
                                  // set on the product's Markets & SKUs page,
                                  // behind its own grant, and a second editor
                                  // for it would be a second place to change
                                  // what every margin on the order is measured
                                  // against.
                                  <span className="tabular-nums">
                                    {r.traderPrice
                                      ? `${symbolLabel(r.currencySymbol)} ${r.traderPrice}`
                                      : "—"}
                                  </span>
                                ) : (
                                  <MoneyInput
                                    value={d.sellPrice}
                                    onChange={(v) => set(key, { sellPrice: v })}
                                    error={sellErr}
                                    disabled={!canEdit}
                                    placeholder="Optional"
                                    symbol={symbolLabel(r.currencySymbol)}
                                  />
                                )}
                              </td>
                              {/* 043: configured PRIMARY selling price. Empty →
                                  `Auto · N` (cost + operation ± the country's
                                  primary margin); typed → floored at
                                  primaryMinPrice, enforced again on the server. */}
                              {platform ? (
                                <td className="p-2 align-top">
                                  <MoneyInput
                                    value={d.sellPrice}
                                    onChange={(v) => set(key, { sellPrice: v })}
                                    error={sellErr}
                                    disabled={!canEdit}
                                    placeholder={
                                      r.primaryAutoPrice
                                        ? `Auto · ${r.primaryAutoPrice}`
                                        : "Enter price"
                                    }
                                    symbol={symbolLabel(r.currencySymbol)}
                                  />
                                </td>
                              ) : null}
                              <td className="p-2 align-top">
                                <MoneyInput
                                  value={d.upSellPrice}
                                  onChange={(v) => set(key, { upSellPrice: v })}
                                  error={upErr}
                                  disabled={!canEdit}
                                  // `Auto · 63.00` when a fallback exists (drop-shipping,
                                  // country configured), plain "Enter price" otherwise —
                                  // Services never auto-fills, and neither does a country
                                  // with no amounts set. The floor is still enforced on
                                  // save; it just isn't shouted under the field.
                                  placeholder={
                                    r.autoPrice ? `Auto · ${r.autoPrice}` : "Enter price"
                                  }
                                  symbol={symbolLabel(r.currencySymbol)}
                                />
                              </td>
                              {/* 116 — Cross-sell MODE.
                                  Selective (default): a hand-picked list, price
                                  per link (View / Add in Actions).
                                  Opened: every same-country SKU of this pool that
                                  can be priced is offered, at its up-sell number —
                                  one that cannot be priced is simply not shown. */}
                              <td className="p-2 align-top">
                                <button
                                  type="button"
                                  disabled={!canEdit}
                                  aria-label={`Cross-sell mode for ${r.code}`}
                                  title={
                                    d.crossSellMode === "opened"
                                      ? "Opened: all priced products, at the up-sell price. Click for Selective."
                                      : "Selective: hand-picked list. Click for Opened."
                                  }
                                  onClick={() =>
                                    set(key, {
                                      crossSellMode:
                                        d.crossSellMode === "opened" ? "selective" : "opened",
                                    })
                                  }
                                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface)] px-2 text-xs font-medium transition-colors hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                  <span
                                    className={cn(
                                      "relative inline-block h-4 w-7 rounded-full transition-colors",
                                      d.crossSellMode === "opened"
                                        ? "bg-primary-600"
                                        : "bg-[var(--border)]",
                                    )}
                                  >
                                    <span
                                      className={cn(
                                        "absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all",
                                        d.crossSellMode === "opened" ? "start-3.5" : "start-0.5",
                                      )}
                                    />
                                  </span>
                                  {d.crossSellMode === "opened" ? "Opened" : "Selective"}
                                </button>
                              </td>
                              {/* Small action buttons. Free = giveaway flag (044),
                                  off by default. View / Add exist ONLY in Selective
                                  mode — in Opened there is no list to manage. */}
                              <td className="p-2 align-top">
                                <span className="inline-flex flex-nowrap items-center gap-1 whitespace-nowrap text-xs font-medium">
                                  <button
                                    type="button"
                                    disabled={!canEdit}
                                    aria-pressed={d.isFreeGift}
                                    aria-label={`Mark ${r.code} as a free gift`}
                                    onClick={() => set(key, { isFreeGift: !d.isFreeGift })}
                                    className={cn(
                                      "flex h-7 items-center gap-1 rounded-[var(--radius-sm)] border px-2 transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                                      d.isFreeGift
                                        ? "border-amber-500 bg-amber-500 text-white"
                                        : "border-[var(--border)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)]",
                                    )}
                                  >
                                    Free {d.isFreeGift ? "ON" : "OFF"}
                                  </button>
                                  {d.crossSellMode === "selective" ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setCrossSell({ row: r, group: g, mode: "view" })
                                        }
                                        className="flex h-7 items-center gap-1 rounded-[var(--radius-sm)] bg-primary-600 px-2 text-white transition-colors hover:bg-primary-700"
                                      >
                                        <EyeIcon />
                                        View
                                        <span className="rounded-full bg-white/25 px-1.5 text-[10px] leading-4">
                                          {r.crossSellCount ?? 0}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={!canEdit}
                                        onClick={() =>
                                          setCrossSell({ row: r, group: g, mode: "add" })
                                        }
                                        className="flex h-7 items-center gap-1 rounded-[var(--radius-sm)] bg-emerald-600 px-2 text-white transition-colors hover:bg-emerald-700 disabled:opacity-50"
                                      >
                                        <PlusIcon />
                                        Add
                                      </button>
                                    </>
                                  ) : null}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </Modal>

      <CrossSellDialog
        open={crossSell !== null}
        mode={crossSell?.mode ?? "view"}
        onClose={() => setCrossSell(null)}
        sourceSkuId={crossSell?.row.skuId ?? null}
        sourceCode={crossSell?.row.code}
        merchantKey={crossSell?.group.merchantKey ?? "0"}
        merchantLabel={crossSell?.group.merchantLabel}
        onSaved={load}
      />
    </>
  );
}

function EyeIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function PlusIcon(): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/** The "?" that explains what the Price column actually holds in this group. */
function PriceHint({ platform }: { platform: boolean }): React.ReactElement {
  return (
    <span
      className="ms-1 inline-flex h-4 w-4 cursor-help items-center justify-center rounded-full border border-[var(--border)] text-[10px] leading-none text-[var(--text-muted)]"
      title={
        platform
          ? "Product cost — what this variant costs us, our percentage already included. Set on the product's Markets & SKUs page."
          : "The merchant's own selling price for this variant. Optional, and used only so the call centre quotes his number."
      }
      aria-label="What this column means"
    >
      ?
    </span>
  );
}

function MoneyInput({
  value,
  onChange,
  error,
  hint,
  disabled,
  placeholder,
  symbol,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string | null;
  hint?: string;
  disabled?: boolean;
  placeholder?: string;
  symbol: string;
}): React.ReactElement {
  return (
    <div className="min-w-[9rem]">
      {/* Input GROUP: the currency is a leading addon inside the same bordered
          box as the field, not loose text floating beside it. */}
      <div
        className={cn(
          "flex h-9 items-stretch overflow-hidden rounded-[var(--radius-md)] border bg-[var(--surface)] transition-colors focus-within:ring-2 focus-within:ring-[var(--ring)]/30",
          error
            ? "border-danger focus-within:border-danger focus-within:ring-danger/30"
            : "border-[var(--border)] focus-within:border-primary-500",
          disabled && "opacity-60",
        )}
      >
        <span className="flex select-none items-center border-e border-[var(--border)] bg-[var(--surface-muted)] px-2 text-xs text-[var(--text-muted)]">
          {symbol}
        </span>
        <input
          // `inputMode` and not `type="number"`: a number input hands back a
          // double, and a double written into DECIMAL(12,2) is how 12.10
          // becomes 12.099999999. The string never gets parsed.
          inputMode="decimal"
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="h-full w-full border-0 bg-transparent px-2 text-sm tabular-nums outline-none disabled:cursor-not-allowed"
        />
      </div>
      {error ? (
        <p className="mt-0.5 text-xs text-danger">{error}</p>
      ) : hint ? (
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}
