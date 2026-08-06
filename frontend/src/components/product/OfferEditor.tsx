"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { Select, type SelectOption } from "@/components/ui/Select";
import { fieldClass } from "@/components/form/Field";
import { combinations, type VarietyGroupDraft } from "@/lib/product-varieties";
import { generateSkuCode } from "@/lib/sku-generator";
import type { ProductFormData, ProductOfferForm, ProductSkuForm } from "@/lib/api/products";

/**
 * Markets, and the ONE buyable unit each of them starts with.
 *
 * A market is a destination country plus the shipping profile (lane) that
 * reaches it. Origin is not asked for: it is read off the chosen lane, because
 * a lane already knows where it starts and a second control for it is a second
 * chance to contradict the first.
 *
 * Exactly six controls per market — country, shipping profile, SKU, price,
 * stock, and the −15% preset. Everything else this step used to carry
 * (template price, markup band, fee overrides, the SKU grid) is gone: one SKU
 * per market is the model here, and variants are step 4's job.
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
  /**
   * FALSE on a wholesale-only product, and then this editor generates NO
   * platform SKU rows — see `reconcileSkus`. Wholesale rows are added by
   * merchant in `SkuGrid`, not here, because they are keyed on a person rather
   * than on the market.
   */
  isDropshipping?: boolean;
}) {
  const keys = React.useMemo(() => combinations(groups), [groups]);
  const used = new Set(offers.map((o) => o.countryId));
  const available = lookups.countries.filter((c) => !used.has(c.id));

  // Only one market's discount popover is ever open — closing on outside
  // click needs just the one ref, not one per row.
  const [discountOpenFor, setDiscountOpenFor] = React.useState<number | null>(null);
  const popoverRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (discountOpenFor === null) return;
    const onDown = (e: MouseEvent) => {
      if (!popoverRef.current?.contains(e.target as Node)) setDiscountOpenFor(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDiscountOpenFor(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [discountOpenFor]);

  const patch = (i: number, next: Partial<ProductOfferForm>): void =>
    onChange(
      offers.map((o, j) => {
        if (j !== i) return o;
        const merged = { ...o, ...next };
        return { ...merged, skus: reconcileSkus(merged, keys, isDropshipping) };
      }),
    );

  const addMarket = (countryId: number): void => {
    if (!countryId) return;
    const lane = pickLane(lookups.lanes, countryId);
    const country = lookups.countries.find((c) => c.id === countryId);
    const baseSku = generateSkuCode(country?.code ?? "", titleEn);

    const draft: ProductOfferForm = {
      countryId,
      shipsFromCountryId: lane?.fromCountryId ?? countryId,
      laneId: lane?.id,
      baseSku,
      baseStock: 0,
      basePrice: "",
      discountPct: "",
      active: true,
      sortOrder: offers.length,
      skus: [],
    };
    onChange([...offers, { ...draft, skus: reconcileSkus(draft, keys, isDropshipping) }]);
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
      baseSku: generateSkuCode(country?.code ?? "", titleEn),
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--text-body)]">
          {offers.length === 0
            ? "No markets yet — a product with no market cannot be sold anywhere."
            : `${offers.length} market${offers.length === 1 ? "" : "s"}`}
        </p>
        <div className="w-64">
          <Select
            aria-label="Add market"
            isDisabled={disabled || available.length === 0}
            placeholder={
              available.length === 0 ? "Every country added" : "+ Add market…"
            }
            value={null}
            options={available.map((c) => ({
              value: String(c.id),
              label: `${c.name} (${c.code})`,
            }))}
            onChange={(opt: SelectOption | null) => {
              if (opt) addMarket(Number(opt.value));
            }}
          />
        </div>
      </div>

      {offers.map((offer, i) => {
        const country = lookups.countries.find((c) => c.id === offer.countryId);
        const lanes = lookups.lanes.filter((l) => l.toCountryId === offer.countryId);
        const countryOptions = lookups.countries
          .filter((c) => c.id === offer.countryId || !used.has(c.id))
          .map((c) => ({ value: String(c.id), label: `${c.name} (${c.code})` }));
        const laneOptions = lanes.map((l) => ({
          value: String(l.id),
          label: l.label,
        }));

        return (
          <div
            key={offer.countryId}
            className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]"
          >
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-muted)]/50 px-3 py-2">
              <span className="text-sm font-semibold">
                {country?.name ?? `Country #${offer.countryId}`}
              </span>
              <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-body)]">
                {country?.currencyCode}
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(offers.filter((_, j) => j !== i))}
                className="ms-auto h-8 rounded-[var(--radius-md)] bg-danger px-2.5 text-xs font-semibold text-white disabled:opacity-40"
              >
                Remove market
              </button>
            </div>

            <div className="grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-5">
              <Cell label="Country">
                <Select
                  aria-label="Country"
                  isDisabled={disabled}
                  placeholder="Select a country…"
                  options={countryOptions}
                  value={
                    countryOptions.find((o) => o.value === String(offer.countryId)) ??
                    null
                  }
                  onChange={(opt: SelectOption | null) => {
                    if (opt) changeCountry(i, Number(opt.value));
                  }}
                />
              </Cell>

              <Cell label="Shipping profile">
                <Select
                  aria-label="Shipping profile"
                  isDisabled={disabled || laneOptions.length === 0}
                  placeholder={
                    laneOptions.length === 0
                      ? "No lane reaches this country"
                      : "Select a profile…"
                  }
                  options={laneOptions}
                  value={
                    laneOptions.find((o) => o.value === String(offer.laneId)) ?? null
                  }
                  onChange={(opt: SelectOption | null) => {
                    const lane = lanes.find((l) => String(l.id) === opt?.value);
                    patch(i, {
                      laneId: lane?.id,
                      shipsFromCountryId: lane?.fromCountryId ?? offer.countryId,
                    });
                  }}
                />
              </Cell>

              <Cell label="SKU">
                <input
                  className={`${fieldClass} font-mono`}
                  value={offer.baseSku ?? ""}
                  disabled={disabled}
                  onChange={(e) => patch(i, { baseSku: e.target.value })}
                />
              </Cell>

              <Cell label={`Price (${country?.currencyCode ?? ""})`}>
                <div className="relative flex items-center gap-1.5">
                  <input
                    aria-label="Product price before discount"
                    className={fieldClass}
                    type="number"
                    min={0}
                    step="0.01"
                    value={offer.basePrice ?? ""}
                    disabled={disabled || pricesReadOnly}
                    placeholder="0.00"
                    onChange={(e) => patch(i, repriced(offer, { base: e.target.value }))}
                  />
                  <DiscountButton
                    active={Boolean(offer.discountPct) || discountOpenFor === i}
                    disabled={disabled || pricesReadOnly || !offer.basePrice}
                    onClick={() =>
                      setDiscountOpenFor(discountOpenFor === i ? null : i)
                    }
                  />
                  {discountOpenFor === i && (
                    <div
                      ref={popoverRef}
                      className="absolute end-0 top-full z-20 mt-1.5 w-56 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-3 shadow-lg"
                    >
                      <div className="flex flex-col gap-2">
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
                            onChange={(e) =>
                              patch(i, repriced(offer, { pct: e.target.value }))
                            }
                          />
                        </Cell>
                        <Cell label={`Final price (${country?.currencyCode ?? ""})`}>
                          <input
                            className={fieldClass}
                            type="number"
                            min={0}
                            step="0.01"
                            value={offer.defaultTraderPrice ?? ""}
                            disabled={disabled || pricesReadOnly}
                            placeholder="0.00"
                            onChange={(e) =>
                              patch(i, repriced(offer, { final: e.target.value }))
                            }
                          />
                          {savedAmount(offer) !== undefined && (
                            <span className="text-[11px] font-medium text-success">
                              saves {savedAmount(offer)} {country?.currencyCode ?? ""}
                            </span>
                          )}
                        </Cell>
                      </div>
                    </div>
                  )}
                </div>
              </Cell>

              {showStock && (
                <Cell label="Stock">
                  <input
                    className={fieldClass}
                    type="number"
                    min={0}
                    step={1}
                    value={offer.baseStock ?? 0}
                    disabled={disabled}
                    onChange={(e) =>
                      patch(i, {
                        baseStock: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                      })
                    }
                  />
                </Cell>
              )}
            </div>
          </div>
        );
      })}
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
function repriced(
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

/**
 * The offer's SKU rows, derived from its own fields — never typed directly on
 * this step.
 *
 * One row per declared combination. With NO options there is exactly one row
 * (`varietyKey: ""`) and it IS this step's fields — code and stock are written
 * straight from them, because the input on screen and the row it produces have
 * to be the same number. Once options exist, step 4's grid owns per-row code
 * and stock, so those are preserved and only new rows take the market default.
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
): ProductSkuForm[] {
  const owned = offer.skus.filter((s) => s.ownerSellerId);
  const wholesale = offer.skus.filter(
    (s) => !s.ownerSellerId && s.saleType === "wholesale",
  );
  const mine = offer.skus.filter(
    (s) => !s.ownerSellerId && s.saleType !== "wholesale",
  );

  const single = keys.length === 1 && keys[0] === "";

  const rows = (isDropshipping ? keys : []).map((key): ProductSkuForm => {
    const existing = mine.find((s) => s.varietyKey === key);
    const stock = single
      ? Math.max(0, offer.baseStock ?? 0)
      : Math.max(0, existing?.stock ?? offer.baseStock ?? 0);
    return {
      id: existing?.id,
      varietyKey: key,
      code: single
        ? offer.baseSku
        : existing?.code?.trim()
          ? existing.code
          : offer.baseSku,
      traderPrice: offer.defaultTraderPrice,
      stock,
      // Display stock IS real stock. See the file docblock.
      virtualStock: stock,
      shippingLaneId: offer.laneId,
      active: true,
      saleType: "dropshipping",
    };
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
    keys.map((key): ProductSkuForm => {
      const existing = wholesale.find(
        (s) => (s.merchantId ?? "") === merchantId && s.varietyKey === key,
      );
      return (
        existing ?? {
          varietyKey: key,
          stock: 0,
          virtualStock: 0,
          shippingLaneId: offer.laneId,
          active: true,
          saleType: "wholesale",
          merchantId: merchantId || undefined,
        }
      );
    }),
  );

  return [...rows, ...wholesaleRows, ...owned];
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

// ── Small shared bits ────────────────────────────────────────────────────────

function Cell({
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
}: {
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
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
      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] border transition hover:bg-[var(--surface-muted)] disabled:cursor-not-allowed disabled:opacity-40 ${
        active
          ? "border-[var(--color-primary)] bg-[var(--color-primary)]/10 text-[var(--color-primary)]"
          : "border-[var(--border)] bg-[var(--surface)] text-[var(--color-primary)]"
      }`}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20.59 13.41 12 22l-10-10V2h10l8.59 8.59a2 2 0 0 1 0 2.82Z" />
        <circle cx="7.5" cy="7.5" r="1.5" fill="currentColor" stroke="none" />
      </svg>
    </motion.button>
  );
}
