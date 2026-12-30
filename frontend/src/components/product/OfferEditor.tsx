"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import Link from "next/link";
import { Select, type SelectOption } from "@/components/ui/Select";
import { fieldClass } from "@/components/form/Field";
import { SALE_TYPE_CHIPS, saleTypeSelection, ToggleChips } from "@/components/form/ToggleChips";
import { combinations, describeKey, type VarietyGroupDraft } from "@/lib/product-varieties";
import { generateSkuCode, generateVariantSkuCode } from "@/lib/sku-generator";
import {
  searchProductMerchants,
  type ProductFormData,
  type ProductOfferForm,
  type ProductSkuForm,
} from "@/lib/api/products";
import { DeleteRowButton, PLATFORM_OWNER, SkuGroupCard } from "./SaleTypeSections";
import { useSkuDelete } from "./useSkuDelete";
import { ArchiveDialog } from "@/components/form/ArchiveDialog";

/**
 * A market whose last SKU was deleted goes with it. Left behind, it fails
 * validation ("X has no SKU") while the Services card has no row to remove it
 * from. The save unlists any market it is not sent.
 */
export function dropEmptyMarkets(offers: ProductOfferForm[]): ProductOfferForm[] {
  return offers.filter((o) => o.skus.length > 0);
}

/**
 * Markets, and the ONE buyable unit each of them starts with — now laid out
 * as the FLAT half of the two permanent sale-type cards (Drop-shipping,
 * Wholesale). The MATRIX half — per-combination scenario rows once variant
 * groups exist — lives in `SkuWorkspace.tsx`; this file only ever shows one
 * row per market (dropshipping) or per market+merchant (wholesale).
 *
 * A market is a destination country plus the shipping profile (lane) that
 * reaches it. Origin is not asked for: it is read off the chosen lane, because
 * a lane already knows where it starts and a second control for it is a second
 * chance to contradict the first.
 *
 * THE SALE-TYPE TOGGLE LIVES HERE, not on Basic Info — it decides which of the
 * two cards below is live, so it belongs next to the control ("Add market")
 * that populates them, not a step away from what it gates.
 *
 * VIRTUAL STOCK IS NOT A FIELD. It is written equal to `stock` on the way out
 * (see `reconcileSkus`) because the storefront reads it for display and treats
 * 0 as out of stock — a separate input for it only ever produced products that
 * silently showed OUT OF STOCK.
 */

export function OfferEditor({
  offers,
  onChange,
  lookups,
  groups,
  disabled,
  titleEn,
  showStock = true,
  pricesReadOnly = false,
  isDropshipping = true,
  isWholesale = false,
  onSaleTypeChange,
  afterSaleType,
  onPatchSku,
  onRemoveSku,
  onCommitStock,
  newRowsStartAtZero = false,
  productId,
  onAddMerchant,
  onWholesalePatch,
  traderCode,
}: {
  offers: ProductOfferForm[];
  onChange: (o: ProductOfferForm[]) => void;
  lookups: ProductFormData;
  groups: VarietyGroupDraft[];
  disabled?: boolean;
  /** Threaded through for the SKU-code generator. */
  titleEn: string;
  /**
   * FALSE on the Markets & SKUs page, which does not own stock — that is the
   * stock page's job, and its own permission. The create wizard leaves it true
   * because a product being created has to start with some units.
   */
  showStock?: boolean;
  /** TRUE for a user with `products.skus` but not `products.pricing`. */
  pricesReadOnly?: boolean;
  /** Drives whether the Drop-shipping card is live or inert. */
  isDropshipping?: boolean;
  /** Drives whether the Wholesale card is live or inert. */
  isWholesale?: boolean;
  /** Wires the toolbar's sale-type toggle back to the caller's state. */
  onSaleTypeChange?: (next: { isDropshipping: boolean; isWholesale: boolean }) => void;
  /**
   * Rendered right under the Drop-shipping / Services switches. The edit page
   * passes the product's physical SKU table (073); the create wizard nothing.
   */
  afterSaleType?: React.ReactNode;
  /** One DROP-SHIPPING row's code / stock, addressed by (market, combination). */
  onPatchSku?: (
    countryId: number,
    varietyKey: string,
    next: { code?: string; stock?: number; traderPrice?: string },
  ) => void;
  /**
   * Delete ONE SKU row — one variant of one owner. A saved row is archived
   * (with the usual preview + confirm) before this is called; an unsaved one is
   * just removed. Every row has its own trash, so each owner keeps exactly the
   * variants they carry.
   */
  onRemoveSku?: (
    countryId: number,
    saleType: "dropshipping" | "wholesale",
    merchantId: string | undefined,
    varietyKey: string,
  ) => void;
  /**
   * The edit page's direct stock edit of a SAVED row: asks the server, which
   * decides whether it changes the SKU's physical total (and the page asks the
   * person to confirm when it does). Resolves true when the change landed.
   */
  onCommitStock?: (row: ProductSkuForm, stock: number) => Promise<boolean>;
  /**
   * TRUE on the edit page: a SKU created by adding a variant value starts at 0
   * units instead of copying the market's stock (which would invent units).
   */
  newRowsStartAtZero?: boolean;
  /** For linking a saved wholesale SKU to its stock page, edit mode only. */
  productId?: number;
  /**
   * `code`/`traderPrice`/`stock` are only ever sent for a no-variant product
   * — see `AddWholesaleRow`, the one row where all three are typed in the
   * same line as the merchant.
   */
  onAddMerchant?: (
    countryId: number,
    merchantId: string,
    code?: string,
    traderPrice?: string,
    stock?: number,
  ) => void;
  onRemoveMerchant?: (countryId: number, merchantId: string) => void;
  /**
   * The flat wholesale row's own code/price/stock, addressed by (market,
   * combination, merchant) — flat mode only ever sends varietyKey `""`.
   */
  onWholesalePatch?: (
    countryId: number,
    varietyKey: string,
    merchantId: string | undefined,
    next: { code?: string; traderPrice?: string; stock?: number },
  ) => void;
  /**
   * The product's assigned trader's code (1-3 letters, picked once on step 1
   * — Basic Info). Never a per-row choice: every code this editor generates
   * simply carries it as an extra segment. No trader assigned = old format,
   * unchanged.
   */
  traderCode?: string;
}) {
  const keys = React.useMemo(() => combinations(groups), [groups]);
  const hasVariants = groups.length > 0;
  const used = new Set(offers.map((o) => o.countryId));
  const available = lookups.countries.filter((c) => !used.has(c.id));
  const { requestDelete, dialog } = useSkuDelete();

  // A saved Services/wholesale row is a real DB record — deleting it goes
  // through the generic archive system (blast-radius preview + confirm), not
  // a local-state splice. Only ever set when there is exactly ONE saved SKU
  // id to hand the dialog (see the button below); with more than one (a
  // variant matrix already saved for this merchant) the row stays disabled
  // because there is no single id to scope the preview to — those combos are
  // removed individually from the matrix workspace instead.
  const [archiveTarget, setArchiveTarget] = React.useState<{
    id: string;
    countryId: number;
    saleType: "dropshipping" | "wholesale";
    merchantId?: string;
    varietyKey: string;
  } | null>(null);

  /** Delete ONE SKU row: saved → archive dialog first; unsaved → straight away. */
  const removeRow = (
    row: ProductSkuForm,
    countryId: number,
    saleType: "dropshipping" | "wholesale",
    merchantId: string | undefined,
  ): void => {
    if (row.id) {
      setArchiveTarget({ id: row.id, countryId, saleType, merchantId, varietyKey: row.varietyKey });
      return;
    }
    onRemoveSku?.(countryId, saleType, merchantId, row.varietyKey);
  };

  // Only one market's discount popover is ever open. It renders through a
  // PORTAL, not inline: every price cell now lives inside `SkuGroupCard`'s
  // `overflow-hidden` card (needed for the card's own rounded corners), and a
  // popover that opens downward from the last row in a short card has nowhere
  // to go but clipped — see `DiscountPopover`.
  const [discountOpenFor, setDiscountOpenFor] = React.useState<string | null>(null);

  const patch = (i: number, next: Partial<ProductOfferForm>): void =>
    onChange(
      offers.map((o, j) => {
        if (j !== i) return o;
        const merged = { ...o, ...next };
        return { ...merged, skus: reconcileSkus(merged, keys, isDropshipping, groups, titleEn, { startAtZero: newRowsStartAtZero, newKeys: [], resetPrices: "defaultTraderPrice" in next }) };
      }),
    );

  const addMarket = (countryId: number, seed: { laneId?: number } = {}): void => {
    if (!countryId) return;
    const base = makeOfferDraft(countryId, lookups, titleEn, offers.length, traderCode);
    const laneId = seed.laneId ?? base.laneId;
    const withSeed: ProductOfferForm = {
      ...base,
      laneId,
      shipsFromCountryId:
        lookups.lanes.find((l) => l.id === laneId)?.fromCountryId ??
        base.shipsFromCountryId,
    };
    onChange([
      ...offers,
      { ...withSeed, skus: reconcileSkus(withSeed, keys, isDropshipping, groups, titleEn, { startAtZero: newRowsStartAtZero, newKeys: "all" }) },
    ]);
  };

  const changeCountry = (i: number, countryId: number): void => {
    const lane = pickLane(lookups.lanes, countryId);
    const country = lookups.countries.find((c) => c.id === countryId);
    patch(i, {
      countryId,
      laneId: lane?.id,
      shipsFromCountryId: lane?.fromCountryId ?? countryId,
      // The code encodes the country, so a country change that kept the old
      // code would ship a KWT-prefixed SKU to Qatar.
      baseSku: generateSkuCode(country?.code ?? "", titleEn, undefined, traderCode),
    });
  };

  const removeMarket = (i: number): void => {
    const offer = offers[i];
    // This trash sits on the Drop-shipping row, but the market is SHARED with
    // Services. If Services (or a seller's share) holds rows here, deleting the
    // Drop-shipping SKU must not take them with it — drop only our own rows and
    // keep the market.
    const otherLanes = offer.skus.filter((s) => s.ownerSellerId || s.saleType === "wholesale");
    if (otherLanes.length > 0) {
      const ownSaved = offer.skus.filter((s) => s.id && !s.ownerSellerId && s.saleType !== "wholesale");
      requestDelete(ownSaved.length > 0, {
        title: "Delete this Drop-shipping SKU?",
        body: "Only the Drop-shipping SKU is removed. Services SKUs in this market are not touched.",
        onConfirm: () =>
          onChange(
            offers.map((o, j) =>
              j === i ? { ...o, baseStock: 0, skus: otherLanes } : o,
            ),
          ),
      });
      return;
    }
    const savedIds = offer.skus.filter((s) => s.id);
    requestDelete(savedIds.length > 0, {
      title: "Remove this market?",
      body: `This removes every SKU held under ${
        lookups.countries.find((c) => c.id === offer.countryId)?.name ?? "this market"
      } — ${savedIds.length} already saved. Existing orders keep their history, but no new orders can be placed against these codes once this is saved.`,
      onConfirm: () => onChange(offers.filter((_, j) => j !== i)),
    });
  };

  // Wholesale, flat rows only — one per (country, merchant) that already has
  // rows here. Combination-level detail (once variant groups exist) is
  // SkuWorkspace's job; this stays a summary once that's true.
  const wholesaleGroups = offers.flatMap((o) => {
    const byMerchant = new Map<string, ProductSkuForm[]>();
    for (const s of o.skus) {
      if (s.ownerSellerId || s.saleType !== "wholesale") continue;
      const k = s.merchantId ?? "";
      byMerchant.set(k, [...(byMerchant.get(k) ?? []), s]);
    }
    return [...byMerchant.entries()].map(([merchantId, rows]) => ({
      offer: o,
      merchantId,
      rows,
    }));
  });
  const wholesaleSkuTotal = wholesaleGroups.reduce((n, g) => n + g.rows.length, 0);

  // Same rows, regrouped one level up — by MERCHANT rather than by
  // (market, merchant). A merchant selling into 5 countries used to repeat
  // his own name on every row; now his name is the header once and every
  // market he holds sits under it.
  const merchantGroups = React.useMemo(() => {
    const byMerchant = new Map<
      string,
      { merchantId: string; merchantLabel: string; entries: typeof wholesaleGroups }
    >();
    for (const g of wholesaleGroups) {
      const label =
        g.rows[0]?.merchantName ??
        lookups.merchants.find((m) => m.id === g.merchantId)?.label ??
        "Merchant missing";
      const bucket = byMerchant.get(g.merchantId);
      if (bucket) bucket.entries.push(g);
      else byMerchant.set(g.merchantId, { merchantId: g.merchantId, merchantLabel: label, entries: [g] });
    }
    return [...byMerchant.values()];
  }, [wholesaleGroups, lookups.merchants]);

  return (
    <div className="flex flex-col gap-3">
      {dialog}

      <ArchiveDialog
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        entity="sku"
        id={archiveTarget?.id ?? null}
        onDone={() => {
          // The archived SKU is gone server-side — drop it (and any sibling
          // rows for the same merchant+country) from local state the same way
          // an unsaved row is removed, so the row disappears immediately
          // instead of waiting on a full page refetch.
          if (archiveTarget) {
            onRemoveSku?.(
              archiveTarget.countryId,
              archiveTarget.saleType,
              archiveTarget.merchantId,
              archiveTarget.varietyKey,
            );
          }
          setArchiveTarget(null);
        }}
      />

      <div className="flex flex-wrap items-center gap-3">
        <ToggleChips
          ariaLabel="Sale type"
          disabled={disabled}
          options={SALE_TYPE_CHIPS}
          selected={saleTypeSelection(isDropshipping, isWholesale)}
          onChange={(next) =>
            onSaleTypeChange?.({
              isDropshipping: next.includes("dropshipping"),
              isWholesale: next.includes("wholesale"),
            })
          }
        />
      </div>

      {afterSaleType}

      {!isDropshipping && !isWholesale && (
        <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-3 py-4 text-center text-xs text-[var(--text-body)]">
          Turn on Drop-shipping or Services above to set up this product&apos;s SKUs.
        </p>
      )}

      {isDropshipping && (
      <SkuGroupCard
        saleType="dropshipping"
        owner={PLATFORM_OWNER}
        skuCount={offers.reduce((n, o) => n + o.skus.filter((s) => !s.ownerSellerId && s.saleType !== "wholesale").length, 0)}
        split
      >
        {offers.length === 0 && (
          <p className="px-3 py-3 text-center text-xs text-[var(--text-body)]">
            No markets yet — add one below to start selling drop-shipping.
          </p>
        )}
        {offers.length > 0 && (
          <div className="divide-y divide-[var(--border)]">
            {offers.map((offer, i) => {
              const country = lookups.countries.find((c) => c.id === offer.countryId);
              const lanes = lookups.lanes.filter((l) => l.toCountryId === offer.countryId);
              const countryOptions = lookups.countries
                .filter((c) => c.id === offer.countryId || !used.has(c.id))
                .map((c) => ({ value: String(c.id), label: `${c.name} (${c.code})` }));
              // A choice only exists once a country reaches it through more
              // than one lane — with zero or one lane there is nothing to
              // pick, so the column is dropped entirely (not hidden) and the
              // row's other fields reclaim its width. See `ShippingLineCell`.
              const showShippingChoice = lanes.length > 1;
              // ONE FULL ROW PER SKU (every variant), never a "set below"
              // summary. Without variants it is the single market row as before.
              const platformRows = hasVariants
                ? keys
                    .map((k) => offer.skus.find((s) => !s.ownerSellerId && s.saleType !== "wholesale" && s.varietyKey === k))
                    .filter((s): s is ProductSkuForm => Boolean(s))
                : [];
              const dsRows: Array<ProductSkuForm | null> = platformRows.length > 0 ? platformRows : [null];

              return dsRows.map((row, ri) => {
                const first = ri === 0;
                const rowId = `${offer.countryId}-${ri}`;
                const flat = row === null || !hasVariants;
                // A market whose every platform SKU was deleted keeps its
                // country / shipping / price row — no SKU, no stock.
                const bare = hasVariants && row === null;
                // A variant row carries its OWN price; the discount popover
                // (first row only) still sets the market price for all.
                const perVariant = hasVariants && row !== null;
                return (
                  <div
                    key={`${offer.countryId}-${row?.varietyKey ?? "flat"}`}
                    className={`grid gap-3 p-3 sm:grid-cols-2 lg:items-end ${
                      hasVariants
                        ? showShippingChoice
                          ? "lg:grid-cols-[1fr_0.8fr_0.8fr_1.7fr_1fr_0.8fr_auto]"
                          : "lg:grid-cols-[1.1fr_0.8fr_1.7fr_1fr_0.8fr_auto]"
                        : showShippingChoice
                          ? "lg:grid-cols-[1.1fr_0.9fr_1.5fr_1fr_1fr_auto]"
                          : "lg:grid-cols-[1.3fr_1.5fr_1fr_1fr_auto]"
                    } ${first ? "" : "border-t border-dashed border-[var(--border)]"}`}
                  >
                    <Cell label="Country">
                      {first ? (
                        <Select
                          aria-label="Country"
                          isDisabled={disabled}
                          placeholder="Select a country…"
                          options={countryOptions}
                          value={countryOptions.find((o) => o.value === String(offer.countryId)) ?? null}
                          onChange={(opt: SelectOption | null) => {
                            if (opt) changeCountry(i, Number(opt.value));
                          }}
                        />
                      ) : (
                        <p className={`${fieldClass} flex items-center bg-transparent text-sm text-[var(--text-body)]`}>
                          {country?.name ?? offer.countryId}
                        </p>
                      )}
                    </Cell>

                    {showShippingChoice &&
                      (first ? (
                        <ShippingLineCell
                          lanes={lanes}
                          countries={lookups.countries}
                          laneId={offer.laneId}
                          disabled={disabled}
                          onChange={(laneId) => {
                            const lane = lanes.find((l) => l.id === laneId);
                            patch(i, {
                              laneId: lane?.id,
                              shipsFromCountryId: lane?.fromCountryId ?? offer.countryId,
                            });
                          }}
                        />
                      ) : (
                        <div aria-hidden className="hidden lg:block" />
                      ))}

                    {hasVariants && row && (
                      <Cell label="Variant">
                        <p className={`${fieldClass} flex items-center bg-transparent text-sm font-medium`}>
                          {describeKey(row.varietyKey, groups)}
                        </p>
                      </Cell>
                    )}

                    {bare ? (
                      <div aria-hidden className="hidden lg:block" />
                    ) : (
                    <Cell label="SKU">
                      <input
                        className={`${fieldClass} font-mono`}
                        value={flat ? (offer.baseSku ?? "") : (row?.code ?? "")}
                        disabled={disabled}
                        onChange={(e) =>
                          flat
                            ? patch(i, { baseSku: e.target.value })
                            : onPatchSku?.(offer.countryId, row!.varietyKey, { code: e.target.value })
                        }
                      />
                    </Cell>
                    )}

                    <Cell label={`Product Price (${country?.currencySymbol ?? country?.currencyCode ?? ""})`}>
                      <div id={`price-wrap-${rowId}`} className="relative">
                        <input
                          aria-label="Product price before discount"
                          className={`${fieldClass} pe-10`}
                          type="number"
                          min={0}
                          step="0.01"
                          value={perVariant ? (row!.traderPrice ?? "") : (offer.basePrice ?? "")}
                          disabled={disabled || pricesReadOnly}
                          placeholder="0.00"
                          onChange={(e) =>
                            perVariant
                              ? onPatchSku?.(offer.countryId, row!.varietyKey, { traderPrice: e.target.value })
                              : patch(i, repriced(offer, { base: e.target.value }))
                          }
                        />
                        {(!perVariant || first) && (
                          <DiscountButton
                            inInput
                            active={Boolean(offer.discountPct) || discountOpenFor === rowId}
                            disabled={disabled || pricesReadOnly || !offer.basePrice}
                            onClick={() => setDiscountOpenFor(discountOpenFor === rowId ? null : rowId)}
                          />
                        )}
                        {discountOpenFor === rowId && (
                          <DiscountPopover anchorId={`price-wrap-${rowId}`} onClose={() => setDiscountOpenFor(null)}>
                            <Cell label="Discount %">
                              <input
                                autoFocus
                                className={fieldClass}
                                type="number"
                                min={0}
                                max={100}
                                step="0.01"
                                value={offer.discountPct ?? ""}
                                disabled={disabled || pricesReadOnly}
                                placeholder="0"
                                onChange={(e) => patch(i, repriced(offer, { pct: e.target.value }))}
                              />
                            </Cell>
                            <Cell label={`Final price${perVariant ? " — all variants" : ""} (${country?.currencySymbol ?? country?.currencyCode ?? ""})`}>
                              <input
                                className={fieldClass}
                                type="number"
                                min={0}
                                step="0.01"
                                value={offer.defaultTraderPrice ?? ""}
                                disabled={disabled || pricesReadOnly}
                                placeholder="0.00"
                                onChange={(e) => patch(i, repriced(offer, { final: e.target.value }))}
                              />
                              {savedAmount(offer) !== undefined && (
                                <span className="text-[11px] font-medium text-success">
                                  saves {savedAmount(offer)} {country?.currencySymbol ?? country?.currencyCode ?? ""}
                                </span>
                              )}
                            </Cell>
                          </DiscountPopover>
                        )}
                      </div>
                    </Cell>

                    {showStock && bare && <div aria-hidden className="hidden lg:block" />}
                    {showStock && !bare && (
                      <Cell label="Stock">
                        <StockInput
                          value={flat ? (offer.baseStock ?? 0) : (row?.stock ?? 0)}
                          disabled={disabled}
                          saved={flat ? (offer.skus.find((s) => !s.ownerSellerId && s.saleType !== "wholesale")?.id ?? null) : (row?.id ?? null)}
                          onCommit={
                            onCommitStock
                              ? (n) => {
                                  const target = flat
                                    ? offer.skus.find((s) => !s.ownerSellerId && s.saleType !== "wholesale")
                                    : row;
                                  return target ? onCommitStock(target, n) : Promise.resolve(false);
                                }
                              : undefined
                          }
                          onLocal={(n) =>
                            flat
                              ? patch(i, { baseStock: n })
                              : onPatchSku?.(offer.countryId, row!.varietyKey, { stock: n })
                          }
                          onCommitted={(n) => {
                            if (flat) patch(i, { baseStock: n });
                            else onPatchSku?.(offer.countryId, row!.varietyKey, { stock: n });
                          }}
                        />
                      </Cell>
                    )}

                    <div className="flex items-end justify-end gap-1 lg:justify-self-end">
                      {productId && (flat ? offer.skus.find((s) => !s.ownerSellerId && s.saleType !== "wholesale") : row)?.id && (
                        <StockRowButton
                          href={`/products/${productId}/stock/${(flat ? offer.skus.find((s) => !s.ownerSellerId && s.saleType !== "wholesale") : row)!.id}`}
                        />
                      )}
                      {hasVariants && row ? (
                        <DeleteRowButton
                          disabled={disabled}
                          iconOnly
                          title="Delete this SKU"
                          onClick={() => removeRow(row, offer.countryId, "dropshipping", undefined)}
                        />
                      ) : (
                        <DeleteRowButton
                          disabled={disabled}
                          iconOnly
                          title="Remove market"
                          onClick={() => removeMarket(i)}
                        />
                      )}
                    </div>
                  </div>
                );
              });
            })}
          </div>
        )}
        <AddMarketRow
          available={available}
          disabled={disabled}
          onAdd={addMarket}
          lookups={lookups}
        />
      </SkuGroupCard>
      )}

      {isWholesale && (
      <SkuGroupCard
        saleType="wholesale"
        owner="Merchants"
        skuCount={wholesaleSkuTotal}
        split
      >
        <div className="flex flex-col gap-0">
          {merchantGroups.length > 0 &&
            merchantGroups.map((mg) => {
              const skuCount = mg.entries.reduce((n, e) => n + e.rows.length, 0);
              return (
                <div key={mg.merchantId} className="border-t border-[var(--border)] first:border-t-0">
                  {/* The short grouping line the merchant's rows sit under —
                      his name said once, not repeated on every market row. */}
                  <div className="flex items-center gap-2 bg-[var(--surface-muted)]/60 px-3 py-1.5">
                    <span className="text-xs font-semibold text-[var(--text-strong)]">
                      {mg.merchantLabel}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {skuCount} {skuCount === 1 ? "SKU" : "SKUs"}
                    </span>
                  </div>
                  <div className="divide-y divide-[var(--border)]">
                    {mg.entries.flatMap(({ offer, merchantId, rows }) => {
                      const country = lookups.countries.find((c) => c.id === offer.countryId);
                      // One FULL row per SKU of this merchant in this market —
                      // every variant shows its own code, price and stock.
                      const ordered = hasVariants
                        ? keys.map((k) => rows.find((r) => r.varietyKey === k)).filter((r): r is ProductSkuForm => Boolean(r))
                        : rows.slice(0, 1);
                      return ordered.map((row, ri) => {
                        const first = ri === 0;
                        return (
                          <div
                            key={`${offer.countryId}-${merchantId}-${row.varietyKey}`}
                            className={`grid gap-3 p-3 sm:grid-cols-2 lg:items-end ${
                              hasVariants
                                ? "lg:grid-cols-[1fr_0.8fr_1.7fr_1fr_0.8fr_auto]"
                                : "lg:grid-cols-[1fr_1.5fr_1fr_1fr_auto]"
                            } ${first ? "" : "border-t border-dashed border-[var(--border)]"}`}
                          >
                            <Cell label="Country">
                              <p className={`${fieldClass} flex items-center bg-transparent text-sm font-medium`}>
                                {country?.name ?? offer.countryId}
                              </p>
                            </Cell>

                            {hasVariants && (
                              <Cell label="Variant">
                                <p className={`${fieldClass} flex items-center bg-transparent text-sm font-medium`}>
                                  {describeKey(row.varietyKey, groups)}
                                </p>
                              </Cell>
                            )}

                            <Cell label="SKU">
                              <input
                                className={`${fieldClass} font-mono`}
                                value={row.code ?? ""}
                                disabled={disabled}
                                onChange={(e) =>
                                  onWholesalePatch?.(offer.countryId, row.varietyKey, merchantId, {
                                    code: e.target.value,
                                  })
                                }
                              />
                            </Cell>

                            <Cell label={`Product Price (${country?.currencySymbol ?? country?.currencyCode ?? ""})`}>
                              <input
                                aria-label="Services price"
                                className={fieldClass}
                                type="number"
                                min={0}
                                step="0.01"
                                value={row.traderPrice ?? ""}
                                disabled={disabled || pricesReadOnly}
                                placeholder={offer.basePrice || "0.00"}
                                onChange={(e) =>
                                  onWholesalePatch?.(offer.countryId, row.varietyKey, merchantId, {
                                    traderPrice: e.target.value,
                                  })
                                }
                              />
                            </Cell>

                            <Cell label="Stock">
                              {showStock ? (
                                <StockInput
                                  value={row.stock ?? 0}
                                  disabled={disabled}
                                  saved={row.id ?? null}
                                  onCommit={onCommitStock ? (n) => onCommitStock(row, n) : undefined}
                                  onLocal={(n) =>
                                    onWholesalePatch?.(offer.countryId, row.varietyKey, merchantId, { stock: n })
                                  }
                                  onCommitted={(n) =>
                                    onWholesalePatch?.(offer.countryId, row.varietyKey, merchantId, { stock: n })
                                  }
                                />
                              ) : row.id && productId ? (
                                <Link
                                  href={`/products/${productId}/stock/${row.id}`}
                                  className={`${fieldClass} flex items-center bg-transparent font-medium text-[var(--color-primary)] hover:underline`}
                                >
                                  {row.stock}
                                </Link>
                              ) : (
                                <p className={`${fieldClass} flex items-center bg-transparent text-sm text-[var(--text-muted)]`}>
                                  {row.stock}
                                </p>
                              )}
                            </Cell>

                            <div className="flex items-end justify-end gap-1 lg:justify-self-end">
                              {row.id && productId && (
                                <StockRowButton href={`/products/${productId}/stock/${row.id}`} />
                              )}
                              {/*
                                Every SKU row has its own trash — unsaved rows go
                                at once, a saved one through the archive preview
                                and confirm. A merchant keeps exactly the
                                variants he carries.
                              */}
                              <DeleteRowButton
                                disabled={disabled}
                                iconOnly
                                title="Delete this SKU"
                                onClick={() => removeRow(row, offer.countryId, "wholesale", merchantId)}
                              />
                            </div>
                          </div>
                        );
                      });
                    })}
                  </div>
                </div>
              );
            })}

          {onAddMerchant && (
            <AddWholesaleRow
              lookups={lookups}
              disabled={disabled}
              wholesaleGroups={wholesaleGroups}
              onAdd={onAddMerchant}
            />
          )}
        </div>
      </SkuGroupCard>
      )}
    </div>
  );
}

/**
 * A stock box. For a SAVED SKU on a page that supplies `onCommit` (the edit
 * page) typing is a draft: Enter / leaving the box sends it, and the server
 * decides whether it touches the SKU's physical total — asking the person to
 * confirm when it does. A refused or cancelled change snaps back. Everywhere
 * else (new rows, the create wizard) it is plain form state, saved with the form.
 */
function StockInput({
  value,
  disabled,
  saved,
  onCommit,
  onLocal,
  onCommitted,
}: {
  value: number;
  disabled?: boolean;
  /** The row's id when it exists on the server. */
  saved: string | null;
  onCommit?: (n: number) => Promise<boolean>;
  onLocal: (n: number) => void;
  onCommitted: (n: number) => void;
}) {
  const commits = Boolean(onCommit && saved);
  const [draft, setDraft] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const clean = (v: string): number => Math.max(0, Math.floor(Number(v) || 0));

  const send = async (): Promise<void> => {
    if (draft === null || !onCommit) return;
    const n = clean(draft);
    if (n === value) {
      setDraft(null);
      return;
    }
    setBusy(true);
    try {
      if (await onCommit(n)) onCommitted(n);
    } finally {
      setDraft(null);
      setBusy(false);
    }
  };

  return (
    <input
      className={fieldClass}
      type="number"
      min={0}
      step={1}
      value={commits ? (draft ?? String(value)) : value}
      disabled={disabled || busy}
      onChange={(e) => (commits ? setDraft(e.target.value) : onLocal(clean(e.target.value)))}
      onBlur={() => void send()}
      // Enter commits on RELEASE: the confirmation pop-up focuses its button, and a
      // key still held down would otherwise auto-repeat straight into "Confirm".
      onKeyUp={(e) => {
        if (commits && e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      onKeyDown={(e) => {
        if (commits && e.key === "Escape") setDraft(null);
      }}
    />
  );
}

/**
 * A fresh, empty market container for one country — the client-side
 * `ProductOfferForm` shape, before any SKU rows are derived.
 *
 * ONE source for it: `addMarket` here, and the `addMerchant` handlers on both
 * the create wizard and the SKU edit page, all mint an offer the same way so a
 * country added through Drop-shipping and one added through Services are
 * byte-for-byte the same row.
 */
export function makeOfferDraft(
  countryId: number,
  lookups: ProductFormData,
  titleEn: string,
  sortOrder: number,
  /** The product's assigned trader's code (step 1) — see `generateSkuCode`. */
  traderCode?: string,
): ProductOfferForm {
  const lane = pickLane(lookups.lanes, countryId);
  const country = lookups.countries.find((c) => c.id === countryId);
  return {
    countryId,
    shipsFromCountryId: lane?.fromCountryId ?? countryId,
    laneId: lane?.id,
    baseSku: generateSkuCode(country?.code ?? "", titleEn, undefined, traderCode),
    baseStock: 0,
    basePrice: "",
    discountPct: "",
    active: true,
    sortOrder,
    skus: [],
  };
}

/**
 * The row-level "Stock" action, beside Delete — jumps straight to this one
 * SKU's stock page (`/products/{id}/stock/{skuId}`), the SAME route the
 * read-only stock cell already links to elsewhere on this page. Icon-only,
 * matching `DeleteRowButton`'s own compact shape: this grid row is already
 * five-to-six columns wide, and a labelled pair would not fit next to it.
 */
function StockRowButton({ href }: { href: string }) {
  return (
    <Link
      href={href}
      title="Open this SKU's stock"
      aria-label="Open this SKU's stock"
      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-primary)] transition hover:bg-[var(--color-primary)]/10"
    >
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 8 12 3 3 8l9 5 9-5Z" />
        <path d="M3 8v8l9 5 9-5V8" />
        <path d="M12 13v8" />
      </svg>
    </Link>
  );
}

/** The one full-width dashed "Add a SKU" button, shared by both cards. */
const ADD_BUTTON_CLASS =
  "flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] " +
  "border-2 border-dashed border-[var(--border)] px-4 py-3 text-sm font-semibold " +
  "text-[var(--color-primary)] transition hover:border-[var(--color-primary)] " +
  "hover:bg-[var(--color-primary)]/5 disabled:cursor-not-allowed disabled:opacity-40 " +
  "disabled:hover:border-[var(--border)] disabled:hover:bg-transparent";

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/**
 * Drop-shipping's "Add a SKU".
 *
 * ONE full-width button. Press it and the row unfolds ONE field at a time,
 * each gated on the last: Country first, and only once a country is chosen —
 * and only if that country is reached by more than one lane — does Shipping
 * profile appear. There is no Add button: choosing the last field that is
 * actually a choice commits the market (SKU code, price and stock are then
 * edited on the real row above), and the button comes back for the next one.
 */
function AddMarketRow({
  available,
  disabled,
  onAdd,
  lookups,
}: {
  available: ProductFormData["countries"];
  disabled?: boolean;
  onAdd: (countryId: number, seed: { laneId?: number }) => void;
  lookups: ProductFormData;
}) {
  const [open, setOpen] = React.useState(false);
  const [countryId, setCountryId] = React.useState("");
  const options = available.map((c) => ({ value: String(c.id), label: `${c.name} (${c.code})` }));
  const noneLeft = options.length === 0;

  const lanesFor = (id: string) =>
    lookups.lanes.filter((l) => l.toCountryId === Number(id));
  const laneOptions = lanesFor(countryId).map((l) => ({
    value: String(l.id),
    label: l.label,
  }));

  const commit = (id: number, laneId?: number): void => {
    onAdd(id, { laneId });
    setCountryId("");
    setOpen(false);
  };

  if (!open) {
    return (
      <div className="border-t border-[var(--border)] p-3">
        <button
          type="button"
          disabled={disabled || noneLeft}
          onClick={() => setOpen(true)}
          className={ADD_BUTTON_CLASS}
        >
          <PlusIcon />
          {noneLeft ? "Every country added" : "Add a SKU"}
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-3 border-t border-[var(--border)] p-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1.2fr_1fr_1fr_1fr_auto] lg:items-end">
      <Cell label="Country">
        <Select
          aria-label="Country"
          isDisabled={disabled || noneLeft}
          placeholder={noneLeft ? "Every country added" : "Choose a country…"}
          options={options}
          value={options.find((o) => o.value === countryId) ?? null}
          onChange={(opt: SelectOption | null) => {
            const id = opt?.value ?? "";
            setCountryId(id);
            // Nothing left to ask — one lane (or none) means Shipping is not a
            // choice, so the market is created the instant the country is.
            if (id) {
              const forCountry = lanesFor(id);
              if (forCountry.length <= 1) commit(Number(id), forCountry[0]?.id);
            }
          }}
        />
      </Cell>

      {countryId && laneOptions.length > 1 ? (
        <Cell label="Shipping profile">
          <Select
            aria-label="Shipping profile"
            isDisabled={disabled}
            placeholder="Select a profile…"
            options={laneOptions}
            value={null}
            onChange={(opt: SelectOption | null) => {
              if (opt) commit(Number(countryId), Number(opt.value));
            }}
          />
        </Cell>
      ) : (
        <div aria-hidden className="hidden lg:block" />
      )}

      <div aria-hidden className="hidden lg:block" />
      <div aria-hidden className="hidden lg:block" />
      <div aria-hidden className="hidden lg:block" />
      <div aria-hidden className="hidden lg:block" />
    </div>
  );
}

/**
 * Services' "Add a SKU" — the SAME shape as `AddMarketRow`, one field at a
 * time: Country first, then Merchant once a country is chosen. Choosing the
 * merchant commits (the container is created for that country if it does not
 * exist yet — a Services SKU no longer needs a Drop-shipping market first),
 * and the button returns. Code, price and stock are edited on the real row.
 */
function AddWholesaleRow({
  lookups,
  disabled,
  wholesaleGroups,
  onAdd,
}: {
  lookups: ProductFormData;
  disabled?: boolean;
  wholesaleGroups: Array<{ offer: ProductOfferForm; merchantId: string }>;
  onAdd: (countryId: number, merchantId: string) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [countryId, setCountryId] = React.useState("");

  const countryOptions = lookups.countries.map((c) => ({
    value: String(c.id),
    label: `${c.name} (${c.code})`,
  }));

  const takenForCountry = new Set(
    wholesaleGroups
      .filter((g) => String(g.offer.countryId) === countryId)
      .map((g) => g.merchantId),
  );
  // Server-searched: the merchant table is unbounded, so the box shows the
  // first 20 and every keystroke searches ALL merchants (same as /orders).
  const [found, setFound] = React.useState<Array<{ id: string; label: string }>>([]);
  const searchSeq = React.useRef(0);
  const searchMerchants = React.useCallback((q: string) => {
    const seq = ++searchSeq.current;
    searchProductMerchants(q, 20)
      .then((rows) => {
        if (seq === searchSeq.current) setFound(rows);
      })
      .catch(() => {
        if (seq === searchSeq.current) setFound([]);
      });
  }, []);
  React.useEffect(() => {
    if (countryId) searchMerchants("");
  }, [countryId, searchMerchants]);
  const merchantOptions = found
    .filter((m) => !takenForCountry.has(m.id))
    .map((m) => ({ value: m.id, label: m.label }));

  if (!open) {
    return (
      <div className="border-t border-[var(--border)] p-3">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen(true)}
          className={ADD_BUTTON_CLASS}
        >
          <PlusIcon />
          Add a SKU
        </button>
      </div>
    );
  }

  return (
    <div className="grid gap-3 border-t border-[var(--border)] p-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_1fr_auto] lg:items-end">
      <Cell label="Country">
        <Select
          aria-label="Country"
          isDisabled={disabled}
          placeholder="Choose a country…"
          options={countryOptions}
          value={countryOptions.find((o) => o.value === countryId) ?? null}
          onChange={(opt: SelectOption | null) => setCountryId(opt?.value ?? "")}
        />
      </Cell>

      {countryId ? (
        <Cell label="Merchant">
          <Select
            aria-label="Merchant"
            isDisabled={disabled}
            placeholder="Choose a merchant…"
            onInputChange={(q, meta) => {
              if (meta.action === "input-change") searchMerchants(q);
            }}
            options={merchantOptions}
            value={null}
            onChange={(opt: SelectOption | null) => {
              if (!opt) return;
              onAdd(Number(countryId), opt.value);
              setCountryId("");
              setOpen(false);
            }}
          />
        </Cell>
      ) : (
        <div aria-hidden className="hidden lg:block" />
      )}

      <div aria-hidden className="hidden lg:block" />
      <div aria-hidden className="hidden lg:block" />
      <div aria-hidden className="hidden lg:block" />
    </div>
  );
}

// ── Pricing ──────────────────────────────────────────────────────────────────

/** 2dp, always — the column is DECIMAL(12,2) and floats do not round themselves. */
function money(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

function clampPct(n: number): number {
  return Math.min(100, Math.max(0, n));
}

/**
 * The three price inputs are ONE value expressed three ways, so editing any of
 * them rewrites the other two here rather than in three onChange handlers that
 * would each have to know about the other two.
 *
 *   before (basePrice) × discount% → after (defaultTraderPrice)
 *   before × after                 → discount%
 *
 * The stored mapping never changes: `compareAtPrice` is the BEFORE and only
 * exists while there is a discount to show; `defaultTraderPrice` is always the
 * AFTER, i.e. what the buyer pays.
 */
export function repriced(
  offer: ProductOfferForm,
  edit: { base?: string; pct?: string; final?: string },
): Partial<ProductOfferForm> {
  const base = edit.base ?? offer.basePrice ?? "";
  const baseN = Number(base);
  const hasBase = base.trim() !== "" && Number.isFinite(baseN) && baseN > 0;

  let pct: string;
  let final: string;

  if (edit.final !== undefined) {
    // Editing the AFTER derives the percentage; a base of zero has no
    // percentage to derive, so the discount simply stays where it was.
    final = edit.final;
    const finalN = Number(final);
    pct =
      hasBase && final.trim() !== "" && Number.isFinite(finalN)
        ? String(Math.round(clampPct((1 - finalN / baseN) * 100) * 100) / 100)
        : (offer.discountPct ?? "");
  } else {
    const raw = edit.pct ?? offer.discountPct ?? "";
    const rawN = Number(raw);
    pct = raw.trim() === "" || !Number.isFinite(rawN) ? "" : String(clampPct(rawN));
    final = hasBase ? money(baseN * (1 - (Number(pct) || 0) / 100)) : "";
  }

  const pctN = Number(pct) || 0;
  return {
    basePrice: base,
    discountPct: pct,
    defaultTraderPrice: final.trim() === "" ? undefined : final,
    // No discount means no struck-through price to show.
    compareAtPrice: hasBase && pctN > 0 ? money(baseN) : undefined,
  };
}

/** before − after, or undefined when there is nothing to save. */
function savedAmount(offer: ProductOfferForm): string | undefined {
  const before = Number(offer.compareAtPrice);
  const after = Number(offer.defaultTraderPrice);
  if (!offer.compareAtPrice || !offer.defaultTraderPrice) return undefined;
  if (!Number.isFinite(before) || !Number.isFinite(after)) return undefined;
  if (before - after <= 0) return undefined;
  return money(before - after);
}

/** The three price fields, rebuilt from what the server stored. */
export function hydratePricing(offer: ProductOfferForm): Partial<ProductOfferForm> {
  const base = offer.compareAtPrice ?? offer.defaultTraderPrice ?? "";
  const baseN = Number(base);
  const finalN = Number(offer.defaultTraderPrice);
  const pct =
    base && Number.isFinite(baseN) && baseN > 0 && Number.isFinite(finalN)
      ? String(Math.round(clampPct((1 - finalN / baseN) * 100) * 100) / 100)
      : "";
  return { basePrice: base, discountPct: pct };
}

// ── SKU derivation ───────────────────────────────────────────────────────────

export interface ReconcileOpts {
  /** A NEW combination starts at 0 units (edit page) instead of the market's stock (create wizard). */
  startAtZero?: boolean;
  /**
   * Combinations that did not exist before this change — the only ones that may
   * get rows that are not already there. `"all"` (or undefined) = every
   * combination is new (a market being created); `[]` = none (an ordinary edit).
   */
  newKeys?: string[] | "all";
  /** Drop-shipping was just switched ON: rebuild the platform rows even though none exist. */
  forceDropshipping?: boolean;
  /**
   * The market's price was just edited: stamp it on EVERY drop-shipping row,
   * discarding per-variant prices. Absent = each existing row keeps its own.
   */
  resetPrices?: boolean;
}

/**
 * The offer's SKU rows, derived from its own fields — never typed directly on
 * this step.
 *
 * One row per declared combination. With NO options there is exactly one row
 * (`varietyKey: ""`) and it IS this step's fields — code and stock are written
 * straight from them, because the input on screen and the row it produces have
 * to be the same number. Once options exist, the matrix workspace owns per-row
 * code and stock, so those are preserved and only new rows take the market
 * default.
 *
 * A seller's private share (`ownerSellerId`) is passed through untouched: those
 * units are his physical goods and an admin editing this product must not be
 * able to reprice or zero them.
 */
export function reconcileSkus(
  offer: ProductOfferForm,
  keys: string[],
  /**
   * FALSE on a wholesale-only product, and then NO platform rows are generated.
   *
   * Without this the form silently produced drop-shipping SKUs for a product
   * that is not sold drop-shipping, and the server refused the save with
   * "there are drop-shipping SKUs here but the product is not marked
   * Drop-shipping" — an error about rows the user never asked for and cannot
   * see. A wholesale-only product's rows come from its merchants instead.
   */
  isDropshipping = true,
  /**
   * The declared option groups `keys` was built from — needed only to look up
   * a NEW combination's own value label for `generateVariantSkuCode`. Absent
   * callers (there are none left) simply get every new row on `offer.baseSku`,
   * same as before this per-value generator existed.
   */
  groups: VarietyGroupDraft[] = [],
  /** Threaded through to `generateVariantSkuCode` for a new row's title-based base. */
  titleEn = "",
  opts: ReconcileOpts = {},
): ProductSkuForm[] {
  const newRowsStartAtZero = opts.startAtZero ?? false;
  /**
   * WHICH COMBINATIONS MAY GET A ROW THAT DOES NOT EXIST YET.
   * Owners keep exactly the rows they have — one merchant may hold Black only,
   * another Black + Blue, another White — so an ordinary edit must never put a
   * deleted row back. Only a combination that is NEW (a value just added with
   * its ✓) is created, for every owner, and each owner can delete what they
   * do not carry.
   */
  const isNew = (key: string): boolean =>
    opts.newKeys === undefined || opts.newKeys === "all" || opts.newKeys.includes(key);
  const owned = offer.skus.filter((s) => s.ownerSellerId);
  const wholesale = offer.skus.filter(
    (s) => !s.ownerSellerId && s.saleType === "wholesale",
  );
  const mine = offer.skus.filter(
    (s) => !s.ownerSellerId && s.saleType !== "wholesale",
  );

  const single = keys.length === 1 && keys[0] === "";

  // TRUE once this offer already had at least one real (non-blank) combination
  // row BEFORE this call — i.e. its variants were introduced earlier, not by
  // whatever change triggered this reconciliation. Only the very first new
  // value generated while this is FALSE gets to anchor on `offer.baseSku`.
  const hadCombosBefore = mine.some((s) => s.varietyKey !== "");
  let anchoredOnMainSku = false;

  const rows = (isDropshipping ? keys : []).flatMap((key): ProductSkuForm[] => {
    const existing = mine.find((s) => s.varietyKey === key);
    if (!existing && !isNew(key) && !(opts.forceDropshipping && mine.length === 0)) return [];
    const stock = single
      ? Math.max(0, offer.baseStock ?? 0)
      : Math.max(0, existing?.stock ?? (newRowsStartAtZero ? 0 : (offer.baseStock ?? 0)));

    let code: string | undefined;
    if (single) {
      code = offer.baseSku;
    } else if (existing?.code?.trim()) {
      // A combination that already had a saved SKU — carried over BYTE FOR
      // BYTE. Adding a sibling value, or any other later edit, must never
      // recompute a code that is already live on orders/stock.
      code = existing.code;
    } else {
      // A brand-new combination: give it its OWN code instead of the whole
      // market's `baseSku` (the old, buggy behaviour — every new value ended
      // up sharing one code). The first new value of a freshly-introduced
      // variant anchors on the product's existing main SKU; every other new
      // value builds off the title instead.
      const isFirstNewValue = !hadCombosBefore && !anchoredOnMainSku;
      anchoredOnMainSku = anchoredOnMainSku || isFirstNewValue;
      // A single-variant combination starts with the value's own DEFAULT SKU
      // (the box next to its ✓); a multi-variant one has no single default, so
      // it falls back to the generator.
      code =
        valueDefaultSku(key, groups) ||
        generateVariantSkuCode({
          valueLabel: lastValueLabel(key, groups),
          isFirstNewValue,
          mainSku: offer.baseSku,
          titleEn,
        });
    }

    return [{
      id: existing?.id,
      varietyKey: key,
      code,
      // A variant's OWN price survives every unrelated edit; only editing the
      // market price (`resetPrices`) or a brand-new row takes the market's.
      traderPrice: opts.resetPrices
        ? offer.defaultTraderPrice
        : (existing?.traderPrice ?? offer.defaultTraderPrice),
      // Carried over, never rederived — this is a manual per-row pick (the
      // trader select in OfferEditor / ScenarioRow), and every OTHER field
      // change on the offer runs through this function. Dropping it here
      // would silently un-set the trader on the next unrelated edit.
      traderId: existing?.traderId,
      stock,
      // Display stock IS real stock. See the file docblock.
      virtualStock: stock,
      shippingLaneId: offer.laneId,
      active: true,
      saleType: "dropshipping",
    }];
  });

  /*
    EACH MERCHANT GETS A ROW PER COMBINATION, exactly like the platform.

    Adding an option group after a merchant is on the product must give him the
    new combinations too — otherwise he is stocking "the product" while the
    platform stocks "black / white / red", and the SKU tables stop lining up.

    EXISTING ROWS ARE MATCHED ON (merchant, combination) AND CARRIED OVER
    WHOLE — id, code and stock. Regenerating them from a default would reassign
    or zero a merchant's real units, which is the one thing this form must never
    do; a combination that disappears takes only its own row with it.
  */
  const merchants = [...new Set(wholesale.map((s) => s.merchantId ?? ""))];
  const wholesaleRows = merchants.flatMap((merchantId) =>
    keys.flatMap((key): ProductSkuForm[] => {
      const existing = wholesale.find(
        (s) => (s.merchantId ?? "") === merchantId && s.varietyKey === key,
      );
      if (existing) return [existing];
      if (!isNew(key)) return [];
      return [
        {
          varietyKey: key,
          // NEVER EMPTY. A blank code reached the server as "you decide",
          // which is defensible on create and indefensible on screen: the
          // user is looking at a SKU box showing nothing and cannot tell what
          // the row will end up called. Sharing the drop-shipping code is
          // legal — `uq_sku_code_scope` carries `saleType` and `merchantKey`
          // — so a merchant's row for a combination reads the same as ours.
          code: (key !== "" && valueDefaultSku(key, groups)) || offer.baseSku,
          stock: 0,
          virtualStock: 0,
          shippingLaneId: offer.laneId,
          active: true,
          saleType: "wholesale",
          merchantId: merchantId || undefined,
        },
      ];
    }),
  );

  return [...rows, ...wholesaleRows, ...owned];
}

/**
 * The code a NEW owner row of one combination starts with: the platform's code
 * for the same combination in that market (so the owners share one physical
 * SKU), else the value's default SKU, else a generated one. Never blank.
 */
export function ownerCodeFor(
  offer: ProductOfferForm,
  key: string,
  groups: VarietyGroupDraft[],
  titleEn: string,
): string {
  if (key === "") return offer.baseSku ?? "";
  const platform = offer.skus.find(
    (s) => !s.ownerSellerId && s.saleType !== "wholesale" && s.varietyKey === key,
  )?.code?.trim();
  return (
    platform ||
    valueDefaultSku(key, groups) ||
    generateVariantSkuCode({
      valueLabel: lastValueLabel(key, groups),
      isFirstNewValue: true,
      mainSku: offer.baseSku,
      titleEn,
    })
  );
}

/** The default SKU of a SINGLE-variant combination key (`color:black`), or "". */
function valueDefaultSku(key: string, groups: VarietyGroupDraft[]): string {
  if (!key || key.includes("|")) return "";
  const i = key.indexOf(":");
  if (i <= 0) return "";
  const g = groups.find((x) => x.key.toLowerCase() === key.slice(0, i));
  return g?.values.find((x) => x.v === key.slice(i + 1))?.sku?.trim() ?? "";
}

/**
 * The label of the LAST value in a combination key — for `color:black|size:m`
 * this is `"M"`, not `"Black · M"`. Multi-group products anchor a new
 * combination's 2-character code on its most specific value, since that is
 * the value most likely to be the one just added.
 */
function lastValueLabel(key: string, groups: VarietyGroupDraft[]): string {
  const label = describeKey(key, groups);
  const parts = label.split(" · ");
  return parts[parts.length - 1] ?? label;
}

/**
 * The lane a new market defaults to: domestic if one exists, otherwise the
 * first lane that reaches the destination at all.
 */
export function pickLane(
  lanes: ProductFormData["lanes"],
  countryId: number,
): ProductFormData["lanes"][number] | undefined {
  return (
    lanes.find((l) => l.fromCountryId === countryId && l.toCountryId === countryId) ??
    lanes.find((l) => l.toCountryId === countryId)
  );
}

/**
 * The discount popover, rendered through a PORTAL to `document.body` — never
 * inline.
 *
 * Every price cell sits inside `SkuGroupCard`'s `overflow-hidden` card (that
 * clipping is what gives the card its rounded corners), and this popover is
 * taller than the row it opens from. Rendered inline, its bottom half was
 * silently clipped by the card underneath it whenever it opened from the last
 * (or only) row — the exact "why is the discount box cut in half" bug a
 * portal exists to rule out categorically: it paints on `document.body`, so
 * no ancestor's `overflow` can ever touch it again.
 *
 * Positioned in `fixed` coordinates read off the anchor's own
 * `getBoundingClientRect()` — the anchor is looked up by id rather than by
 * ref because the id is already unique per market (`price-wrap-{countryId}`)
 * and a portal cannot use a ref that lives in a different render tree.
 */
function DiscountPopover({
  anchorId,
  onClose,
  children,
}: {
  anchorId: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  // Computed ONCE, lazily, at mount — not in an effect. The anchor (the price
  // input's own wrapper) is already on the page by the time this popover is
  // ever created, since opening it doesn't mount a new anchor, only this
  // popover; a fresh instance is created per open (`discountOpenFor === i`
  // conditionally renders it), so there is nothing to re-measure later.
  const [pos] = React.useState<{ top: number; left: number } | null>(() => {
    if (typeof document === "undefined") return null;
    const anchor = document.getElementById(anchorId);
    if (!anchor) return null;
    const r = anchor.getBoundingClientRect();
    // Right edge flush with the input's own right edge, same as the old
    // `end-0` inline placement — just computed in viewport coordinates
    // instead of inherited from a positioned ancestor.
    return { top: r.bottom + 6, left: Math.max(8, r.right - 224) };
  });
  const popRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const anchor = document.getElementById(anchorId);
      const target = e.target as Node;
      if (!popRef.current?.contains(target) && !anchor?.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    // Scrolling anywhere moves the anchor out from under a `fixed` popover —
    // closing beats drawing it in the wrong place.
    const onScrollOrResize = () => onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [anchorId, onClose]);

  if (!pos || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={popRef}
      style={{ position: "fixed", top: pos.top, left: pos.left }}
      className="z-50 w-56 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-lg"
    >
      <div className="flex flex-col gap-2">{children}</div>
    </div>,
    document.body,
  );
}

/**
 * The compact "From {origin}" widget a market row shows once its country is
 * reached by more than one shipping lane — the auto-picked lane's ORIGIN,
 * not the destination the row is already labelled with. Rendered only by the
 * caller (`showShippingChoice`); a single-lane country never mounts this at
 * all, so there is no dead column to reclaim.
 */
function ShippingLineCell({
  lanes,
  countries,
  laneId,
  disabled,
  onChange,
}: {
  lanes: ProductFormData["lanes"];
  countries: ProductFormData["countries"];
  laneId?: number;
  disabled?: boolean;
  onChange: (laneId: number) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const anchorId = React.useId();
  const current = lanes.find((l) => l.id === laneId) ?? lanes[0];
  const originLabel =
    countries.find((c) => c.id === current?.fromCountryId)?.code ??
    countries.find((c) => c.id === current?.fromCountryId)?.name ??
    "—";

  return (
    <Cell label="Shipping profile">
      <div id={anchorId} className="flex h-10 items-center gap-1.5">
        <span className="truncate text-sm font-medium text-[var(--text-strong)]">
          From {originLabel}
        </span>
        <button
          type="button"
          title="Change shipping line"
          aria-label="Change shipping line"
          aria-haspopup="true"
          aria-expanded={open}
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-body)] transition hover:border-[var(--color-primary)] hover:text-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <PencilIcon />
        </button>
        {open && (
          <ShippingLinePopover
            anchorId={anchorId}
            lanes={lanes}
            laneId={current?.id}
            onClose={() => setOpen(false)}
            onSelect={(id) => {
              onChange(id);
              setOpen(false);
            }}
          />
        )}
      </div>
    </Cell>
  );
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

/**
 * The small popup the pencil icon opens — every lane reaching this market,
 * picked with a click. Portalled to `document.body` for the same reason as
 * `DiscountPopover`: this cell sits inside `SkuGroupCard`'s
 * `overflow-hidden` card and a clipped popover is worse than none.
 */
function ShippingLinePopover({
  anchorId,
  lanes,
  laneId,
  onClose,
  onSelect,
}: {
  anchorId: string;
  lanes: ProductFormData["lanes"];
  laneId?: number;
  onClose: () => void;
  onSelect: (laneId: number) => void;
}) {
  const [pos] = React.useState<{ top: number; left: number } | null>(() => {
    if (typeof document === "undefined") return null;
    const anchor = document.getElementById(anchorId);
    if (!anchor) return null;
    const r = anchor.getBoundingClientRect();
    return { top: r.bottom + 6, left: r.left };
  });
  const popRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const anchor = document.getElementById(anchorId);
      const target = e.target as Node;
      if (!popRef.current?.contains(target) && !anchor?.contains(target)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const onScrollOrResize = () => onClose();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [anchorId, onClose]);

  if (!pos || typeof document === "undefined") return null;

  return createPortal(
    <div
      ref={popRef}
      role="listbox"
      aria-label="Shipping line"
      style={{ position: "fixed", top: pos.top, left: pos.left }}
      className="z-50 w-48 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg"
    >
      {lanes.map((l) => (
        <button
          key={l.id}
          type="button"
          role="option"
          aria-selected={l.id === laneId}
          onClick={() => onSelect(l.id)}
          className={`flex w-full items-center rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-sm transition hover:bg-[var(--surface-muted)] ${
            l.id === laneId ? "font-semibold text-[var(--color-primary)]" : "text-[var(--text-body)]"
          }`}
        >
          {l.label}
        </button>
      ))}
    </div>,
    document.body,
  );
}

// ── Small shared bits ────────────────────────────────────────────────────────

export function Cell({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {label}
      </span>
      {children}
    </div>
  );
}

/**
 * Toggles the discount popover (Discount % + Final price). Lit up whenever a
 * discount is already applied, so the icon doubles as a status indicator even
 * while its popover is closed. A brief scale/rotate on click is just feedback
 * that the click landed — `framer-motion` is already a dependency, so no new
 * one is added for it.
 */
function DiscountButton({
  onClick,
  disabled,
  active,
  inInput = false,
}: {
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  /** TRUE when nested inside a price `<input>`'s own box rather than beside it. */
  inInput?: boolean;
}) {
  const [pulse, setPulse] = React.useState(0);
  return (
    <motion.button
      type="button"
      title="Discount"
      aria-label="Edit discount"
      aria-haspopup="true"
      aria-expanded={active}
      disabled={disabled}
      onClick={() => {
        setPulse((p) => p + 1);
        onClick();
      }}
      animate={{ scale: [1, 1.25, 1], rotate: [0, -12, 0] }}
      transition={{ duration: 0.35 }}
      key={pulse}
      className={`inline-flex shrink-0 items-center justify-center rounded-[var(--radius-sm)] transition hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-40 ${
        inInput
          ? "absolute end-1 top-1/2 h-7 w-7 -translate-y-1/2 border-0 bg-transparent"
          : "h-10 w-10 border"
      } ${
        active
          ? "text-[var(--color-primary)]" +
            (inInput ? " bg-[var(--color-primary)]/10" : " border-[var(--color-primary)] bg-[var(--color-primary)]/10")
          : "text-[var(--color-primary)]" +
            (inInput ? "" : " border-[var(--border)] bg-[var(--surface)]")
      }`}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.59 13.41 12 22l-10-10V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
        <circle cx="7.5" cy="7.5" r="1.5" fill="currentColor" stroke="none" />
      </svg>
    </motion.button>
  );
}
