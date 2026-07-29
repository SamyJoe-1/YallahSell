"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { fieldClass } from "@/components/form/Field";
import { cn } from "@/lib/cn";
import {
  combinations,
  describeKey,
  MAX_COMBINATIONS,
  type VarietyGroupDraft,
} from "@/lib/product-varieties";
import type { ProductFormData, ProductOfferForm, ProductSkuForm } from "@/lib/api/products";

/**
 * Markets, and the buyable units inside each one.
 *
 * A market is (destination × origin). Destination drives currency and every
 * fee; origin only selects a lane for the "ships from / arrives in" labels and
 * has no effect whatsoever on price — the two are separate fields because
 * treating them as one is how a delivery fee ends up charged for the wrong
 * country.
 *
 * Two rules this editor enforces on screen rather than discovering at save:
 *
 *  • A SELLER'S SKU is read-only. Non-null `ownerSellerId` means those units
 *    are his physical goods; an admin editing this product must not be able to
 *    reprice or zero them, so they render locked with their owner shown.
 *
 *  • DISPLAYED STOCK ≤ REAL STOCK. The virtual number exists to show fewer
 *    units than we hold, never more — more is a storefront promising inventory
 *    that does not exist.
 */
export function OfferEditor({
  offers,
  onChange,
  lookups,
  groups,
  disabled,
}: {
  offers: ProductOfferForm[];
  onChange: (o: ProductOfferForm[]) => void;
  lookups: ProductFormData;
  groups: VarietyGroupDraft[];
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState<number | null>(0);
  const keys = React.useMemo(() => combinations(groups), [groups]);
  const used = new Set(offers.map((o) => o.countryId));
  const available = lookups.countries.filter((c) => !used.has(c.id));

  const patch = (i: number, next: Partial<ProductOfferForm>): void =>
    onChange(offers.map((o, j) => (j === i ? { ...o, ...next } : o)));

  const addMarket = (countryId: number): void => {
    if (!countryId) return;
    onChange([
      ...offers,
      {
        countryId,
        // Domestic by default: the common case is goods already inside the
        // destination, and a wrong origin is invisible in the UI while quietly
        // changing which lane's transit times get printed.
        shipsFromCountryId: countryId,
        active: true,
        sortOrder: offers.length,
        skus: keys.map((k) => blankSku(k)),
      },
    ]);
    setOpen(offers.length);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--text-body)]">
          {offers.length === 0
            ? "No markets yet — a product with no market cannot be sold anywhere."
            : `${offers.length} market${offers.length === 1 ? "" : "s"}`}
        </p>
        <select
          className={`${fieldClass} w-56`}
          value=""
          disabled={disabled || available.length === 0}
          onChange={(e) => addMarket(Number(e.target.value))}
        >
          <option value="">
            {available.length === 0 ? "Every country added" : "+ Add market…"}
          </option>
          {available.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({c.code})
            </option>
          ))}
        </select>
      </div>

      {offers.map((offer, i) => {
        const country = lookups.countries.find((c) => c.id === offer.countryId);
        const missing = keys.filter(
          (k) => !offer.skus.some((s) => s.varietyKey === k && !s.ownerSellerId),
        );
        const isOpen = open === i;

        return (
          <div
            key={offer.countryId}
            className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]"
          >
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-muted)]/50 px-3 py-2">
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : i)}
                className="flex items-center gap-2 text-sm font-semibold"
                aria-expanded={isOpen}
              >
                <span aria-hidden="true">{isOpen ? "▾" : "▸"}</span>
                {country?.name ?? `Country #${offer.countryId}`}
                <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-body)]">
                  {country?.currencyCode}
                </span>
              </button>
              <span className="text-xs text-[var(--text-body)]">
                {offer.skus.filter((s) => !s.ownerSellerId).length} SKU
                {offer.skus.filter((s) => !s.ownerSellerId).length === 1 ? "" : "s"}
              </span>
              <div className="ms-auto flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={offer.active}
                    disabled={disabled}
                    onChange={(e) => patch(i, { active: e.target.checked })}
                    className="h-4 w-4 accent-[var(--color-primary)]"
                  />
                  Active
                </label>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(offers.filter((_, j) => j !== i))}
                  className="h-8 rounded-[var(--radius-md)] bg-danger px-2.5 text-xs font-semibold text-white disabled:opacity-40"
                >
                  Remove market
                </button>
              </div>
            </div>

            {isOpen && (
              <div className="flex flex-col gap-4 p-3">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Field label="Ships from">
                    <select
                      className={fieldClass}
                      value={offer.shipsFromCountryId}
                      disabled={disabled}
                      onChange={(e) =>
                        patch(i, { shipsFromCountryId: Number(e.target.value) })
                      }
                    >
                      {lookups.countries.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Money
                    label={`Template price (${country?.currencyCode ?? ""})`}
                    hint="Pre-fills each new SKU"
                    value={offer.defaultTraderPrice ?? ""}
                    disabled={disabled}
                    onChange={(v) => patch(i, { defaultTraderPrice: v || undefined })}
                  />
                  <Money
                    label="Compare-at price"
                    value={offer.compareAtPrice ?? ""}
                    disabled={disabled}
                    onChange={(v) => patch(i, { compareAtPrice: v || undefined })}
                  />
                  <Field label="Markup band (%)" hint="Blank inherits the country's">
                    <div className="flex items-center gap-1">
                      <input
                        className={fieldClass}
                        inputMode="numeric"
                        placeholder="min"
                        value={bpToPct(offer.markupMinBp)}
                        disabled={disabled}
                        onChange={(e) =>
                          patch(i, { markupMinBp: pctToBp(e.target.value) })
                        }
                      />
                      <span aria-hidden="true">–</span>
                      <input
                        className={fieldClass}
                        inputMode="numeric"
                        placeholder="max"
                        value={bpToPct(offer.markupMaxBp)}
                        disabled={disabled}
                        onChange={(e) =>
                          patch(i, { markupMaxBp: pctToBp(e.target.value) })
                        }
                      />
                    </div>
                  </Field>
                  <Money
                    label="Delivery fee override"
                    hint="Blank inherits the country fee"
                    value={offer.deliveryFeeOverride ?? ""}
                    disabled={disabled}
                    onChange={(v) => patch(i, { deliveryFeeOverride: v || undefined })}
                  />
                  <Money
                    label="Call-centre fee override"
                    hint="Blank inherits the country fee"
                    value={offer.callcenterFeeOverride ?? ""}
                    disabled={disabled}
                    onChange={(v) =>
                      patch(i, { callcenterFeeOverride: v || undefined })
                    }
                  />
                </div>

                {missing.length > 0 && keys.length <= MAX_COMBINATIONS && (
                  <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] bg-warning/10 px-3 py-2 text-xs text-[var(--text)]">
                    <span>
                      {missing.length} declared combination
                      {missing.length === 1 ? "" : "s"} not stocked in this market.
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={disabled}
                      onClick={() =>
                        patch(i, {
                          skus: [
                            ...offer.skus,
                            ...missing.map((k) =>
                              blankSku(k, offer.defaultTraderPrice),
                            ),
                          ],
                        })
                      }
                    >
                      Generate rows
                    </Button>
                  </div>
                )}

                <SkuGrid
                  offer={offer}
                  groups={groups}
                  lanes={lookups.lanes.filter((l) => l.toCountryId === offer.countryId)}
                  currency={country?.currencyCode ?? ""}
                  disabled={disabled}
                  onChange={(skus) => patch(i, { skus })}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function SkuGrid({
  offer,
  groups,
  lanes,
  currency,
  disabled,
  onChange,
}: {
  offer: ProductOfferForm;
  groups: VarietyGroupDraft[];
  lanes: ProductFormData["lanes"];
  currency: string;
  disabled?: boolean;
  onChange: (s: ProductSkuForm[]) => void;
}) {
  if (offer.skus.length === 0) {
    return (
      <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-3 py-6 text-center text-xs text-[var(--text-body)]">
        No SKUs in this market yet.
      </p>
    );
  }

  const patch = (i: number, next: Partial<ProductSkuForm>): void =>
    onChange(offer.skus.map((s, j) => (j === i ? { ...s, ...next } : s)));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[46rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-[var(--border)] text-[11px] uppercase tracking-wide text-[var(--text-body)]">
            <th className="px-2 py-2 text-start">Combination</th>
            <th className="px-2 py-2 text-end">Price ({currency})</th>
            <th className="px-2 py-2 text-end">Stock</th>
            <th className="px-2 py-2 text-end">Shown</th>
            <th className="px-2 py-2 text-start">Lane</th>
            <th className="px-2 py-2 text-center">Active</th>
            <th className="w-px px-2 py-2" />
          </tr>
        </thead>
        <tbody>
          {offer.skus.map((sku, i) => {
            const locked = Boolean(sku.ownerSellerId) || disabled;
            const overshown = sku.virtualStock > sku.stock;
            return (
              <tr key={sku.id ?? sku.varietyKey} className="border-b border-[var(--border)] last:border-0">
                <td className="px-2 py-1.5">
                  <span className="font-medium">{describeKey(sku.varietyKey, groups)}</span>
                  {sku.ownerSellerId && (
                    <span className="ms-2 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold">
                      seller #{sku.ownerSellerId}
                    </span>
                  )}
                  {sku.code && (
                    <span className="block font-mono text-[10px] text-[var(--text-muted)]">
                      {sku.code}
                    </span>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  <input
                    className={`${fieldClass} h-9 w-28 text-end`}
                    inputMode="decimal"
                    value={sku.traderPrice ?? ""}
                    disabled={locked}
                    onChange={(e) => patch(i, { traderPrice: e.target.value })}
                  />
                </td>
                <td className="px-2 py-1.5">
                  <input
                    type="number"
                    min={0}
                    className={`${fieldClass} h-9 w-24 text-end`}
                    value={sku.stock}
                    disabled={locked}
                    onChange={(e) => patch(i, { stock: Number(e.target.value) || 0 })}
                  />
                </td>
                <td className="px-2 py-1.5">
                  <input
                    type="number"
                    min={0}
                    className={cn(
                      `${fieldClass} h-9 w-24 text-end`,
                      overshown && "border-danger",
                    )}
                    value={sku.virtualStock}
                    disabled={locked}
                    aria-invalid={overshown || undefined}
                    onChange={(e) =>
                      patch(i, { virtualStock: Number(e.target.value) || 0 })
                    }
                  />
                </td>
                <td className="px-2 py-1.5">
                  <select
                    className={`${fieldClass} h-9 w-40`}
                    value={sku.shippingLaneId ?? ""}
                    disabled={locked}
                    onChange={(e) =>
                      patch(i, {
                        shippingLaneId: e.target.value
                          ? Number(e.target.value)
                          : undefined,
                      })
                    }
                  >
                    <option value="">Inherit market</option>
                    {lanes.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="px-2 py-1.5 text-center">
                  <input
                    type="checkbox"
                    checked={sku.active}
                    disabled={locked}
                    onChange={(e) => patch(i, { active: e.target.checked })}
                    className="h-4 w-4 accent-[var(--color-primary)]"
                  />
                </td>
                <td className="px-2 py-1.5">
                  <button
                    type="button"
                    disabled={locked}
                    title="Remove from the form (the row is deactivated, never deleted)"
                    onClick={() => onChange(offer.skus.filter((_, j) => j !== i))}
                    className="h-8 rounded-[var(--radius-md)] bg-neutral-500 px-2 text-xs font-semibold text-white disabled:opacity-40"
                  >
                    ✕
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Small shared bits ────────────────────────────────────────────────────────

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {label}
      </span>
      {children}
      {hint && <span className="text-[11px] text-[var(--text-muted)]">{hint}</span>}
    </label>
  );
}

function Money({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        className={fieldClass}
        inputMode="decimal"
        value={value}
        disabled={disabled}
        placeholder="0.00"
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function blankSku(varietyKey: string, price?: string): ProductSkuForm {
  return {
    varietyKey,
    traderPrice: price,
    stock: 0,
    virtualStock: 0,
    active: true,
  };
}

/**
 * Basis points of landed cost ⇄ the uplift an admin thinks in.
 *
 * 22000 bp = 220% of landed = "+120%". The column holds the multiplier because
 * a percentage in binary floating point eventually renders "+119.99999%"; the
 * form shows the uplift because that is the number people negotiate in.
 */
function bpToPct(bp?: number): string {
  return bp === undefined ? "" : String(Math.round(bp / 100) - 100);
}

function pctToBp(pct: string): number | undefined {
  if (pct.trim() === "") return undefined;
  const n = Number(pct);
  if (!Number.isFinite(n)) return undefined;
  return Math.max(0, Math.min(65535, Math.round((n + 100) * 100)));
}
