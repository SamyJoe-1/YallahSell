"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { fieldClass } from "@/components/form/Field";
import { ProductNav } from "./ProductNav";
import { SaleTypeSection } from "./SaleTypeSections";
import { VarietyEditor } from "./VarietyEditor";
import { hydratePricing, OfferEditor, pickLane, reconcileSkus } from "./OfferEditor";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import {
  fetchProductForm,
  type ProductFormData,
  type ProductOfferForm,
} from "@/lib/api/products";
import { saveProductMarkets } from "@/lib/api/product-pages";
import {
  combinations,
  describeKey,
  MAX_COMBINATIONS,
  parseVarieties,
  serializeVarieties,
  type VarietyGroupDraft,
} from "@/lib/product-varieties";

/**
 * PART 2 — markets, countries, variants, SKUs and their prices.
 *
 * WHAT IS ON THIS PAGE: which countries this product sells into, the shipping
 * profile that reaches each one, the option matrix (colour, size, …), the SKU
 * row every combination produces, and what each one costs.
 *
 * WHAT IS DELIBERATELY NOT HERE: STOCK. It is rendered per SKU as a read-only
 * number that links to the stock page, and the payload this page builds has no
 * `stock` key at all — so re-arranging a variant matrix cannot silently zero a
 * warehouse. Creating a SKU here starts it at zero units; declaring that units
 * exist is the stock page's job and its own permission.
 *
 * TWO PERMISSIONS SERVE ONE FORM: `products.skus` to be here, and
 * `products.pricing` for the money fields. Without the second the price inputs
 * are read-only here AND the values are discarded server-side — the UI state is
 * a convenience, the server check is the guarantee.
 */
export function SkusPage({ productId }: { productId: number }) {
  const user = useDashboardUser();
  const permissions = user?.permissions ?? [];
  const canEdit = permissions.includes("products.skus");
  const canPrice = permissions.includes("products.pricing");

  const [data, setData] = React.useState<ProductFormData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  const [groups, setGroups] = React.useState<VarietyGroupDraft[]>([]);
  const [offers, setOffers] = React.useState<ProductOfferForm[]>([]);
  const [title, setTitle] = React.useState("");
  const [updatedAt, setUpdatedAt] = React.useState<string | undefined>();

  const load = React.useCallback(() => {
    fetchProductForm(productId)
      .then((d) => {
        setLoadError(null);
        setData(d);
        const p = d.product;
        if (!p) return;
        setTitle(p.titleEn);
        setGroups(parseVarieties(p.varieties));
        setOffers(p.offers.map((o) => hydrateOffer(o, d)));
        setUpdatedAt(p.updatedAt);
      })
      .catch((e: unknown) =>
        setLoadError(e instanceof Error ? e.message : "Could not load the product."),
      );
  }, [productId]);

  React.useEffect(load, [load]);

  /**
   * Changing the option properties changes the SKU set, so every market's rows
   * are rebuilt in the SAME update. Doing it here rather than in an effect
   * keeps `offers` a pure function of what the user just did — an effect would
   * paint one frame with a stale grid.
   */
  const changeGroups = (next: VarietyGroupDraft[]): void => {
    setGroups(next);
    const keys = combinations(next);
    setOffers((prev) => prev.map((o) => ({ ...o, skus: reconcileSkus(o, keys) })));
  };

  /** Edits one derived SKU row — code only. Stock is not this page's to touch. */
  const patchSkuCode = (countryId: number, varietyKey: string, code: string): void => {
    setOffers((prev) =>
      prev.map((o) =>
        o.countryId !== countryId
          ? o
          : {
              ...o,
              skus: o.skus.map((s) =>
                s.varietyKey !== varietyKey || s.ownerSellerId ? s : { ...s, code },
              ),
            },
      ),
    );
  };

  const validate = (): string | null => {
    if (offers.length === 0) return "A product needs at least one market.";
    if (combinations(groups).length > MAX_COMBINATIONS) {
      return `Too many combinations (limit ${MAX_COMBINATIONS}).`;
    }
    for (const g of groups) {
      if (!g.key.trim()) return "Every option group needs a key.";
      if (g.values.length === 0) return "Every option group needs a value.";
      if (g.values.some((v) => !v.label.trim())) {
        return "Every option value needs an English label.";
      }
    }
    for (const o of offers) {
      // ck_sku_price: a platform row without a price is rejected by MySQL, so
      // catching it here is the difference between a field message and a 500.
      // Only enforced for a user who may actually set one — for anyone else the
      // server preserves the stored price and this check would block a save on
      // a field they cannot edit.
      if (canPrice && (!o.defaultTraderPrice || !/^\d+(\.\d{1,2})?$/.test(o.defaultTraderPrice))) {
        return "Every market needs a price like 12.50.";
      }
      if (o.skus.filter((s) => !s.ownerSellerId).length === 0) {
        return "Every market needs at least one SKU.";
      }
    }
    return null;
  };

  const submit = async (): Promise<void> => {
    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await saveProductMarkets({
        id: productId,
        updatedAt,
        varieties: serializeVarieties(groups),
        offers: offers.map((o) => ({
          id: o.id,
          countryId: o.countryId,
          shipsFromCountryId: o.shipsFromCountryId,
          defaultTraderPrice: o.defaultTraderPrice || undefined,
          compareAtPrice: o.compareAtPrice || undefined,
          active: true,
          sortOrder: o.sortOrder,
          // A seller's private share is his record of goods held — never sent
          // from this page, so an admin cannot reprice or deactivate it here.
          skus: o.skus
            .filter((s) => !s.ownerSellerId)
            .map((s) => ({
              // Carried from the row: the server matches an existing SKU on
              // (saleType, merchant, varietyKey), so a wrong type here does not
              // fail — it silently writes over a DIFFERENT merchant's row.
              saleType: s.saleType,
              merchantId: s.saleType === "wholesale" ? s.merchantId : undefined,
              id: s.id,
              code: s.code,
              varietyKey: s.varietyKey,
              traderPrice: o.defaultTraderPrice,
              shippingLaneId: o.laneId,
              active: true,
              // No `stock`. Not omitted at this call site — the input type has
              // no such field. See lib/api/product-pages.ts.
            })),
        })),
      });
      setSaved(true);
      // Re-read: the server generated SKU codes and moved `updatedAt`, and the
      // next save needs the fresh token or it is refused as a stale edit.
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The save failed.");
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

  if (!data) {
    return (
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-16 animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]"
          />
        ))}
      </div>
    );
  }

  const keys = combinations(groups);

  return (
    <div className="space-y-4">
      <ProductNav productId={productId} />

      {!canPrice && canEdit && (
        <p className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-body)]">
          Prices are read-only for you — that needs <code>products.pricing</code>.
          Everything else on this page is yours to edit.
        </p>
      )}

      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <SectionTitle>Markets</SectionTitle>
        <OfferEditor
          offers={offers}
          onChange={setOffers}
          lookups={data}
          groups={groups}
          titleEn={title}
          disabled={!canEdit}
          // The two props that make this the SKU page rather than the wizard.
          showStock={false}
          pricesReadOnly={!canPrice}
        />
      </section>

      <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <SectionTitle>Variants</SectionTitle>
        <p className="mb-3 text-xs text-[var(--text-body)]">
          Optional — a product with no option groups sells as a single SKU per
          market.
        </p>
        <VarietyEditor groups={groups} onChange={changeGroups} disabled={!canEdit} />
      </section>

      {/*
        Shown when there are OPTIONS, or when any wholesale row exists.

        The grid used to appear only for a product with option groups: an
        option-less product sells one SKU per market, and that one code is
        already editable on the market card above. That reasoning holds for the
        platform's row and breaks completely for wholesale — a merchant's units
        have no field on the market card, so on a single-SKU product they were
        stored, counted, and invisible. Stock nobody can see is stock nobody
        reconciles.
      */}
      {(groups.length > 0 ||
        offers.some((o) => o.skus.some((s) => s.saleType === "wholesale"))) && (
        <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <SectionTitle>SKUs</SectionTitle>
          <SkuGrid
            offers={offers}
            groups={groups}
            lookups={data}
            productId={productId}
            disabled={!canEdit}
            onCodeChange={patchSkuCode}
          />
        </section>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {saved && <span className="text-xs font-semibold text-success">Saved</span>}
        {error && <span className="text-xs font-medium text-danger">{error}</span>}
        {canEdit && (
          <Button size="sm" disabled={busy} onClick={() => void submit()}>
            {busy && <Spinner />}
            Save markets &amp; SKUs
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Every combination × every market, one row each.
 *
 * The STOCK column is read-only and links to that SKU's stock page. Showing the
 * number is useful — a variant matrix you cannot see the stock behind is hard
 * to reason about — but editing it belongs to one screen, with one permission
 * and one atomic write, and that screen is one click away.
 */
function SkuGrid({
  offers,
  groups,
  lookups,
  productId,
  disabled,
  onCodeChange,
}: {
  offers: ProductOfferForm[];
  groups: VarietyGroupDraft[];
  lookups: ProductFormData;
  productId: number;
  disabled?: boolean;
  onCodeChange: (countryId: number, varietyKey: string, code: string) => void;
}) {
  const keys = combinations(groups);

  return (
    <div className="flex flex-col gap-4">
      {offers.map((offer) => {
        const country = lookups.countries.find((c) => c.id === offer.countryId);
        /*
          SPLIT PER MARKET, not per page: the tables are already one-per-market,
          so the type sections nest inside each. A market holding only
          drop-shipping rows renders exactly as it did before — see
          SaleTypeSections for why the single-type case must stay untouched.

          Merchants are grouped so one merchant's units are one block. Reading
          two merchants' rows interleaved is how somebody ships the wrong
          person's goods.
        */
        const platformRows = offer.skus.filter(
          (s) => !s.ownerSellerId && s.saleType !== "wholesale",
        );
        const wholesaleRows = offer.skus.filter(
          (s) => !s.ownerSellerId && s.saleType === "wholesale",
        );
        const byMerchant = new Map<string, typeof wholesaleRows>();
        for (const r of wholesaleRows) {
          const k = r.merchantId ?? "";
          byMerchant.set(k, [...(byMerchant.get(k) ?? []), r]);
        }
        const split = platformRows.length > 0 && wholesaleRows.length > 0;
        return (
          <div key={offer.countryId} className="space-y-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
              {country?.name ?? `Country #${offer.countryId}`}
            </p>
            <SaleTypeSection
              saleType="dropshipping"
              split={split}
              count={platformRows.length}
            >
            <div className="overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)]">
              <table className="w-full min-w-[34rem] text-sm">
                <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase tracking-wide text-[var(--text-body)]">
                  <tr>
                    <th className="px-3 py-2 text-start font-semibold">Combination</th>
                    <th className="px-3 py-2 text-start font-semibold">SKU code</th>
                    <th className="px-3 py-2 text-end font-semibold">Stock</th>
                  </tr>
                </thead>
                <tbody>
                  {keys.map((key) => {
                    const sku = offer.skus.find(
                      (s) => s.varietyKey === key && !s.ownerSellerId,
                    );
                    return (
                      <tr key={key} className="border-t border-[var(--border)]">
                        <td className="px-3 py-2">{describeKey(key, groups)}</td>
                        <td className="px-3 py-2">
                          <input
                            className={`${fieldClass} h-8 font-mono text-xs`}
                            value={sku?.code ?? ""}
                            disabled={disabled}
                            placeholder="auto"
                            onChange={(e) =>
                              onCodeChange(offer.countryId, key, e.target.value)
                            }
                          />
                        </td>
                        <td className="px-3 py-2 text-end">
                          {sku?.id ? (
                            <Link
                              href={`/products/${productId}/stock/${sku.id}`}
                              className="font-medium text-[var(--color-primary)] hover:underline"
                              title="Open this SKU's stock page"
                            >
                              {sku.stock}
                            </Link>
                          ) : (
                            <span
                              className="text-[var(--text-muted)]"
                              title="Not saved yet — a new SKU starts at zero units"
                            >
                              0
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </SaleTypeSection>

            {[...byMerchant.entries()].map(([merchantId, rows]) => (
              <SaleTypeSection
                key={merchantId}
                saleType="wholesale"
                split={split || wholesaleRows.length > 0}
                count={rows.length}
              >
                <div className="overflow-x-auto rounded-[var(--radius-md)] border border-warning/30">
                  <div className="flex items-center gap-2 border-b border-warning/30 bg-warning/5 px-3 py-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
                      Merchant
                    </span>
                    {/* The owner is stated on the block, not inferred from a
                        column somebody has to scan across. A wholesale row
                        without one is a data fault, and it says so. */}
                    <span className="text-sm font-medium">
                      {rows[0]?.merchantName ??
                        lookups.merchants.find((m) => m.id === merchantId)?.label ?? (
                          <span className="text-danger">Merchant missing</span>
                        )}
                    </span>
                  </div>
                  <table className="w-full min-w-[34rem] text-sm">
                    <thead className="bg-[var(--surface-muted)]/60 text-[11px] uppercase tracking-wide text-[var(--text-body)]">
                      <tr>
                        <th className="px-3 py-2 text-start font-semibold">Combination</th>
                        <th className="px-3 py-2 text-start font-semibold">SKU code</th>
                        <th className="px-3 py-2 text-end font-semibold">Stock</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((sku) => (
                        <tr key={sku.id ?? sku.varietyKey} className="border-t border-[var(--border)]">
                          <td className="px-3 py-2">{describeKey(sku.varietyKey, groups)}</td>
                          <td className="px-3 py-2 font-mono text-xs">{sku.code ?? "auto"}</td>
                          <td className="px-3 py-2 text-end">
                            {sku.id ? (
                              <Link
                                href={`/products/${productId}/stock/${sku.id}`}
                                className="font-medium text-[var(--color-primary)] hover:underline"
                                title="Open this SKU's stock page"
                              >
                                {sku.stock}
                              </Link>
                            ) : (
                              <span className="text-[var(--text-muted)]">0</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SaleTypeSection>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mb-3 text-sm font-semibold tracking-tight">{children}</h2>
  );
}

/** Server offer → the client shape, with the three derived price fields. */
function hydrateOffer(
  o: ProductOfferForm,
  lookups: ProductFormData,
): ProductOfferForm {
  const lane =
    lookups.lanes.find(
      (l) => l.toCountryId === o.countryId && l.fromCountryId === o.shipsFromCountryId,
    ) ?? pickLane(lookups.lanes, o.countryId);
  const platform = o.skus.find((s) => !s.ownerSellerId);
  return {
    ...o,
    laneId: lane?.id,
    baseSku: platform?.code ?? "",
    baseStock: platform?.stock ?? 0,
    ...hydratePricing(o),
  };
}
