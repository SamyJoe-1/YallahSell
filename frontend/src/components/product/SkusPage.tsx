"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Spinner } from "@/components/ui/Modal";
import { ProductNav } from "./ProductNav";
import { VarietyEditor } from "./VarietyEditor";
import {
  hydratePricing,
  makeOfferDraft,
  OfferEditor,
  pickLane,
  reconcileSkus,
} from "./OfferEditor";
import { SkuWorkspace } from "./SkuWorkspace";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import {
  fetchProductForm,
  type ProductFormData,
  type ProductOfferForm,
  type ProductSkuForm,
} from "@/lib/api/products";
import { generateSkuCode } from "@/lib/sku-generator";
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
  MAX_COMBINATIONS,
  parseVarieties,
  serializeVarieties,
  type VarietyGroupDraft,
} from "@/lib/product-varieties";

interface SkusValues extends Record<string, unknown> {
  saleType: boolean;
  offers: ProductOfferForm[];
  varieties: VarietyGroupDraft[];
}

/** A platform-side row whose sale type is currently switched on. */
function isLiveSku(
  s: ProductSkuForm,
  types: { isDropshipping: boolean; isWholesale: boolean },
): boolean {
  if (s.ownerSellerId) return false;
  return s.saleType === "wholesale" ? types.isWholesale : types.isDropshipping;
}

/**
 * The market and variant rules, shared in spirit with the create wizard's
 * `PRODUCT_SCHEMA` — the same blocks, minus the stock check this page cannot
 * break (it never sends a `stock` key at all).
 */
function buildSkusSchema(
  canPrice: boolean,
  marketName: (countryId: number) => string,
  types: { isDropshipping: boolean; isWholesale: boolean },
): FormSchema<SkusValues> {
  return {
    saleType: {
      label: "Sale type",
      rules: [custom((v, { label }) => (v === true ? null : `${label} is required`))],
    },
    offers: {
      label: "Markets",
      rules: [
        custom((value) => {
          const offers = value as ProductOfferForm[];
          if (offers.length === 0) return "At least one market is required";
          for (const o of offers) {
            const where = marketName(o.countryId);
            // DROP-SHIPPING ROWS ONLY. `ck_sku_price` (012) explicitly permits
            // a wholesale row with no price — see the same rule in
            // `ProductForm`'s `buildProductSchema` for the full reasoning.
            // Rows of a sale type that is switched OFF are inert: the card
            // hides them, the payload omits them, so they must not be
            // validated either — otherwise an unticked Drop-shipping leaves a
            // hidden row demanding a price nobody can see or type.
            const platformRows = o.skus.filter(
              (s) => !s.ownerSellerId && s.saleType !== "wholesale" && types.isDropshipping,
            );
            if (canPrice && platformRows.length > 0) {
              if (!o.defaultTraderPrice) return `Price is required for ${where}`;
              if (!/^\d+(\.\d{1,2})?$/.test(o.defaultTraderPrice)) {
                return `Price for ${where} must be a number with at most 2 decimals`;
              }
            }
            if (o.skus.filter((s) => isLiveSku(s, types)).length === 0) {
              return `${where} has no SKU`;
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
            return `Variants exceed the limit of ${MAX_COMBINATIONS} combinations`;
          }
          for (const g of groups) {
            if (!g.key.trim()) return "Option group key is required";
            if (g.values.length === 0) return `Option group "${g.key}" has no value`;
            if (g.values.some((v) => !v.label.trim())) {
              return `Option value label is required in "${g.key}"`;
            }
          }
          return null;
        }),
      ],
    },
  };
}

/**
 * PART 2 — sale type, markets, countries, variants, SKUs and their prices.
 *
 * WHAT IS ON THIS PAGE: the drop-shipping/wholesale toggle, which countries
 * this product sells into, the shipping profile that reaches each one, the
 * option matrix (colour, size, …), the SKU every combination produces, and
 * what each one costs.
 *
 * TWO CARDS, ALWAYS. Drop-shipping and Wholesale each render permanently —
 * see `OfferEditor` (flat rows: one per market/merchant) and `SkuWorkspace`
 * (matrix rows: one per market/merchant × combination, once variant groups
 * exist). A card whose type is off stays visible but inert, so "where does
 * wholesale go?" is always answered on screen.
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
  /**
   * The stock field on every SKU row is EDITABLE only with this grant. Without
   * it the input still renders — disabled, showing the real number (or 0 for a
   * SKU being created) — and the value is discarded server-side even if forced
   * onto the wire. Whoever holds `products.stock` sets the real count.
   */
  const canStock = permissions.includes("products.stock");

  const [data, setData] = React.useState<ProductFormData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const [groups, setGroups] = React.useState<VarietyGroupDraft[]>([]);
  const [offers, setOffers] = React.useState<ProductOfferForm[]>([]);
  const [title, setTitle] = React.useState("");
  /** The one trader whose code a generated SKU carries — see ProductForm's twin. */
  const traderCode = data?.traders.find((tr) =>
    (data.product?.traderIds ?? []).includes(tr.id),
  )?.code;
  const [updatedAt, setUpdatedAt] = React.useState<string | undefined>();
  /**
   * The product's own flag, not derived from the rows. Now editable from
   * THIS page — the toggle sits to the left of "Add market", since it decides
   * whether the Drop-shipping/Wholesale cards below are live.
   */
  const [isWholesale, setIsWholesale] = React.useState(false);
  const [isDropshipping, setIsDropshipping] = React.useState(true);
  /**
   * 017 — the whole-product price gate. Off ⇒ the storefront shows "contact our
   * Account Managers" instead of a price everywhere this product sells. It moved
   * here from the Information tab: it belongs with Sale type, next to the money.
   */
  const [showPrice, setShowPrice] = React.useState(true);
  const [showRequest, setShowRequest] = React.useState(true);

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
        setShowPrice(p.showPrice);
        setShowRequest(p.showRequest);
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
      prev.map((o) => ({ ...o, skus: reconcileSkus(o, keys, isDropshipping, next, title) })),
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
   * Edits one derived DROP-SHIPPING SKU row from the variant matrix — code and,
   * for a `products.stock` holder, stock. Passed to `SkuWorkspace` only when
   * `canStock`; without the grant the matrix keeps its read-only stock link.
   */
  const patchSku = (
    countryId: number,
    varietyKey: string,
    next: { code?: string; stock?: number },
  ): void => {
    setOffers((prev) =>
      prev.map((o) =>
        o.countryId !== countryId
          ? o
          : {
              ...o,
              skus: o.skus.map((s) => {
                if (
                  s.varietyKey !== varietyKey ||
                  s.ownerSellerId ||
                  s.saleType === "wholesale"
                )
                  return s;
                const stock = next.stock ?? s.stock;
                // Display stock IS real stock — never a second input.
                return { ...s, ...next, stock, virtualStock: stock };
              }),
            },
      ),
    );
  };

  /**
   * The flat wholesale row's code/price/stock in one call — the row-level
   * sibling of `patchSkuCode`, for the ONE row `OfferEditor` edits inline
   * (Country/Merchant/SKU/Price/Stock, all in one line). A wholesale row's
   * price is its own now, not a forced mirror of the market's — see
   * `submit`'s payload mapping, which prefers this over `defaultTraderPrice`
   * only when it has actually been set.
   */
  const patchWholesaleSku = (
    countryId: number,
    varietyKey: string,
    merchantId: string | undefined,
    next: { code?: string; traderPrice?: string; stock?: number },
  ): void => {
    setOffers((prev) =>
      prev.map((o) =>
        o.countryId !== countryId
          ? o
          : {
              ...o,
              skus: o.skus.map((s) => {
                if (
                  s.varietyKey !== varietyKey ||
                  s.ownerSellerId ||
                  (s.merchantId ?? undefined) !== merchantId
                )
                  return s;
                const stock = next.stock ?? s.stock;
                return { ...s, ...next, stock, virtualStock: stock };
              }),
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
   * Codes are left blank by default — the server generates them, scoped to
   * (code, saleType, merchant), so two merchants can hold the same combination
   * without colliding — UNLESS the caller typed one in the add-merchant row
   * itself, which only happens for a no-variant product (exactly one
   * combination, so exactly one code, one price and one stock make sense to
   * type up front, in the same row, rather than editing a second row after).
   */
  const addMerchant = (
    countryId: number,
    merchantId: string,
    code?: string,
    traderPrice?: string,
  ): void => {
    if (!data) return;
    const keys = combinations(groups);
    setOffers((prev) => {
      // A Services SKU may name a country this product has no market in yet —
      // mint the shared container the same way `OfferEditor.addMarket` does.
      const withCountry = prev.some((o) => o.countryId === countryId)
        ? prev
        : [...prev, makeOfferDraft(countryId, data, title, prev.length, traderCode)];
      return withCountry.map((o) => {
        if (o.countryId !== countryId) return o;
        // Idempotent: adding a merchant who already has rows here is a no-op
        // rather than a second set nothing can tell apart.
        if (o.skus.some((s) => s.saleType === "wholesale" && s.merchantId === merchantId)) {
          return o;
        }
        // A no-variant Services SKU is generated HERE, with the same formula
        // as drop-shipping (country · trader · title initials · random+id),
        // so the box is never blank and never falls back to a server code that
        // omits the trader segment.
        const country = data.countries.find((c) => c.id === countryId);
        const generated =
          code?.trim() ||
          generateSkuCode(country?.code ?? "", title, productId, traderCode);
        const rows = keys.map((key) => ({
          varietyKey: key,
          code: key === "" ? generated : undefined,
          traderPrice: key === "" ? traderPrice : undefined,
          stock: 0,
          virtualStock: 0,
          shippingLaneId: o.laneId,
          active: true,
          saleType: "wholesale" as const,
          merchantId,
        }));
        return { ...o, skus: [...o.skus, ...rows] };
      });
    });
  };

  /**
   * Drop a merchant's rows from one market, LOCALLY.
   *
   * Two callers: an unsaved row's own delete button (nothing to unwind, so it
   * splices immediately), and `OfferEditor`'s `ArchiveDialog.onDone` for a
   * saved single row — the server has already archived it by then, so this
   * only mirrors that into local state instead of waiting on a refetch. A
   * saved MATRIX of combos (more than one id for the same merchant+market)
   * does not reach this path — `OfferEditor` keeps that row's delete disabled
   * because there is no single id to archive, and those combos come off one
   * at a time from the variants workspace instead.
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
   * Same engine as every other form, and the same anchors the create wizard
   * uses (`offers`, `varieties`) so a failure lands on the block that caused
   * it rather than in a banner at the bottom of a long page.
   *
   * `canPrice` is a rule INPUT rather than a branch around the rules: the
   * server preserves the stored price for a user who may not set one, so
   * enforcing a price on them would block a save on a field they cannot edit.
   */
  const submit = async (): Promise<void> => {
    const found = validateValues(
      buildSkusSchema(
        canPrice,
        (id) => data?.countries.find((c) => c.id === id)?.name ?? `market #${id}`,
        { isDropshipping, isWholesale },
      ),
      {
        saleType: isDropshipping || isWholesale,
        offers,
        varieties: groups,
      },
    );
    setFieldErrors(failuresToErrors(found));
    if (!reportValidation(found)) return;

    setBusy(true);
    setSaved(false);
    try {
      await saveProductMarkets({
        id: productId,
        updatedAt,
        varieties: serializeVarieties(groups),
        isDropshipping,
        isWholesale,
        showPrice,
        showRequest,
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
          // Only rows of a sale type that is ON. A row for an unticked type is
          // omitted, which the server reads as "retire it" — the server also
          // refuses a drop-shipping row on a product not marked Drop-shipping.
          skus: o.skus
            .filter((s) => isLiveSku(s, { isDropshipping, isWholesale }))
            .map((s) => ({
              // Carried from the row: the server matches an existing SKU on
              // (saleType, merchant, varietyKey), so a wrong type here does not
              // fail — it silently writes over a DIFFERENT merchant's row.
              saleType: s.saleType,
              merchantId: s.saleType === "wholesale" ? s.merchantId : undefined,
              id: s.id,
              code: s.code,
              varietyKey: s.varietyKey,
              // A wholesale row's OWN price wins when it has one — set from
              // the Wholesale card's own Price field, not the market's. Falls
              // back to the market price for dropshipping rows (which always
              // carry one via `reconcileSkus`) and for older wholesale rows
              // that never got a price of their own.
              traderPrice: s.traderPrice ?? o.defaultTraderPrice,
              shippingLaneId: o.laneId,
              active: true,
              // Never sent for a wholesale row — traders are a drop-shipping
              // concept (see `AdminProductService.writeOffer`, which also
              // null-guards this server-side).
              traderId: s.saleType === "wholesale" ? undefined : s.traderId,
              // Stock rides along ONLY for a `products.stock` holder; the
              // server discards it otherwise (see saveMarkets). Omitted for
              // everyone else so an existing row's count is left untouched.
              ...(canStock ? { stock: s.stock } : {}),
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
          fieldErrors.offers || fieldErrors.saleType
            ? "border-danger ring-2 ring-danger/35"
            : "border-[var(--border)]"
        }`}
      >
        <SectionTitle>Markets</SectionTitle>
        <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <Checkbox
            label="Show price on marketplace"
            checked={showPrice}
            disabled={!canEdit}
            onChange={(e) => setShowPrice(e.target.checked)}
          />
          <Checkbox
            label="Show stock on request"
            checked={showRequest}
            disabled={!canEdit}
            onChange={(e) => setShowRequest(e.target.checked)}
          />
        </div>
        <OfferEditor
          offers={offers}
          onChange={setOffers}
          lookups={data}
          groups={groups}
          titleEn={title}
          disabled={!canEdit}
          productId={productId}
          // Stock is editable here only for a `products.stock` holder; for
          // everyone else the field falls back to the read-only link to the
          // Stock tab. Prices follow the same shape via `products.pricing`.
          showStock={canStock}
          pricesReadOnly={!canPrice}
          isDropshipping={isDropshipping}
          isWholesale={isWholesale}
          onSaleTypeChange={({ isDropshipping: d, isWholesale: w }) => {
            setIsDropshipping(d);
            setIsWholesale(w);
            // Turning Drop-shipping ON must (re)derive its rows — a market
            // created while it was off holds only Services rows.
            if (d && !isDropshipping) {
              const keys = combinations(groups);
              setOffers((prev) =>
                prev.map((o) => ({ ...o, skus: reconcileSkus(o, keys, true, groups, title) })),
              );
            }
          }}
          onAddMerchant={addMerchant}
          onRemoveMerchant={removeMerchant}
          onWholesalePatch={patchWholesaleSku}
          traderCode={traderCode}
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

      {groups.length > 0 && (
        <section className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <SectionTitle>SKUs</SectionTitle>
          <SkuWorkspace
            offers={offers}
            groups={groups}
            lookups={data}
            productId={productId}
            disabled={!canEdit}
            isDropshipping={isDropshipping}
            isWholesale={isWholesale}
            onCodeChange={patchSkuCode}
            // Editable per-combination stock for a `products.stock` holder;
            // otherwise `SkuWorkspace` keeps the read-only link to the Stock tab.
            onPatchSku={canStock ? patchSku : undefined}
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
