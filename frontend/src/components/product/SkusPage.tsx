"use client";

import * as React from "react";
import { ProductPerishableIcon } from "@/components/stock/PerishableIcon";
import { isExpiryRequired, useExpiryPrompt, withExpiry, type ExpiryRow } from "@/components/stock/ExpiryDatePrompt";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Spinner } from "@/components/ui/Modal";
import { ProductNav } from "./ProductNav";
import { VarietyEditor } from "./VarietyEditor";
import {
  dropEmptyMarkets,
  hydratePricing,
  makeOfferDraft,
  OfferEditor,
  ownerCodeFor,
  pickLane,
  reconcileSkus,
} from "./OfferEditor";
import { PhysicalSkuTable } from "./PhysicalSkuTable";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import {
  fetchProductForm,
  type ProductFormData,
  type ProductOfferForm,
  type ProductSkuForm,
} from "@/lib/api/products";
import { generateSkuCode, generateVariantSkuCode } from "@/lib/sku-generator";
import { saveProductMarkets } from "@/lib/api/product-pages";
import {
  custom,
  failuresToErrors,
  reportValidation,
  validateValues,
  type FormSchema,
} from "@/lib/form";
import { notify, popup } from "@/lib/notify";
import { archiveManyEntities } from "@/lib/api/admin-mutations";
import { confirmTotalChange, isExcessRefusal, setSkuRowStock } from "@/lib/api/sku-list";
import { friendlyMessage } from "@/lib/useResource";
import {
  combinations,
  fillDefaultSkus,
  isApplied,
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
              // Every drop-shipping variant is priced on its OWN row; the
              // market price is only the default new rows start from.
              for (const r of platformRows) {
                const price = r.traderPrice ?? o.defaultTraderPrice;
                const label = r.varietyKey ? `${where} (${r.varietyKey})` : where;
                if (!price) return `Price is required for ${label}`;
                if (!/^\d+(\.\d{1,2})?$/.test(price)) {
                  return `Price for ${label} must be a number with at most 2 decimals`;
                }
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
            // A value that was never added (✓) is a draft — it makes no SKU and
            // is not saved, so it cannot make the form invalid.
            const added = g.values.filter(isApplied);
            if (added.length === 0) continue;
            if (!g.key.trim()) return "The variant needs an English name";
            if (added.some((v) => !v.label.trim() || !v.v.trim())) {
              return `A value of "${g.label || g.key}" has no English label`;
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
  /** Unallocated stock / physical totals — admin-only, no seller holds it. */
  const canAllocate = permissions.includes("stock.allocate");

  const [data, setData] = React.useState<ProductFormData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  /** Bumped after every save so the physical SKU table (073) re-reads. */
  const [physKey, setPhysKey] = React.useState(0);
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
  const expiry = useExpiryPrompt();
  /** Stock per lane as loaded — the base a save's increases are measured from. */
  const loadedStock = React.useRef<Map<string, number>>(new Map());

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
        const parsed = parseVarieties(p.varieties);
        const valid = new Set(combinations(parsed));
        // A SKU whose variant value no longer exists (a value that was deleted
        // earlier — its SKUs are retired, not erased) is not part of the form:
        // sending it back would be refused ("… is not a declared value") and
        // would try to bring a retired SKU back to life.
        const hydrated = dropEmptyMarkets(p.offers.map((o) => {
          const h = hydrateOffer(o, d);
          return { ...h, skus: h.skus.filter((sk) => sk.ownerSellerId || valid.has(sk.varietyKey)) };
        }));
        setGroups(fillDefaultSkus(parsed, hydrated));
        setOffers(hydrated);
        loadedStock.current = new Map(
          hydrated.flatMap((o) => o.skus.map((sk) => [laneKey(o.countryId, sk), sk.stock] as const)),
        );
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
    const before = combinations(groups);
    setGroups(next);
    const keys = combinations(next);
    // Only a combination that did not exist before gets new rows (for every
    // owner). Rows an owner already deleted stay deleted.
    const newKeys = keys.filter((k) => !before.includes(k));
    setOffers((prev) =>
      prev.map((o) => ({
        ...o,
        skus: reconcileSkus(o, keys, isDropshipping, next, title, { startAtZero: true, newKeys }),
      })),
    );
  };

  /**
   * A sale type was just switched OFF (the box has already changed on screen).
   * If SKUs still exist under it — with their stock and prices — say so and let
   * the person decide: delete them all, or keep them hidden. Closing the alert
   * means "keep them hidden". Hidden SKUs are never lost: the SKU table and the
   * stock pages keep listing them, and switching the type back on brings them
   * back.
   */
  const askAboutHiddenSkus = async (type: "dropshipping" | "wholesale"): Promise<void> => {
    const rows = offers.flatMap((o) =>
      o.skus.filter((s) => !s.ownerSellerId && (type === "wholesale") === (s.saleType === "wholesale")),
    );
    if (rows.length === 0) return;
    const saved = rows.filter((r) => r.id).map((r) => r.id as string);
    const label = type === "wholesale" ? "Services" : "Drop-shipping";
    const choice = await popup.choose({
      type: "warning",
      title: `${label} still has ${rows.length} SKU${rows.length === 1 ? "" : "s"}`,
      message:
        `${saved.length > 0 ? `${saved.length} of them ${saved.length === 1 ? "is" : "are"} saved, with stock and prices. ` : ""}` +
        `Delete all ${rows.length}, or keep them hidden?`,
      actions: [
        { key: "delete", label: `Delete all ${rows.length}`, tone: "danger" },
        { key: "hide", label: "Keep them hidden", tone: "warning" },
      ],
    });
    if (choice !== "delete") return;
    try {
      // 20 at a time — each SKU is archived with the usual cascade and is
      // restorable from Archive; a blocked one fails the whole chunk, named.
      for (let i = 0; i < saved.length; i += 20) {
        await archiveManyEntities("sku", saved.slice(i, i + 20));
      }
      setOffers((prev) =>
        dropEmptyMarkets(prev.map((o) => ({
          ...o,
          skus: o.skus.filter((s) => s.ownerSellerId || (type === "wholesale") !== (s.saleType === "wholesale")),
        }))),
      );
      setPhysKey((k) => k + 1);
      notify.success(`${rows.length} ${label} SKU${rows.length === 1 ? "" : "s"} deleted`);
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
    }
  };

  /** Drop ONE SKU row (one variant of one owner) from the form. */
  const removeSku = (
    countryId: number,
    saleType: "dropshipping" | "wholesale",
    merchantId: string | undefined,
    varietyKey: string,
  ): void => {
    setOffers((prev) =>
      dropEmptyMarkets(prev.map((o) =>
        o.countryId !== countryId
          ? o
          : {
              ...o,
              skus: o.skus.filter(
                (s) =>
                  s.ownerSellerId ||
                  !(
                    s.varietyKey === varietyKey &&
                    s.saleType === saleType &&
                    (s.merchantId ?? undefined) === merchantId
                  ),
              ),
            },
      )),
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
    next: { code?: string; stock?: number; traderPrice?: string },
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

  /** The main SKU the default codes of new variant values hang off. */
  const mainSku = offers.find((o) => o.baseSku)?.baseSku ?? "";
  const suggestSku = (valueLabel: string): string =>
    generateVariantSkuCode({ valueLabel, isFirstNewValue: true, mainSku, titleEn: title });

  /** SKUs (every owner, every market) that belong to one variant value. */
  const skuCountFor = (groupKey: string, valueKey: string): number => {
    const part = `${groupKey}:${valueKey}`;
    return offers.reduce(
      (n, o) =>
        n +
        o.skus.filter((s) => !s.ownerSellerId && s.varietyKey.split("|").includes(part)).length,
      0,
    );
  };

  /**
   * A SAVED row's stock typed directly. The server decides whether it touches
   * the SKU's physical total (several owners share it); when it does, the
   * person confirms — they own that decision. Resolves true when it landed.
   */
  const commitRowStock = async (row: ProductSkuForm, stock: number): Promise<boolean> => {
    if (!row.id) return false;
    const skuId = row.id;
    const added = stock - row.stock;
    let confirmExcess = false;
    let expiresAt: string | undefined;
    try {
      // At most one refusal of each kind: the excess confirm and the
      // perishable expiry prompt (increases on a perishable product only).
      for (;;) {
        try {
          await setSkuRowStock({ skuId, stock, expectedStock: row.stock, confirmExcess, expiresAt });
          break;
        } catch (e) {
          if (!confirmExcess && isExcessRefusal(e)) {
            if (!(await confirmTotalChange(e))) return false;
            confirmExcess = true;
          } else if (!expiresAt && added > 0 && isExpiryRequired(e)) {
            const dates = await expiry.ask([{ key: skuId, skuCode: row.code || skuId, qty: added }]);
            if (!dates) return false;
            expiresAt = dates[skuId];
          } else throw e;
        }
      }
      notify.success("Stock updated");
      setPhysKey((k) => k + 1);
      return true;
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
      return false;
    }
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
          // Never blank: the platform's code for this combination (shared
          // physical SKU), else the value's default SKU.
          code: key === "" ? generated : ownerCodeFor(o, key, groups, title),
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
      dropEmptyMarkets(prev.map((o) =>
        o.countryId !== countryId
          ? o
          : {
              ...o,
              skus: o.skus.filter(
                (s) => !(s.saleType === "wholesale" && s.merchantId === merchantId),
              ),
            },
      )),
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
    const validKeys = new Set(combinations(groups));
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

    // Rows whose stock goes UP — only asked about if the server says the
    // product is perishable (it refuses the save without their expiry).
    const raised: ExpiryRow[] = canStock
      ? offers.flatMap((o) =>
          o.skus
            .filter((sk) => isLiveSku(sk, { isDropshipping, isWholesale }) && validKeys.has(sk.varietyKey))
            .map((sk) => {
              const key = laneKey(o.countryId, sk);
              return { key, skuCode: sk.code || sk.varietyKey || key, qty: sk.stock - (loadedStock.current.get(key) ?? 0) };
            })
            .filter((r) => r.qty > 0),
        )
      : [];

    setBusy(true);
    setSaved(false);
    try {
      const done = await withExpiry(expiry.ask, raised, (dates) => saveProductMarkets({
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
            // Safety net: only combinations the declared variants still make.
            .filter((s) => validKeys.has(s.varietyKey))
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
              ...(dates?.[laneKey(o.countryId, s)] ? { expiresAt: dates[laneKey(o.countryId, s)] } : {}),
            })),
        })),
      }));
      if (done === null) return;
      setSaved(true);
      setPhysKey((k) => k + 1);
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
      {expiry.element}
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
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-sm font-semibold tracking-tight">Markets</h2>
          <ProductPerishableIcon productId={productId} />
        </div>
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
            // The box has changed — NOW tell the person what is still under it.
            if (isDropshipping && !d) void askAboutHiddenSkus("dropshipping");
            if (isWholesale && !w) void askAboutHiddenSkus("wholesale");
            // Turning Drop-shipping ON must (re)derive its rows — a market
            // created while it was off holds only Services rows.
            if (d && !isDropshipping) {
              const keys = combinations(groups);
              setOffers((prev) =>
                prev.map((o) => ({ ...o, skus: reconcileSkus(o, keys, true, groups, title, { startAtZero: true, newKeys: [], forceDropshipping: true }) })),
              );
            }
          }}
          onAddMerchant={addMerchant}
          onRemoveMerchant={removeMerchant}
          onWholesalePatch={patchWholesaleSku}
          onPatchSku={patchSku}
          onRemoveSku={removeSku}
          onCommitStock={canStock ? commitRowStock : undefined}
          newRowsStartAtZero
          traderCode={traderCode}
          afterSaleType={
            // Admin-only: physical totals / unallocated stock need `stock.allocate`.
            canAllocate ? (
              <PhysicalSkuTable
                productId={productId}
                canStock={canAllocate}
                reloadKey={physKey}
                onChanged={load}
              />
            ) : undefined
          }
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
          Optional. Add a value with its ✓ to create its SKUs for every owner;
          each owner&apos;s SKU is then edited in the Markets section above.
        </p>
        <VarietyEditor
          groups={groups}
          onChange={changeGroups}
          disabled={!canEdit}
          suggestSku={suggestSku}
          skuCountFor={skuCountFor}
        />
      </section>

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

/** One SKU lane of the form: market + owner + combination (how the server matches a row). */
function laneKey(
  countryId: number,
  sk: Pick<ProductSkuForm, "saleType" | "merchantId" | "varietyKey">,
): string {
  return `${countryId}|${sk.saleType}|${sk.merchantId ?? ""}|${sk.varietyKey}`;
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
