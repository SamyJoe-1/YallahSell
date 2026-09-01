"use client";

import * as React from "react";
import Link from "next/link";
import CreatableSelect from "react-select/creatable";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { Button } from "@/components/ui/Button";
import { Stepper } from "@/components/ui/Stepper";
import { Modal, Spinner } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import {
  LocalizedField,
  SearchSelectField,
  TextField,
} from "@/components/form/Field";
import {
  custom,
  failuresToErrors,
  reportValidation,
  required,
  validateValues,
  type FormFailure,
  type FormSchema,
} from "@/lib/form";
import { notify } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { RichTextField } from "@/components/form/RichTextField";
import { MediaInput, MediaListInput } from "@/components/form/MediaInput";
import { VarietyEditor } from "./VarietyEditor";
import {
  hydratePricing,
  makeOfferDraft,
  OfferEditor,
  pickLane,
  reconcileSkus,
} from "./OfferEditor";
import { SkuWorkspace } from "./SkuWorkspace";
import { StatusPanel } from "./StatusPanel";
import { DevicePreview } from "./DevicePreview";
import {
  fetchProductForm,
  saveProduct,
  publishProduct,
  type ProductFormData,
  type ProductOfferForm,
} from "@/lib/api/products";
import {
  combinations,
  MAX_COMBINATIONS,
  parseVarieties,
  serializeVarieties,
  type VarietyGroupDraft,
} from "@/lib/product-varieties";
import {
  clearDraft,
  draftKeyFor,
  DRAFT_VERSION,
  readDraft,
  writeDraft,
  type ProductDraft,
} from "@/lib/product-draft";

/**
 * Create and edit a product — ONE component for both.
 *
 * Two forms would be two places to add a field and one place to forget it. The
 * only difference between the modes is what the loader returns and whether the
 * approval panel has a product to talk about, which is a prop, not a file.
 *
 * WHAT EACH STEP HOLDS is a closed list, not a suggestion:
 *   1. title, description, category
 *   2. thumbnail, media gallery
 *   3. per market: country, shipping profile, SKU, price, stock, −15%
 *   4. the option properties and the combination × market SKU grid
 *   5. slug, keywords, preview
 * Anything not on that list is not on the screen. `code`, `badge`,
 * the sale-type flags, `sortOrder`, `details`, `video`, `availability`, the markup
 * band and the fee overrides were all removed — the server has defaults for
 * every one of them, so the payload simply omits the keys.
 *
 * WHAT THIS FORM CANNOT DO: set `status` by editing. Visibility moves only
 * through the approval workflow (the panel below) or the "Publish" action on
 * the last step — both permission-gated server-side, and both hidden here when
 * the signed-in user holds neither permission, so this component never offers a
 * button the server will refuse.
 */

const STEPS = [
  { label: "Basic Info" },
  { label: "Thumbnail & Media" },
  { label: "Market Handling" },
  { label: "Variants" },
  { label: "Review & Publish" },
];

const LAST_STEP = STEPS.length - 1;

/**
 * Which step every validation key lives on, and what to call it in a summary.
 *
 * A wizard that validates the WHOLE form (which this one does, on purpose —
 * see `validate`) owes the user the location of each problem. Without this map
 * the save button said "see the messages above" while the message sat two
 * steps away, on a tab that was not open. This is the map that makes the
 * summary clickable.
 */
const FIELD_LOCATION: Record<string, { step: number; label: string }> = {
  titleEn: { step: 0, label: "Title · EN" },
  titleAr: { step: 0, label: "Title · AR" },
  categoryId: { step: 0, label: "Category" },
  saleType: { step: 2, label: "Sale type" },
  thumbnail: { step: 1, label: "Thumbnail" },
  offers: { step: 2, label: "Market handling" },
  varieties: { step: 3, label: "Variants" },
};

/**
 * The subset of this form's state that gets VALIDATED, flattened into the shape
 * the shared engine expects.
 *
 * Not the whole form: description, keywords, images and slug carry no rules, so
 * including them would be noise in a structure whose only job is to be checked.
 */
interface ProductValidationValues extends Record<string, unknown> {
  titleEn: string;
  titleAr: string;
  categoryId: string;
  /** Already reduced to "is at least one sale type ticked". */
  saleType: boolean;
  thumbnail: string;
  offers: ProductOfferForm[];
  varieties: VarietyGroupDraft[];
}

/**
 * A message says WHICH FIELD, WHERE, and WHAT IS WRONG WITH IT. Nothing else.
 *
 * No worked examples ("a price like 12.50"), no explanations of why the field
 * exists ("it names the product everywhere"), no suggested next actions. Those
 * read as help text bolted onto an error, and the owner's call is that they
 * bury the one fact the user came for. "Required" on its own is still not a
 * message — on a five-step wizard with three locale tabs it names neither the
 * field nor the step — so the field name and, for a per-market rule, the market
 * it failed on both stay.
 *
 * Built per call rather than declared once, because the market rules need the
 * country NAMES to say which market is wrong, and those arrive with the lookups.
 */
function buildProductSchema(
  marketName: (countryId: number) => string,
): FormSchema<ProductValidationValues> {
  return {
    titleEn: { label: "Title (English)", rules: [required()] },
    titleAr: { label: "Title (Arabic)", rules: [required()] },
    categoryId: { label: "Category", rules: [required()] },
    saleType: {
      label: "Sale type",
      // ck_products_sale_type refuses an untyped row, so this is the friendly
      // half of a rule the database enforces regardless.
      rules: [custom((v, { label }) => (v === true ? null : `${label} is required`))],
    },
    thumbnail: { label: "Thumbnail", rules: [required()] },
    offers: {
      label: "Market handling",
      rules: [
        custom((value) => {
          const offers = value as ProductOfferForm[];
          if (offers.length === 0) return "At least one market is required";
          for (const o of offers) {
            const where = marketName(o.countryId);

            /*
              PRICE IS REQUIRED ON DROP-SHIPPING ONLY — and this is the
              database's own rule, not a preference.

              `ck_sku_price` (migration 012) reads:
                  sale_type = 'wholesale'
                  OR owner_seller_id IS NOT NULL
                  OR trader_price IS NOT NULL

              i.e. a wholesale row is explicitly allowed to carry no price,
              because that number is negotiated with one merchant and is
              routinely not settled at the moment his stock is recorded. This
              rule used to demand a price on EVERY market and cited that same
              constraint while doing it — the citation was stale, written
              before 012 relaxed it, so a wholesale-only product could not be
              saved at all.

              The condition is read off the ROWS, not off `isDropshipping`: a
              market with no platform row has no price to require no matter
              what the flag says, and deriving it from the data means the flag
              and this check cannot drift apart.
            */
            const platformRows = o.skus.filter(
              (s) => !s.ownerSellerId && s.saleType !== "wholesale",
            );
            if (platformRows.length > 0) {
              if (!o.defaultTraderPrice) return `Price is required for ${where}`;
              if (!/^\d+(\.\d{1,2})?$/.test(o.defaultTraderPrice)) {
                return `Price for ${where} must be a number with at most 2 decimals`;
              }
            }
            if (o.skus.filter((s) => !s.ownerSellerId).length === 0) {
              return `${where} has no SKU`;
            }
            if (o.skus.some((s) => !s.ownerSellerId && s.stock < 0)) {
              return `Stock for ${where} cannot be negative`;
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

export function ProductForm({ productId }: { productId?: number }) {
  const router = useAppRouter();
  const user = useDashboardUser();
  const permissions = user?.permissions ?? [];
  const canManage = permissions.includes("products.manage");
  const canPublish = permissions.includes("products.publish");

  const [data, setData] = React.useState<ProductFormData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [step, setStep] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  /** Which write action the confirmation dialog is currently asking about. */
  const [confirming, setConfirming] = React.useState<"review" | "publish" | null>(null);
  const [draftRestored, setDraftRestored] = React.useState(false);

  // ── Fields ──
  const [title, setTitle] = React.useState({ ar: "", en: "", ru: "" });
  const [description, setDescription] = React.useState({ ar: "", en: "", ru: "" });
  const [slug, setSlug] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  /**
   * Sale type (012), as TWO booleans rather than one select.
   *
   * "Both" is a real and common answer — the same goods sold on the
   * marketplace and in bulk to a merchant — and it is the reason the database
   * carries two flags instead of an enum. A three-option select would have to
   * invent a "both" value that then has to be decoded everywhere; two
   * checkboxes say it directly and map 1:1 onto the columns.
   *
   * `isDropshipping` is also half the marketplace visibility gate (with
   * `status = accepted_admin`), which is why unticking it is a decision worth
   * making explicitly rather than a default nobody sees.
   */
  const [isDropshipping, setIsDropshipping] = React.useState(true);
  const [isWholesale, setIsWholesale] = React.useState(false);
  const [thumbnail, setThumbnail] = React.useState("");
  const [images, setImages] = React.useState<string[]>([]);
  const [groups, setGroups] = React.useState<VarietyGroupDraft[]>([]);
  const [offers, setOffers] = React.useState<ProductOfferForm[]>([]);
  const [keywords, setKeywords] = React.useState<string[]>([]);
  const [updatedAt, setUpdatedAt] = React.useState<string | undefined>();
  /** Set the moment the slug is typed in — auto-derivation stops for good. */
  const [slugTouched, setSlugTouched] = React.useState(false);

  const suggestedKeywordsRef = React.useRef(false);
  /** Blocks the autosave until the first load/restore has settled. */
  const hydratedRef = React.useRef(false);

  const draftKey = draftKeyFor(productId);

  const applyDraft = React.useCallback((d: ProductDraft): void => {
    setTitle(d.title);
    setDescription(d.description);
    setSlug(d.slug);
    setSlugTouched(d.slugTouched);
    setCategoryId(d.categoryId);
    setIsDropshipping(d.isDropshipping);
    setIsWholesale(d.isWholesale);
    setThumbnail(d.thumbnail);
    setImages(d.images);
    setGroups(d.groups);
    setOffers(d.offers);
    setKeywords(d.keywords);
    setStep(d.step);
  }, []);

  const load = React.useCallback(
    (ignoreDraft = false) => {
      // Nothing is set synchronously here: the effect that calls this runs on
      // every mount, and a setState in its body is a second render before the
      // first has painted.
      fetchProductForm(productId)
        .then((d) => {
          setLoadError(null);
          setData(d);
          const p = d.product;
          if (p) {
            setTitle({ ar: p.titleAr, en: p.titleEn, ru: p.titleRu });
            setDescription({
              ar: p.descriptionAr ?? "",
              en: p.descriptionEn ?? "",
              ru: p.descriptionRu ?? "",
            });
            setSlug(p.slug);
            // A saved product already has a slug somebody accepted; deriving
            // over it from the title would silently change a live URL.
            setSlugTouched(Boolean(p.slug));
            setCategoryId(p.categoryId ? String(p.categoryId) : "");
            setIsDropshipping(p.isDropshipping);
            setIsWholesale(p.isWholesale);
            setThumbnail(p.thumbnail ?? "");
            setImages(p.images);
            setGroups(parseVarieties(p.varieties));
            setOffers(p.offers.map((o) => hydrateOffer(o, d)));
            setKeywords(parseKeywords(p.keywords));
            setUpdatedAt(p.updatedAt);
          } else {
            // Create mode has no row to hydrate from, so a discarded draft
            // must fall back to these blanks explicitly — otherwise the
            // fields above just keep whatever was last typed in.
            setTitle({ ar: "", en: "", ru: "" });
            setDescription({ ar: "", en: "", ru: "" });
            setSlug("");
            setSlugTouched(false);
            setCategoryId("");
            setIsDropshipping(true);
            setIsWholesale(false);
            setThumbnail("");
            setImages([]);
            setGroups([]);
            setOffers([]);
            setKeywords([]);
            setUpdatedAt(undefined);
            setStep(0);
          }

          // THE DRAFT WINS ONLY IF IT IS NEWER. On create there is nothing to
          // compare against, so it always wins; on edit a draft older than the
          // row is somebody else's finished work and gets dropped rather than
          // replayed over it.
          const draft = ignoreDraft ? null : readDraft(draftKey);
          const fresher =
            draft !== null &&
            (!p?.updatedAt || Date.parse(draft.savedAt) > Date.parse(p.updatedAt));
          if (draft && fresher) {
            applyDraft(draft);
            setDraftRestored(true);
          } else if (draft) {
            clearDraft(draftKey);
          }
          hydratedRef.current = true;
        })
        .catch((e: unknown) => {
          hydratedRef.current = true;
          setLoadError(e instanceof Error ? e.message : "Could not load the form.");
        });
    },
    [productId, draftKey, applyDraft],
  );

  React.useEffect(() => {
    load();
  }, [load]);

  // ── Local draft, on disk, never on the wire ──
  //
  // Debounced so a burst of keystrokes is one write, and gated on
  // `hydratedRef` so the empty initial state can never overwrite the very
  // draft we are about to restore.
  React.useEffect(() => {
    if (!hydratedRef.current) return;
    const id = window.setTimeout(() => {
      writeDraft(draftKey, {
        v: DRAFT_VERSION,
        savedAt: new Date().toISOString(),
        step,
        title,
        description,
        slug,
        slugTouched,
        categoryId,
        isDropshipping,
        isWholesale,
        thumbnail,
        images,
        groups,
        offers,
        keywords,
      });
    }, 400);
    return () => window.clearTimeout(id);
  }, [
    draftKey,
    step,
    title,
    description,
    slug,
    slugTouched,
    categoryId,
    isDropshipping,
    isWholesale,
    thumbnail,
    images,
    groups,
    offers,
    keywords,
  ]);

  const discardDraft = (): void => {
    clearDraft(draftKey);
    setDraftRestored(false);
    hydratedRef.current = false;
    load(true);
  };

  /** Typing a title derives the slug — until somebody edits the slug by hand. */
  const changeTitle = (v: { ar: string; en: string; ru: string }): void => {
    setTitle(v);
    if (!slugTouched) setSlug(slugify(v.en));
  };

  const changeSlug = (v: string): void => {
    setSlugTouched(true);
    setSlug(v);
  };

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

  /** Edits one derived SKU row (step 4's grid — code and stock only). */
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
                // Platform (dropshipping) rows only — a wholesale row can
                // share the same `varietyKey` (same combination, different
                // merchant), and this is the drop-shipping card's editor.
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
   * Give a merchant wholesale rows for every combination of one market.
   *
   * The SAME action as on the Markets & SKUs page, deliberately — a product
   * created with a merchant and a product given one afterwards must produce
   * identical rows, and two implementations of that is how they stop doing so.
   *
   * `code`/`traderPrice`/`stock` are only ever set for a no-variant product —
   * see `AddWholesaleRow` in OfferEditor.tsx, the one row where all three are
   * typed in the same line as the merchant — and only land on the one
   * combination ("") such a product has.
   */
  const addMerchant = (
    countryId: number,
    merchantId: string,
    code?: string,
    traderPrice?: string,
    stock?: number,
  ): void => {
    if (!data) return;
    const keys = combinations(groups);
    setOffers((prev) => {
      // A Services SKU can name a country with no Drop-shipping market yet —
      // mint the shared container the same way `addMarket` does, then attach.
      const withCountry = prev.some((o) => o.countryId === countryId)
        ? prev
        : [...prev, makeOfferDraft(countryId, data, title.en, prev.length)];
      return withCountry.map((o) => {
        if (o.countryId !== countryId) return o;
        if (o.skus.some((s) => s.saleType === "wholesale" && s.merchantId === merchantId)) {
          return o;
        }
        const rows = keys.map((key) => {
          const single = key === "";
          const units = single ? Math.max(0, stock ?? 0) : 0;
          return {
            varietyKey: key,
            // Every row gets a code, including the per-combination ones the
            // Add line never asks for — a wholesale SKU with a blank code is
            // a row the user cannot identify on the screen he just created it
            // on. Same source `reconcileSkus` uses, so the two agree.
            code: (single ? code : undefined) ?? o.baseSku,
            traderPrice: single ? traderPrice : undefined,
            stock: units,
            virtualStock: units,
            shippingLaneId: o.laneId,
            active: true,
            saleType: "wholesale" as const,
            merchantId,
          };
        });
        return { ...o, skus: [...o.skus, ...rows] };
      });
    });
  };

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

  /** Edits one SKU's code, addressed by (market, combination, merchant). */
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
   * The flat wholesale row's code/price/stock in one call — the row-level
   * sibling of `patchSkuCode`, for the ONE row `OfferEditor` edits inline
   * (Country/Merchant/SKU/Price/Stock, all in one line). A wholesale row's
   * price is its own now, not a forced mirror of the market's — see
   * `buildPayload`'s SKU mapping, which prefers this over `defaultTraderPrice`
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

  // ── Keyword auto-suggestion ──
  //
  // Only for a brand-new product, only the first time the Review step is
  // reached, and only if nothing has been typed into the field yet — a
  // returning edit must never silently overwrite what someone already chose.
  const maybeSuggestKeywords = (nextStep: number): void => {
    if (nextStep !== LAST_STEP) return;
    if (productId) return;
    if (suggestedKeywordsRef.current) return;
    if (keywords.length > 0) return;
    suggestedKeywordsRef.current = true;

    const categoryLabel =
      data?.categories.find((c) => String(c.id) === categoryId)?.label ?? "";
    const descWords = stripHtml(description.en).trim().split(/\s+/).filter(Boolean).slice(0, 15);
    const titleWords = title.en.trim().split(/\s+/).filter(Boolean);
    const categoryWords = categoryLabel.trim().split(/\s+/).filter(Boolean);

    const suggested = Array.from(
      new Set(
        [...titleWords, ...categoryWords, ...descWords]
          .map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, ""))
          .filter((w) => w.length > 1),
      ),
    ).slice(0, 10);

    if (suggested.length > 0) setKeywords(suggested);
  };

  const goNext = (): void => {
    const next = step + 1;
    maybeSuggestKeywords(next);
    setStep(next);
  };

  // ── Validation ──
  //
  // Runs against the WHOLE form, not the visible step: a wizard that validates
  // per step lets you reach Review with an empty step 1 and discover it from a
  // server error.
  //
  // This form does NOT use `useEntityForm`, and that is deliberate: its values
  // live across twenty pieces of state tied to a wizard, a restorable disk
  // draft and two nested editors, which the hook does not own. It uses the
  // hook's ENGINE instead — the same rules, the same wording, the same toast
  // and the same red outline — by assembling a values object and running the
  // shared `validateValues`. Nothing about the user-facing behaviour differs.
  const validationValues = (): ProductValidationValues => ({
    titleEn: title.en,
    titleAr: title.ar,
    // RU is deliberately absent: it falls back to the English title (see
    // buildPayload). The column is NOT NULL, so a value is still sent — it is
    // just not a value the user has to type.
    categoryId,
    saleType: isDropshipping || isWholesale,
    thumbnail,
    offers,
    varieties: groups,
  });

  const validate = (): FormFailure[] =>
    validateValues(
      buildProductSchema(
        (id) => data?.countries.find((c) => c.id === id)?.name ?? `market #${id}`,
      ),
      validationValues(),
    );

  const buildPayload = () => ({
    ...(productId ? { id: productId, updatedAt } : {}),
    titleAr: title.ar.trim(),
    titleEn: title.en.trim(),
    // RUSSIAN FALLS BACK TO ENGLISH, here and nowhere else.
    //
    // `title_ru` is NOT NULL, so something must be sent — but requiring a human
    // to type it is a different decision from requiring the column to be
    // filled. A Russian title typed by hand wins; an empty one stores the
    // English text, which is what a visitor on the RU storefront would rather
    // read than a blank card. Applied at the payload boundary so the field, the
    // draft and the preview all keep showing the empty box the user left.
    titleRu: title.ru.trim() || title.en.trim(),
    slug: slug.trim() || undefined,
    descriptionAr: description.ar.trim() || undefined,
    descriptionEn: description.en.trim() || undefined,
    descriptionRu: description.ru.trim() || description.en.trim() || undefined,
    varieties: serializeVarieties(groups),
    categoryId: categoryId ? Number(categoryId) : undefined,
    thumbnail: thumbnail.trim() || undefined,
    images,
    keywords: serializeKeywords(keywords),
    // No UI for either. The columns are NOT NULL and the input type requires
    // them, so they are pinned here rather than offered as a question nobody
    // in operations should be answering.
    // No UI for availability: the column is NOT NULL and the input requires
    // it, and "in stock" is answered by the SKU rows, not by a checkbox here.
    availability: true,
    isDropshipping,
    isWholesale,
    offers: offers.map((o) => ({
      id: o.id,
      countryId: o.countryId,
      shipsFromCountryId: o.shipsFromCountryId,
      defaultTraderPrice: o.defaultTraderPrice || undefined,
      compareAtPrice: o.compareAtPrice || undefined,
      active: true,
      sortOrder: o.sortOrder,
      // A seller's private share is his record of goods held. It is never
      // sent from this form, so it can never be repriced or zeroed by an
      // admin editing the product around it.
      skus: o.skus
        .filter((s) => !s.ownerSellerId)
        .map((s) => ({
          id: s.id,
          code: s.code,
          varietyKey: s.varietyKey,
          // A wholesale row's OWN price wins when it has one — set from the
          // Wholesale card's own Price field, not the market's. Falls back to
          // the market price for dropshipping rows (which always carry one
          // via `reconcileSkus`) and for wholesale rows that never got a
          // price of their own.
          traderPrice: s.traderPrice ?? o.defaultTraderPrice,
          stock: s.stock,
          // The storefront reads virtualStock and treats 0 as out of stock.
          virtualStock: s.stock,
          shippingLaneId: o.laneId,
          active: true,
          // Carried from the row, never defaulted here: the server matches an
          // existing SKU on (saleType, merchant, varietyKey), so a wrong type
          // does not fail — it silently updates a DIFFERENT row.
          saleType: s.saleType,
          merchantId: s.saleType === "wholesale" ? s.merchantId : undefined,
        })),
    })),
  });

  /** Shared post-save navigation for BOTH "Send to review" and "Publish". */
  const afterSave = (id: number): void => {
    // The database now holds this, so the disk copy has nothing left to
    // protect — and keeping it would resurrect pre-save values on the next
    // visit.
    clearDraft(draftKey);
    // On create the form is about to become `/products/<id>/edit`, whose key is
    // a different one — clear it too so a stale draft from an earlier edit of
    // this product cannot resurrect itself over what was just saved.
    clearDraft(draftKeyFor(id));
    setDraftRestored(false);
    if (!productId) {
      // Straight to the edit route: the product now has an id, an approval
      // panel and a URL worth keeping. Leaving the user on /create would show
      // a form that would create a SECOND product on the next save.
      router.replace(`/products/${id}/edit`);
      return;
    }
    setSaved(true);
    // Re-read rather than trust local state: the server derived the slug,
    // generated SKU codes and recomputed the rollups, and the next save needs
    // the fresh `updatedAt` or it will be refused as a stale edit.
    load(true);
    setBusy(false);
  };

  /**
   * Shared failure handling for both write actions: show the problems, and
   * MOVE to the first step that has one. Reporting an error on a step the user
   * is not looking at is the same as not reporting it.
   */
  const reportInvalid = (found: FormFailure[]): void => {
    setFieldErrors(failuresToErrors(found));
    // The toast names the first problem; this moves the wizard to the step it
    // is on. Reporting an error on a step the user is not looking at is the
    // same as not reporting it — and `reportValidation` defers the focus by a
    // frame precisely so the step below has rendered before it lands.
    reportValidation(found, {
      onBeforeFocus: (failures) => {
        const steps = failures
          .map((f) => FIELD_LOCATION[f.field]?.step)
          .filter((s): s is number => s !== undefined);
        if (steps.length > 0) setStep(Math.min(...steps));
      },
    });
  };

  const submit = async (): Promise<void> => {
    setConfirming(null);
    const found = validate();
    if (found.length > 0) {
      reportInvalid(found);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const id = await saveProduct(buildPayload());
      notify.success("Product saved");
      afterSave(id);
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
      setBusy(false);
    }
  };

  /**
   * Save, then walk straight through the approval gates to `accepted_admin`
   * in one action — the same two-step "persist, then move status" shape as
   * `StatusPanel`, just chained instead of two separate clicks. A save that
   * fails leaves status untouched; a publish that fails after a successful
   * save leaves the product exactly where "Send to review" would have.
   */
  const publish = async (): Promise<void> => {
    setConfirming(null);
    const found = validate();
    if (found.length > 0) {
      reportInvalid(found);
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      const id = await saveProduct(buildPayload());
      await publishProduct(id);
      notify.success("Product published");
      afterSave(id);
    } catch (err) {
      const { message, reference } = friendlyMessage(err);
      notify.error(message, { reference: reference ?? undefined });
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] p-8 text-center">
        <p className="text-sm text-danger">{loadError}</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => load()}>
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

  const lookups = data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {productId ? title.en || `Product #${productId}` : "Add product"}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--text-body)]">
            {data.product ? data.product.statusLabel : "New — starts at moderator approval"}
          </p>
        </div>
        <Link href="/products">
          <Button size="sm" variant="outline">
            ← Products
          </Button>
        </Link>
      </div>

      {productId && <StatusPanel productId={productId} onMoved={() => load(true)} />}

      {draftRestored && (
        <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2 text-xs">
          <span className="font-medium">Restored unsaved draft.</span>
          <span className="text-[var(--text-body)]">
            Nothing has been saved to the database yet.
          </span>
          <div className="ms-auto flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={discardDraft}>
              Discard draft
            </Button>
            <button
              type="button"
              aria-label="Dismiss"
              onClick={() => setDraftRestored(false)}
              className="rounded p-1 text-[var(--text-body)] hover:bg-[var(--surface)]"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <Stepper steps={STEPS} current={step} className="mb-5" onStepClick={setStep} />

        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <LocalizedField
              label="Title"
              required
              autoFocus
              // RU is not asked for: an empty Russian title is saved as the
              // English one, so the tab says so instead of failing at save.
              optionalLocales={["ru"]}
              value={title}
              onChange={changeTitle}
              maxLength={255}
              names={{ en: "titleEn", ar: "titleAr", ru: "titleRu" }}
              errors={{
                ar: fieldErrors.titleAr,
                en: fieldErrors.titleEn,
                ru: fieldErrors.titleRu,
              }}
            />
            <RichTextField label="Description" value={description} onChange={setDescription} />
            <SearchSelectField
              label="Category"
              required
              wide
              name="categoryId"
              value={categoryId}
              onChange={setCategoryId}
              error={fieldErrors.categoryId}
              placeholder="Search categories…"
              options={lookups.categories.map((c) => ({
                value: String(c.id),
                label: c.label,
              }))}
            />
          </div>
        )}

        {step === 1 && (
          // Thumbnail and Gallery share one row; each drops to its own row
          // when the panel is too narrow to hold both dropzones side by side.
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <MediaInput
              label="Thumbnail"
              required
              name="thumbnail"
              value={thumbnail}
              onChange={setThumbnail}
              error={fieldErrors.thumbnail}
              folder="products"
            />
            <MediaListInput
              label="Gallery"
              value={images}
              onChange={setImages}
              folder="products"
            />
          </div>
        )}

        {step === 2 && (
          <>
            {/* The whole editor is the "field": a market problem can be a
                missing price on the third country, so the anchor has to be
                the block, and the toast carries the specifics. The sale-type
                toggle lives inside it now too — it gates the two cards below,
                so it sits with the control ("Add market") that populates
                them instead of a step away on Basic Info. */}
            <div
              data-field="offers"
              className={
                fieldErrors.offers || fieldErrors.saleType
                  ? "rounded-[var(--radius-md)] ring-2 ring-danger/35"
                  : undefined
              }
            >
              <OfferEditor
                offers={offers}
                onChange={setOffers}
                lookups={lookups}
                groups={groups}
                titleEn={title.en}
                isDropshipping={isDropshipping}
                isWholesale={isWholesale}
                onSaleTypeChange={({ isDropshipping: d, isWholesale: w }) => {
                  setIsDropshipping(d);
                  setIsWholesale(w);
                }}
                onAddMerchant={addMerchant}
                onRemoveMerchant={removeMerchant}
                onWholesalePatch={patchWholesaleSku}
              />
            </div>
            {(fieldErrors.offers || fieldErrors.saleType) && (
              <p role="alert" className="sr-only">
                {fieldErrors.offers || fieldErrors.saleType}
              </p>
            )}
          </>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-5">
            <p className="text-xs text-[var(--text-body)]">
              Optional — a product with no option groups sells as a single SKU
              per market. Skip this step if it does not need variants.
            </p>

            <MarketSummary offers={offers} lookups={lookups} />

            <div
              data-field="varieties"
              className={
                fieldErrors.varieties
                  ? "rounded-[var(--radius-md)] ring-2 ring-danger/35"
                  : undefined
              }
            >
              <VarietyEditor groups={groups} onChange={changeGroups} />
            </div>

            {/*
              THE SAME TWO CARDS AS STEP 2's toolbar, now showing the matrix
              they were missing: one scenario row per market × combination
              (and × merchant for wholesale) instead of the flat rows above.
              `SkuWorkspace` is the SAME component the Markets & SKUs edit page
              uses — a merchant added here and one added after the product
              exists must produce identical rows, and two implementations is
              exactly how that stops being true.
            */}
            <SkuWorkspace
              offers={offers}
              groups={groups}
              lookups={lookups}
              productId={productId}
              isDropshipping={isDropshipping}
              isWholesale={isWholesale}
              onCodeChange={patchSkuCode}
              onPatchSku={patchSku}
            />

            {fieldErrors.varieties && (
              <p role="alert" className="sr-only">
                {fieldErrors.varieties}
              </p>
            )}
          </div>
        )}

        {step === 4 && (
          <Review
            title={title.en}
            slug={slug}
            onSlugChange={changeSlug}
            keywords={keywords}
            onKeywordsChange={setKeywords}
            offers={offers}
            data={lookups}
            groupCount={groups.length}
            combinationCount={combinations(groups).length}
            preview={{
              title: title.en,
              categoryName: lookups.categories.find((c) => String(c.id) === categoryId)
                ?.label,
              thumbnail,
              images,
              description: description.en,
              groups,
              // Flattened HERE rather than inside the preview: the wizard's offer
              // shape is a form concern (base price, discount percent, lane id),
              // and the preview must only ever see what the storefront would.
              offers: offers.map((o) => {
                const country = lookups.countries.find((c) => c.id === o.countryId);
                const delivery = Number(o.deliveryFeeOverride ?? "");
                const callcenter = Number(o.callcenterFeeOverride ?? "");
                // Same rule as `catalog.product.service`: the pair overrides the
                // country fee only when BOTH are set. One override alone is not a
                // fulfillment fee, so the preview says "country default" instead
                // of inventing half of one.
                const feeKnown =
                  Number.isFinite(delivery) &&
                  Number.isFinite(callcenter) &&
                  Boolean(o.deliveryFeeOverride) &&
                  Boolean(o.callcenterFeeOverride);
                return {
                  countryCode: country?.code ?? String(o.countryId),
                  countryName: country?.name ?? String(o.countryId),
                  currencyCode: country?.currencyCode ?? "",
                  currencySymbol: country?.currencySymbol,
                  fulfillmentFee: feeKnown
                    ? (delivery + callcenter).toFixed(2)
                    : undefined,
                  minBp: o.markupMinBp ?? 22000,
                  maxBp: o.markupMaxBp ?? 27000,
                  laneLabel: lookups.lanes.find((l) => l.id === o.laneId)?.label,
                  shipsFromCode: lookups.countries.find(
                    (c) => c.id === o.shipsFromCountryId,
                  )?.code,
                  skus: o.skus
                    .filter((s) => !s.ownerSellerId)
                    .map((s) => ({
                      varietyKey: s.varietyKey,
                      code: s.code,
                      price: s.traderPrice ?? o.defaultTraderPrice,
                      compareAtPrice: o.compareAtPrice,
                      stock: s.stock,
                    })),
                };
              }),
            }}
          />
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4">
          <Button
            size="sm"
            variant="outline"
            disabled={step === 0}
            onClick={() => setStep((s) => s - 1)}
          >
            ← Back
          </Button>
          <div className="flex items-center gap-2">
            {saved && (
              <span className="text-xs font-semibold text-success">Saved</span>
            )}
            {step < LAST_STEP && (
              <Button size="sm" variant="outline" onClick={goNext}>
                Next →
              </Button>
            )}
            {/*
              The two write actions belong to the LAST step and nowhere else —
              they save the whole tree, and a "Publish" button on step 1 invites
              someone to publish a product they have not finished describing.

              Hidden, not merely disabled, per the same rule `StatusPanel`
              follows: offering an action the server will 403 is the same defect
              as no check at all, only discovered later and more confusingly.
            */}
            {step === LAST_STEP && canManage && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setConfirming("review")}
              >
                {busy && <Spinner />}
                Send to Review
              </Button>
            )}
            {step === LAST_STEP && canPublish && canManage && (
              <Button size="sm" disabled={busy} onClick={() => setConfirming("publish")}>
                {busy && <Spinner />}
                Publish
              </Button>
            )}
          </div>
        </div>

        {/*
          Both write actions are confirmed before they run. "Publish" walks a
          product past three approval gates in one click and "Send to review"
          hands it to other people's queues — neither is a keystroke away from
          being undone, so each states what it is about to do first.
        */}
        <Modal
          open={confirming !== null}
          onClose={() => setConfirming(null)}
          busy={busy}
          size="sm"
          title={confirming === "publish" ? "Publish this product?" : "Send for review?"}
          description={
            confirming === "publish"
              ? "It saves, then walks straight to accepted_admin and becomes visible on the marketplace."
              : "It saves and enters the approval gates. Only accepted_admin is visible on the marketplace."
          }
          footer={
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setConfirming(null)}
              >
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void (confirming === "publish" ? publish() : submit())
                }
              >
                {busy && <Spinner />}
                {confirming === "publish" ? "Publish" : "Send to Review"}
              </Button>
            </>
          }
        >
          <p className="text-sm text-[var(--text-body)]">
            {confirming === "publish"
              ? "Everything on all five steps is written to the database and the product goes live."
              : "Everything on all five steps is written to the database. Visibility does not change until a reviewer accepts it."}
          </p>
        </Modal>

        {/*
          There is no error banner here, and that is the point.

          This form used to end with a red block listing every problem with a
          "go to step" link per row — a fifth distinct error surface in an app
          that already had four. What it was really buying was NAVIGATION: on a
          five-step wizard the offending field is usually on a step you are not
          looking at.

          `reportInvalid` buys the same thing without the surface: it switches
          to the earliest failing step, scrolls the control into view and
          focuses it, while the toast says which field and why and the control
          itself is outlined red. The user is taken to the problem instead of
          being handed a directory of problems.
        */}
      </div>
    </div>
  );
}

// ── Steps that are too small for their own file ──────────────────────────────

/**
 * Rebuilds the client-only market fields from the SKU rows the server sent.
 *
 * Step 3 asks for the code, the price, the stock and the lane ONCE per market
 * and derives the rows from them; on the way back in there are only rows, so
 * the template is read off the first non-seller one.
 */
function hydrateOffer(offer: ProductOfferForm, data: ProductFormData): ProductOfferForm {
  const first = offer.skus.find((s) => !s.ownerSellerId);
  const lane =
    data.lanes.find((l) => l.id === first?.shippingLaneId) ??
    pickLane(data.lanes, offer.countryId);
  return {
    ...offer,
    baseSku: first?.code ?? "",
    baseStock: first?.stock ?? 0,
    laneId: lane?.id,
    ...hydratePricing(offer),
  };
}

/** Step 4's read-only recap of what step 3 produced. */
function MarketSummary({
  offers,
  lookups,
}: {
  offers: ProductOfferForm[];
  lookups: ProductFormData;
}) {
  if (offers.length === 0) {
    return (
      <p className="rounded-[var(--radius-md)] border border-dashed border-[var(--border)] px-3 py-6 text-center text-xs text-[var(--text-body)]">
        No markets yet — add one on the previous step.
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {offers.map((o) => {
        const country = lookups.countries.find((c) => c.id === o.countryId);
        const lane = lookups.lanes.find((l) => l.id === o.laneId);
        return (
          <li
            key={o.countryId}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2 text-sm"
          >
            <span className="font-medium">{country?.name ?? o.countryId}</span>
            <span className="text-xs text-[var(--text-body)]">{lane?.label ?? "—"}</span>
            <span className="font-mono text-xs text-[var(--text-body)]">
              {o.baseSku || "—"}
            </span>
            <span className="text-xs text-[var(--text-body)]">
              {o.defaultTraderPrice ?? "—"} {country?.currencyCode}
            </span>
            <span className="text-xs text-[var(--text-body)]">
              {o.baseStock ?? 0} in stock
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Review({
  title,
  slug,
  onSlugChange,
  keywords,
  onKeywordsChange,
  offers,
  data,
  groupCount,
  combinationCount,
  preview,
}: {
  title: string;
  slug: string;
  onSlugChange: (v: string) => void;
  keywords: string[];
  onKeywordsChange: (v: string[]) => void;
  offers: ProductOfferForm[];
  data: ProductFormData;
  groupCount: number;
  combinationCount: number;
  preview: React.ComponentProps<typeof DevicePreview>;
}) {
  const skuTotal = offers.reduce(
    (n, o) => n + o.skus.filter((s) => !s.ownerSellerId).length,
    0,
  );

  /**
   * TWO SIDES, NOT TWO ROWS. The fields and the preview are read TOGETHER —
   * you type a slug and look at the page it produces — so stacking the
   * simulation under the form put the two halves of one decision a scroll apart.
   *
   * The split is `flex-wrap` on declared bases (320px of fields, 460px of
   * scene), not a breakpoint: it is the SPACE THIS PANEL HAS that decides,
   * which stays correct when the dashboard sidebar collapses. Below
   * 320+24+460 = 804px they stack — under that the scene would be too small to
   * read AND the fields too narrow to fill, so a row helps neither.
   *
   * The preview is sticky while it is a column — it is the reference you check
   * each edit against, and a reference that scrolls away is a screenshot.
   */
  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Slug"
          value={slug}
          onChange={onSlugChange}
          hint="Blank derives it from the English title"
          maxLength={200}
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
            Keywords
          </span>
          <KeywordsSelect value={keywords} onChange={onKeywordsChange} />
        </div>
      </div>

      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <Row label="Title" value={title || "—"} />
        <Row label="Option groups" value={`${groupCount} (${combinationCount} combinations)`} />
        <Row label="Markets" value={String(offers.length)} />
        <Row label="Platform SKUs" value={String(skuTotal)} />
      </dl>

      <ul className="flex flex-col gap-1.5 text-sm">
        {offers.map((o) => {
          const c = data.countries.find((x) => x.id === o.countryId);
          const own = o.skus.filter((s) => !s.ownerSellerId);
          const units = own.reduce((n, s) => n + s.stock, 0);
          return (
            <li
              key={o.countryId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2"
            >
              <span className="font-medium">{c?.name ?? o.countryId}</span>
              <span className="text-xs text-[var(--text-body)]">
                {own.length} SKU{own.length === 1 ? "" : "s"} · {units} units ·{" "}
                {c?.currencyCode}
              </span>
            </li>
          );
        })}
      </ul>
      </div>

      <div className="min-w-0 flex-[1_1_460px] lg:sticky lg:top-4">
        <DevicePreview {...preview} />
      </div>
    </div>
  );
}

/**
 * The keywords field, themed exactly like `components/ui/Select`.
 *
 * react-select ships light-mode colours of its own; left unstyled it renders
 * near-white chips on the dark surface. `unstyled` + the SAME classNames map as
 * the shared Select (plus the multi-value entries that control has no need
 * for) is what makes it legible in both themes, because both then read the same
 * CSS variables.
 */
function KeywordsSelect({
  value,
  onChange,
}: {
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const id = React.useId();

  return (
    <CreatableSelect
      isMulti
      instanceId={id}
      unstyled
      // No `menuPortalTarget` here, unlike the shared Select: that one has to
      // escape modals and overflow-hidden table cells. This field sits in the
      // wizard card, which clips nothing — and portalling would mean a
      // mounted-flag effect for the SSR pass, i.e. state churn for no gain.
      menuPosition="absolute"
      value={value.map((k) => ({ value: k, label: k }))}
      onChange={(selected) => onChange(selected.map((s) => s.value))}
      placeholder="Type a keyword and press enter…"
      classNames={{
        control: ({ isFocused }) =>
          cn(
            "min-h-11 rounded-[var(--radius-md)] border bg-[var(--surface)] px-2 text-sm text-[var(--text)] transition-colors",
            isFocused
              ? "border-primary-500 ring-2 ring-[var(--ring)]/30"
              : "border-[var(--border)]",
          ),
        valueContainer: () => "px-1.5 gap-1 py-1",
        placeholder: () => "text-[var(--text-muted)]",
        input: () => "text-[var(--text)]",
        indicatorsContainer: () => "text-[var(--text-muted)]",
        indicatorSeparator: () => "bg-[var(--border)]",
        dropdownIndicator: () => "px-1.5",
        clearIndicator: () => "px-1.5",
        multiValue: () =>
          "rounded-[var(--radius-xs)] border border-[var(--border)] bg-[var(--surface-muted)] overflow-hidden",
        multiValueLabel: () => "px-2 py-0.5 text-xs text-[var(--text)]",
        multiValueRemove: () =>
          "px-1.5 text-[var(--text-muted)] hover:bg-danger/15 hover:text-danger",
        menu: () =>
          "mt-1.5 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-lg",
        menuList: () => "p-1 max-h-64",
        option: ({ isFocused, isSelected }) =>
          cn(
            "cursor-pointer rounded-[var(--radius-xs)] px-3 py-2 text-sm",
            isSelected
              ? "bg-primary-600 text-white"
              : isFocused
                ? "bg-[var(--surface-muted)] text-[var(--text)]"
                : "text-[var(--text)]",
          ),
        noOptionsMessage: () => "px-3 py-2 text-sm text-[var(--text-muted)]",
      }}
    />
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--surface-muted)]/60 px-3 py-2">
      <dt className="text-xs font-semibold uppercase tracking-wide text-[var(--text-body)]">
        {label}
      </dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

// ── slug ─────────────────────────────────────────────────────────────────────

/** "Wireless  Ear-Buds!" → "wireless-ear-buds". */
function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ── keywords ⇄ JSON ──────────────────────────────────────────────────────────

function parseKeywords(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((k): k is string => typeof k === "string" && k.trim() !== "");
  } catch {
    return [];
  }
}

function serializeKeywords(keywords: string[]): string | undefined {
  const clean = Array.from(new Set(keywords.map((k) => k.trim()).filter((k) => k !== "")));
  return clean.length === 0 ? undefined : JSON.stringify(clean);
}

/** Rich-text HTML → plain text, for keyword suggestion only (not sanitisation). */
function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, " ");
}
