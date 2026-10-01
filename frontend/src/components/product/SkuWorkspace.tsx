"use client";

import * as React from "react";
import Link from "next/link";
import { fieldClass } from "@/components/form/Field";
import { combinations, describeKey, type VarietyGroupDraft } from "@/lib/product-varieties";
import type { ProductFormData, ProductOfferForm, ProductSkuForm } from "@/lib/api/products";
import { PLATFORM_OWNER, SkuGroupCard } from "./SaleTypeSections";

/**
 * The MATRIX half of the two permanent sale-type cards — one scenario row per
 * market × combination (and, for wholesale, × merchant), stacked vertically
 * instead of a wide table. `OfferEditor` owns the FLAT half (one row per
 * market/merchant when there are no variant groups); this only renders once
 * `groups` is non-empty, since with no combinations there is nothing here
 * that isn't already on the flat row.
 *
 * Combination code and stock are the only things edited per scenario — price
 * stays a market-level decision, set once in `OfferEditor`, never re-asked
 * per combination.
 *
 * THE "CONFIRMED" MARK IS LOCAL-ONLY. It is not sent anywhere and there is no
 * database column behind it — it exists purely so working through a large
 * matrix by hand has a way to mark "I've looked at this one", and resets on
 * reload. Persisting review state was not asked for and would need a schema
 * change; this gets the ergonomic win without inventing one.
 */
export function SkuWorkspace({
  offers,
  groups,
  lookups,
  productId,
  disabled,
  isDropshipping,
  isWholesale,
  onCodeChange,
  onPatchSku,
  onWholesaleStockChange,
}: {
  offers: ProductOfferForm[];
  groups: VarietyGroupDraft[];
  lookups: ProductFormData;
  productId?: number;
  disabled?: boolean;
  isDropshipping: boolean;
  isWholesale: boolean;
  /** (countryId, varietyKey, merchantId|undefined, code) — wholesale rows. */
  onCodeChange: (
    countryId: number,
    varietyKey: string,
    merchantId: string | undefined,
    code: string,
  ) => void;
  /**
   * Dropshipping rows. Takes stock too — present only in the create wizard,
   * which owns starting stock; the edit page has no such prop and dropshipping
   * stock there stays a read-only link to the stock page (its own screen, its
   * own permission).
   */
  onPatchSku?: (
    countryId: number,
    varietyKey: string,
    next: { code?: string; stock?: number },
  ) => void;
  /** Services rows' starting stock — create wizard only, same rule as `onPatchSku`. */
  onWholesaleStockChange?: (
    countryId: number,
    varietyKey: string,
    merchantId: string | undefined,
    stock: number,
  ) => void;
}) {
  const keys = combinations(groups);
  const [confirmed, setConfirmed] = React.useState<Set<string>>(new Set());

  const toggleConfirmed = (key: string): void =>
    setConfirmed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Zero option groups means ONE combination ("" — "Standard"), which is
  // already the flat row's own SKU field in `OfferEditor`; showing it again
  // here would be the same code editable from two places at once.
  if (groups.length === 0) return null;

  const platformSkuTotal = offers.reduce(
    (n, o) => n + o.skus.filter((s) => !s.ownerSellerId && s.saleType !== "wholesale").length,
    0,
  );
  const wholesaleSkuTotal = offers.reduce(
    (n, o) => n + o.skus.filter((s) => !s.ownerSellerId && s.saleType === "wholesale").length,
    0,
  );

  return (
    <div className="flex flex-col gap-3">
      <SkuGroupCard
        saleType="dropshipping"
        owner={PLATFORM_OWNER}
        skuCount={platformSkuTotal}
        split
        disabled={!isDropshipping}
      >
        {offers.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-[var(--text-body)]">
            No markets yet — add one in Markets first.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {offers.map((offer) => {
              const country = lookups.countries.find((c) => c.id === offer.countryId);
              return (
                <div key={offer.countryId} className="p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                    {country?.name ?? `Country #${offer.countryId}`}
                  </p>
                  <ul className="flex flex-col gap-1.5">
                    {keys.map((key) => {
                      const sku = offer.skus.find(
                        (s) => s.varietyKey === key && !s.ownerSellerId && s.saleType !== "wholesale",
                      );
                      const rowKey = `${offer.countryId}::${key}`;
                      return (
                        <ScenarioRow
                          key={rowKey}
                          label={describeKey(key, groups)}
                          sku={sku}
                          disabled={disabled}
                          confirmed={confirmed.has(rowKey)}
                          onToggleConfirmed={() => toggleConfirmed(rowKey)}
                          productId={productId}
                          editableStock={Boolean(onPatchSku)}
                          onCodeChange={(code) =>
                            onPatchSku
                              ? onPatchSku(offer.countryId, key, { code })
                              : onCodeChange(offer.countryId, key, undefined, code)
                          }
                          onStockChange={
                            onPatchSku
                              ? (stock) => onPatchSku(offer.countryId, key, { stock })
                              : undefined
                          }
                        />
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </SkuGroupCard>

      <SkuGroupCard
        saleType="wholesale"
        owner="Merchants"
        skuCount={wholesaleSkuTotal}
        split
        disabled={!isWholesale}
      >
        {wholesaleSkuTotal === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-[var(--text-body)]">
            No Services merchants yet — attach one in Markets first.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {offers.flatMap((offer) => {
              const country = lookups.countries.find((c) => c.id === offer.countryId);
              const byMerchant = new Map<string, ProductSkuForm[]>();
              for (const s of offer.skus) {
                if (s.ownerSellerId || s.saleType !== "wholesale") continue;
                const k = s.merchantId ?? "";
                byMerchant.set(k, [...(byMerchant.get(k) ?? []), s]);
              }
              return [...byMerchant.entries()].map(([merchantId, rows]) => {
                const merchant =
                  rows[0]?.merchantName ??
                  lookups.merchants.find((m) => m.id === merchantId)?.label ??
                  "Merchant missing";
                return (
                  <div key={`${offer.countryId}-${merchantId}`} className="p-3">
                    <p className="mb-2 flex items-baseline gap-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
                      <span>{country?.name ?? offer.countryId}</span>
                      <span className="text-[var(--text-muted)]">·</span>
                      <span>{merchant}</span>
                    </p>
                    <ul className="flex flex-col gap-1.5">
                      {keys.map((key) => {
                        const sku = rows.find((s) => s.varietyKey === key);
                        const rowKey = `${offer.countryId}::${merchantId}::${key}`;
                        return (
                          <ScenarioRow
                            key={rowKey}
                            label={describeKey(key, groups)}
                            sku={sku}
                            disabled={disabled}
                            confirmed={confirmed.has(rowKey)}
                            onToggleConfirmed={() => toggleConfirmed(rowKey)}
                            productId={productId}
                            editableStock={Boolean(onWholesaleStockChange)}
                            onCodeChange={(code) =>
                              onCodeChange(offer.countryId, key, merchantId, code)
                            }
                            onStockChange={
                              onWholesaleStockChange
                                ? (stock) =>
                                    onWholesaleStockChange(offer.countryId, key, merchantId, stock)
                                : undefined
                            }
                          />
                        );
                      })}
                    </ul>
                  </div>
                );
              });
            })}
          </div>
        )}
      </SkuGroupCard>
    </div>
  );
}

/** One combination, in the queue: label, code, stock, trader, confirm. */
function ScenarioRow({
  label,
  sku,
  disabled,
  confirmed,
  onToggleConfirmed,
  productId,
  editableStock,
  onCodeChange,
  onStockChange,
}: {
  label: string;
  sku: ProductSkuForm | undefined;
  disabled?: boolean;
  confirmed: boolean;
  onToggleConfirmed: () => void;
  productId?: number;
  editableStock: boolean;
  onCodeChange: (code: string) => void;
  onStockChange?: (stock: number) => void;
}) {
  return (
    <li
      className={`flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border px-2.5 py-2 transition-colors ${
        confirmed
          ? "border-success/40 bg-success/[0.04]"
          : "border-[var(--border)] bg-[var(--surface)]"
      }`}
    >
      <span className="w-32 shrink-0 text-sm font-medium">{label}</span>

      <input
        aria-label={`SKU code for ${label}`}
        className={`${fieldClass} h-8 min-w-[8rem] flex-1 font-mono text-xs`}
        value={sku?.code ?? ""}
        disabled={disabled}
        onChange={(e) => onCodeChange(e.target.value)}
      />

      <span className="w-20 shrink-0 text-end text-sm">
        {editableStock ? (
          <input
            aria-label={`Stock for ${label}`}
            type="number"
            min={0}
            className={`${fieldClass} h-8 w-20 text-end`}
            value={sku?.stock ?? 0}
            disabled={disabled}
            onChange={(e) => onStockChange?.(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
          />
        ) : sku?.id && productId ? (
          <Link
            href={`/products/${productId}/stock/${sku.id}`}
            className="font-medium text-[var(--color-primary)] hover:underline"
            title="Open this SKU's stock page"
          >
            {sku.stock}
          </Link>
        ) : (
          <span className="text-[var(--text-muted)]">{sku?.stock ?? 0}</span>
        )}
      </span>

      <button
        type="button"
        disabled={disabled}
        onClick={onToggleConfirmed}
        aria-pressed={confirmed}
        title={confirmed ? "Marked reviewed" : "Mark reviewed"}
        className={`ms-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition disabled:cursor-not-allowed disabled:opacity-40 ${
          confirmed
            ? "border-success bg-success text-white"
            : "border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:border-success"
        }`}
      >
        <svg viewBox="0 0 16 16" width="12" height="12" fill="none" aria-hidden="true">
          <path
            d="M3.5 8.5l3 3 6-6.5"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </li>
  );
}
