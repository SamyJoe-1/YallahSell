"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Modal";
import { fieldClass } from "@/components/form/Field";
import { Select, type SelectOption } from "@/components/ui/Select";
import { ProductNav } from "./ProductNav";
import { PLATFORM_OWNER, SkuGroupCard } from "./SaleTypeSections";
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
  custom,
  failuresToErrors,
  reportValidation,
  validateValues,
  type FormSchema,
} from "@/lib/form";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import {
  combinations,
  describeKey,
  MAX_COMBINATIONS,
  parseVarieties,
  serializeVarieties,
  type VarietyGroupDraft,
} from "@/lib/product-varieties";

interface SkusValues extends Record<string, unknown> {
  offers: ProductOfferForm[];
  varieties: VarietyGroupDraft[];
}

/**
 * The market and variant rules, shared in spirit with the create wizard's
 * `PRODUCT_SCHEMA` — the same two blocks, minus the stock check this page
 * cannot break (it never sends a `stock` key at all).
 */
function buildSkusSchema(canPrice: boolean): FormSchema<SkusValues> {
  return {
    offers: {
      label: "Markets",
      rules: [
        custom((value) => {
          const offers = value as ProductOfferForm[];
          if (offers.length === 0) return "A product needs at least one market";
          for (const o of offers) {
            // ck_sku_price: a platform row without a price is rejected by
            // MySQL, so catching it here is the difference between a field
            // message and a 500.
            if (
              canPrice &&
              (!o.defaultTraderPrice ||
                !/^\d+(\.\d{1,2})?$/.test(o.defaultTraderPrice))
            ) {
              return "Every market needs a price like 12.50";
            }
            if (o.skus.filter((s) => !s.ownerSellerId).length === 0) {
              return "Every market needs at least one SKU";
            }
          }
          return null;
        }),
      ],
    },
    varieties: {
      label: "Variants",
      rules: [
        custom((value) => {
          const groups = value as VarietyGroupDraft[];
          if (combinations(groups).length > MAX_COMBINATIONS) {
            return `Variants produce too many combinations (limit ${MAX_COMBINATIONS})`;
          }
          for (const g of groups) {
            if (!g.key.trim()) return "Every option group needs a key";
            if (g.values.length === 0) return "Every option group needs a value";
            if (g.values.some((v) => !v.label.trim())) {
              return "Every option value needs an English label";
            }
          }
          return null;
        }),
      ],
    },
  };
}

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
  const [saved, setSaved] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const [groups, setGroups] = React.useState<VarietyGroupDraft[]>([]);
  const [offers, setOffers] = React.useState<ProductOfferForm[]>([]);
  const [title, setTitle] = React.useState("");
  const [updatedAt, setUpdatedAt] = React.useState<string | undefined>();
  /**
   * The product's own flag, not derived from the rows. It decides whether the
   * SKU grid — and with it the only control that creates a wholesale row —
   * appears at all on a product that has no merchant rows yet.
   */
  const [isWholesale, setIsWholesale] = React.useState(false);
  /** Paired with the above: no platform rows are generated when it is false. */
  const [isDropshipping, setIsDropshipping] = React.useState(true);

  const load = React.useCallback(() => {
    fetchProductForm(productId)
      .then((d) => {
        setLoadError(null);
        setData(d);
        const p = d.product;
        if (!p) return;
        setTitle(p.titleEn);
        setIsWholesale(p.isWholesale);
        setIsDropshipping(p.isDropshipping);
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
    setOffers((prev) =>
      prev.map((o) => ({ ...o, skus: reconcileSkus(o, keys, isDropshipping) })),
    );
  };

  /**
   * Edits one derived SKU row — code only. Stock is not this page's to touch.
   *
   * `merchantId` is part of the ADDRESS of a row, not extra information: since
   * 012 a SKU is identified by (market, combination, saleType, merchant), so
   * matching on combination alone would rename the platform's code and every
   * merchant's code for that combination in one keystroke.
   */
  const patchSkuCode = (
    countryId: number,
    varietyKey: string,
    merchantId: string | undefined,
    code: string,
  ): void => {
    setOffers((prev) =>
      prev.map((o) =>
        o.countryId !== countryId
          ? o
          : {
              ...o,
              skus: o.skus.map((s) =>
                s.varietyKey !== varietyKey ||
                s.ownerSellerId ||
                (s.merchantId ?? undefined) !== merchantId
                  ? s
                  : { ...s, code },
              ),
            },
      ),
    );
  };

  /**
   * Give a merchant a wholesale row for every combination of one market.
   *
   * ONE ACTION, NOT ONE PER COMBINATION. Wholesale stock is negotiated per
   * merchant, not per variant — nobody agrees to stock "the black one" and
   * decides about "the white one" later — so the unit of work here is the
   * merchant, and the grid is generated the same way the platform's is.
   *
   * Codes are left blank on purpose: the server generates them, scoped to
   * (code, saleType, merchant), so two merchants can hold the same combination
   * without colliding. Stock starts at zero — units are declared on the Stock
   * page, which has its own permission and its own atomic write.
   */
  const addMerchant = (countryId: number, merchantId: string): void => {
    const keys = combinations(groups);
    setOffers((prev) =>
      prev.map((o) => {
        if (o.countryId !== countryId) return o;
        // Idempotent: adding a merchant who already has rows here is a no-op
        // rather than a second set nothing can tell apart.
        if (o.skus.some((s) => s.saleType === "wholesale" && s.merchantId === merchantId)) {
          return o;
        }
        const rows = keys.map((key) => ({
          varietyKey: key,
          code: undefined,
          traderPrice: undefined,
          stock: 0,
          virtualStock: 0,
          shippingLaneId: o.laneId,
          active: true,
          saleType: "wholesale" as const,
          merchantId,
        }));
        return { ...o, skus: [...o.skus, ...rows] };
      }),
    );
  };

  /**
   * Drop a merchant's rows from one market.
   *
   * Only ever used on rows that have NOT been saved yet — a merchant holding
   * real stock is removed by the server's own rules, not by a form dropping him
   * from a list. `SkuGrid` hides the control once any of his rows has an id.
   */
  const removeMerchant = (countryId: number, merchantId: string): void => {
    setOffers((prev) =>
      prev.map((o) =>
        o.countryId !== countryId
          ? o
          : {
              ...o,
              skus: o.skus.filter(
                (s) => !(s.saleType === "wholesale" && s.merchantId === merchantId),
              ),
            },
      ),
    );
  };

  /**
   * Same engine as every other form, and the same two anchors the create
   * wizard uses (`offers`, `varieties`) so a failure lands on the block that
   * caused it rather than in a banner at the bottom of a long page.
   *
   * `canPrice` is a rule INPUT rather than a branch around the rules: the
   * server preserves the stored price for a user who may not set one, so
   * enforcing a price on them would block a save on a field they cannot edit.
   */
  const submit = async (): Promise<void> => {
    const found = validateValues(buildSkusSchema(canPrice), {
      offers,
      varieties: groups,
    });
    setFieldErrors(failuresToErrors(found));
    if (!reportValidation(found)) return;

    setBusy(true);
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
      notify.success("Markets & SKUs saved");
      // Re-read: the server generated SKU codes and moved `updatedAt`, and the
      // next save needs the fresh token or it is refused as a stale edit.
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

  return (
    <div className="space-y-4">
      <ProductNav productId={productId} />

      {!canPrice && canEdit && (
        <p className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-body)]">
          Prices are read-only for you — that needs <code>products.pricing</code>.
          Everything else on this page is yours to edit.
        </p>
      )}

      <section
        data-field="offers"
        className={`rounded-[var(--radius-lg)] border bg-[var(--surface)] p-4 ${
          fieldErrors.offers
            ? "border-danger ring-2 ring-danger/35"
            : "border-[var(--border)]"
        }`}
      >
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

      <section
        data-field="varieties"
        className={`rounded-[var(--radius-lg)] border bg-[var(--surface)] p-4 ${
          fieldErrors.varieties
            ? "border-danger ring-2 ring-danger/35"
            : "border-[var(--border)]"
        }`}
      >
        <SectionTitle>Variants</SectionTitle>
        <p className="mb-3 text-xs text-[var(--text-body)]">
          Optional — a product with no option groups sells as a single SKU per
          market.
        </p>
        <VarietyEditor groups={groups} onChange={changeGroups} disabled={!canEdit} />
      </section>

      {/*
        Shown when there are OPTIONS, when the product SELLS WHOLESALE, or when
        any wholesale row already exists.

        The grid used to appear only for a product with option groups: an
        option-less product sells one SKU per market, and that one code is
        already editable on the market card above. That reasoning holds for the
        platform's row and breaks completely for wholesale — a merchant's units
        have no field on the market card, so on a single-SKU product they were
        stored, counted, and invisible. Stock nobody can see is stock nobody
        reconciles.

        `isWholesale` is in the condition for the same reason one step earlier:
        a product flagged wholesale with no merchant rows yet needs somewhere to
        add the first one, and hiding the grid until a row exists makes that
        impossible — the only control that creates one lives inside it.
      */}
      {(groups.length > 0 ||
        isWholesale ||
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
            onAddMerchant={addMerchant}
            onRemoveMerchant={removeMerchant}
            bothTypes={isDropshipping && isWholesale}
          />
        </section>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {saved && <span className="text-xs font-semibold text-success">Saved</span>}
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
export function SkuGrid({
  offers,
  groups,
  lookups,
  productId,
  disabled,
  onCodeChange,
  onAddMerchant,
  onRemoveMerchant,
  bothTypes = false,
}: {
  offers: ProductOfferForm[];
  groups: VarietyGroupDraft[];
  lookups: ProductFormData;
  productId: number;
  disabled?: boolean;
  onCodeChange: (
    countryId: number,
    varietyKey: string,
    merchantId: string | undefined,
    code: string,
  ) => void;
  onAddMerchant: (countryId: number, merchantId: string) => void;
  onRemoveMerchant: (countryId: number, merchantId: string) => void;
  /**
   * TRUE when the product sells BOTH ways — label the groups from the very
   * first render, before any merchant has been added.
   *
   * Without it the labels only appeared once a wholesale row existed, which
   * produced the exact screen this flag was added to kill: a heading promising
   * wholesale, an UNLABELLED drop-shipping table under it, and no indication
   * that the table belonged to the platform or where the wholesale one would
   * come from.
   */
  bothTypes?: boolean;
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
        // Split as soon as ANY wholesale row exists — or as soon as the
        // PRODUCT is both types, whichever comes first. Labelling only once
        // both sides are populated left the platform's table unlabelled next to
        // a labelled merchant one, which is what made "which is which" a
        // question in the first place.
        const split = bothTypes || wholesaleRows.length > 0;
        return (
          <div key={offer.countryId} className="space-y-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
              {country?.name ?? `Country #${offer.countryId}`}
            </p>
            {/*
              Hidden entirely when the platform holds nothing here.

              The grid used to paint a row per combination regardless, so a
              WHOLESALE-ONLY product showed a headerless table reading
              "Standard … 0" — a drop-shipping SKU that does not exist and
              cannot be created, sitting above the merchant tables that are the
              actual content of the page.
            */}
            {platformRows.length > 0 && (
            <SkuGroupCard
              saleType="dropshipping"
              owner={PLATFORM_OWNER}
              skuCount={platformRows.length}
              split={split}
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
                              onCodeChange(
                                offer.countryId,
                                key,
                                undefined,
                                e.target.value,
                              )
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
            </SkuGroupCard>
            )}

            {[...byMerchant.entries()].map(([merchantId, rows]) => (
              <SkuGroupCard
                key={merchantId}
                saleType="wholesale"
                owner={
                  rows[0]?.merchantName ??
                  lookups.merchants.find((m) => m.id === merchantId)?.label ?? (
                    <span className="text-danger">Merchant missing</span>
                  )
                }
                skuCount={rows.length}
                split={split}
                actions={
                  // Removable only while nothing here is saved. Once a row has
                  // an id it holds real stock, and a merchant comes off a
                  // product by the server's rules — not by a form dropping him
                  // out of a list.
                  !disabled && rows.every((r) => !r.id) ? (
                    <button
                      type="button"
                      onClick={() => onRemoveMerchant(offer.countryId, merchantId)}
                      className="text-xs font-semibold text-danger hover:underline"
                    >
                      Remove
                    </button>
                  ) : undefined
                }
              >
                <div className="overflow-x-auto">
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
                          <td className="px-3 py-2">
                            <input
                              className={`${fieldClass} h-8 font-mono text-xs`}
                              value={sku.code ?? ""}
                              disabled={disabled}
                              placeholder="auto"
                              onChange={(e) =>
                                onCodeChange(
                                  offer.countryId,
                                  sku.varietyKey,
                                  merchantId,
                                  e.target.value,
                                )
                              }
                            />
                          </td>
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
              </SkuGroupCard>
            ))}

            {/*
              An EMPTY wholesale slot, shown while the product sells wholesale
              but no merchant has been added yet.

              It exists so the answer to "where does my second SKU go?" is on
              screen instead of inferred. An add-control on its own, under a
              drop-shipping table, does not say that the thing it creates is a
              peer of the table above it.
            */}
            {bothTypes && wholesaleRows.length === 0 && (
              <SkuGroupCard
                saleType="wholesale"
                owner="No merchant yet"
                skuCount={0}
                split
              >
                <p className="px-3 py-3 text-xs text-[var(--text-body)]">
                  Wholesale stock belongs to a merchant. Pick one below and this
                  product gets its wholesale SKUs for {country?.name ?? "this market"}.
                </p>
              </SkuGroupCard>
            )}

            {/*
              THE CONTROL THAT CREATES WHOLESALE STOCK.

              Per market, because a merchant stocks a product in a country — not
              in the abstract. Picking a name here generates his rows for every
              combination of this market at once; see `addMerchant`.
            */}
            {!disabled && (
              <AddMerchantRow
                merchants={lookups.merchants.filter(
                  (m) => !byMerchant.has(m.id),
                )}
                onAdd={(id) => onAddMerchant(offer.countryId, id)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * "Add a merchant's wholesale SKUs" — the entry point for wholesale stock.
 *
 * A select plus an explicit button rather than an on-change that fires the
 * moment the dropdown lands on a name: picking generates a row per combination,
 * and generating them because somebody scrolled the list with a keyboard is not
 * a save anybody asked for.
 *
 * Merchants already on this market are filtered out by the caller, so the list
 * only ever offers something that will actually do something.
 *
 * Type-to-filter (react-select) rather than a native dropdown: this list is
 * people, and a people list only grows. Scrolling to "Youssef" past 400 names
 * is not a thing we ask anybody to do.
 */
function AddMerchantRow({
  merchants,
  onAdd,
}: {
  merchants: Array<{ id: string; label: string }>;
  onAdd: (merchantId: string) => void;
}) {
  const [picked, setPicked] = React.useState("");
  // Above the early return — hooks cannot live behind a conditional.
  const options = React.useMemo<SelectOption[]>(
    () => merchants.map((m) => ({ value: m.id, label: m.label })),
    [merchants],
  );

  if (merchants.length === 0) {
    return (
      <p className="text-[11px] text-[var(--text-muted)]">
        Every merchant already stocks this market.
      </p>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-3 py-2">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-body)]">
        Add wholesale merchant
      </span>
      <div className="w-56">
        <Select
          aria-label="Add wholesale merchant"
          placeholder="Choose a merchant…"
          options={options}
          value={options.find((o) => o.value === picked) ?? null}
          onChange={(opt: SelectOption | null) => setPicked(opt?.value ?? "")}
        />
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={!picked}
        onClick={() => {
          onAdd(picked);
          setPicked("");
        }}
      >
        Add SKUs
      </Button>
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
