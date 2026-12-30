"use client";

import * as React from "react";
import Link from "next/link";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { Button } from "@/components/ui/Button";
import { Stepper } from "@/components/ui/Stepper";
import { Modal, Spinner } from "@/components/ui/Modal";
import {
  fieldClass,
  LocalizedField,
  SearchSelectField,
  TextField,
} from "@/components/form/Field";
import { KeywordsSelect } from "@/components/form/KeywordsSelect";
import {
  custom,
  failuresToErrors,
  reportValidation,
  required,
  validateValues,
  type FormFailure,
  type FormSchema,
} from "@/lib/form";
import { notify, popup } from "@/lib/notify";
import { friendlyMessage } from "@/lib/useResource";
import { RichTextField } from "@/components/form/RichTextField";
import { MediaInput, MediaListInput } from "@/components/form/MediaInput";
import { VarietyEditor } from "./VarietyEditor";
import {
  dropEmptyMarkets,
  Cell,
  hydratePricing,
  makeOfferDraft,
  OfferEditor,
  ownerCodeFor,
  pickLane,
  reconcileSkus,
} from "./OfferEditor";
import { Select, type SelectOption } from "@/components/ui/Select";
import { StatusPanel } from "./StatusPanel";
import { fetchProductDuplicates, type ProductDuplicate } from "@/lib/api/admin-mutations";
import { DevicePreview } from "./DevicePreview";
import {
  fetchProductForm,
  saveProduct,
  publishProduct,
  type ProductFormData,
  type ProductOfferForm,
  type ProductSkuForm,
} from "@/lib/api/products";
import {
  combinations,
  isApplied,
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
import { PRODUCT_BADGES } from "@/lib/product-badges";
import { fetchOrderMarketers } from "@/lib/api/orders";
import { generateSkuCode, generateVariantSkuCode } from "@/lib/sku-generator";

/**
 * Create and edit a product — ONE component for both.
 *
 * Two forms would be two places to add a field and one place to forget it. The
 * only difference between the modes is what the loader returns and whether the
 * approval panel has a product to talk about, which is a prop, not a file.
 *
 * WHAT EACH STEP HOLDS is a closed list, not a suggestion:
 *   1. title, description, category, badge
 *   2. thumbnail, media gallery
 *   3. per market: country, shipping profile, SKU, price, stock, −15%
 *   4. the option properties and the combination × market SKU grid
 *   5. slug, keywords, preview
 * Anything not on that list is not on the screen. `code`,
 * the sale-type flags, `sortOrder`, `details`, `video`, `availability`, the markup
 * band and the fee overrides were all removed — the server has defaults for
 * every one of them, so the payload simply omits the keys.
 *
 * `badge` picks from the fixed `PRODUCT_BADGES` list (a curated VARCHAR, not an
 * enum) and rides the same `products.manage` save as the rest of Basic Info —
 * no separate control or permission. It is hydrated and sent back verbatim, so
 * a save that does not touch it round-trips the stored value rather than
 * clearing it.
 *
 * WHAT THIS FORM CANNOT DO: set `status` by editing. Visibility moves only
 * through the approval workflow (the panel below) or the "Publish" action on
 * the last step — both permission-gated server-side, and both hidden here when
 * the signed-in user holds neither permission, so this component never offers a
 * button the server will refuse.
 */

const STAFF_STEPS = [
  { label: "Basic Info" },
  { label: "Thumbnail & Media" },
  { label: "Market Handling" },
  { label: "Variants" },
  { label: "Review & Publish" },
];

/**
 * A MERCHANT sees four steps, not five. He submits one Services SKU under his
 * own name (the server forces that shape regardless) — there is no sale-type to
 * pick and no option/variety matrix to build, so the "Variants" step is not
 * just hidden, it does not exist for him. Kept as a separate array rather than
 * a `.filter()` so the step a message points at is a constant per mode, not a
 * number that shifts when the list is rebuilt.
 */
const MERCHANT_STEPS = [
  { label: "Basic Info" },
  { label: "Thumbnail & Media" },
  { label: "Markets" },
  { label: "Review & Submit" },
];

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
            // A value never added with ✓ is a draft: no SKUs, not saved, never invalid.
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

export function ProductForm({ productId }: { productId?: number }) {
  const router = useAppRouter();
  const user = useDashboardUser();
  const permissions = user?.permissions ?? [];
  const canManage = permissions.includes("products.manage");
  const canPublish = permissions.includes("products.publish");
  // MERCHANT MODE — a merchant reaches this same form through `products.request`
  // (not `products.manage`). He can only send to review, never publish; his
  // product is Wholesale (his own stock), never Drop-shipping; and the server
  // (`AdminProductService.save`) re-forces wholesale / his merchant id / no
  // stock / back-to-first-gate regardless of what this form sends. The UI
  // below just keeps him from meeting controls that would 403 or confuse.
  const merchantMode = !canManage && permissions.includes("products.request");
  const canSubmitReview = canManage || merchantMode;

  // The merchant's wizard is one step shorter (no Variants). Every "which step
  // is this?" below reads these, never a literal, so the two layouts stay in
  // sync from one place.
  const STEPS = merchantMode ? MERCHANT_STEPS : STAFF_STEPS;
  const LAST_STEP = STEPS.length - 1;
  /** Staff-only. -1 in merchant mode so `step === VARIANTS_STEP` is never true. */
  const VARIANTS_STEP = merchantMode ? -1 : 3;
  const REVIEW_STEP = LAST_STEP;

  const [data, setData] = React.useState<ProductFormData | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [step, setStep] = React.useState(0);
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  /** Which write action the confirmation dialog is currently asking about. */
  const [confirming, setConfirming] = React.useState<"review" | "publish" | null>(null);
  const [draftRestored, setDraftRestored] = React.useState(false);
  /** Similar-titled products found by the pre-submit check (warning only). */
  const [duplicates, setDuplicates] = React.useState<ProductDuplicate[]>([]);
  const [checkingDup, setCheckingDup] = React.useState(false);

  // ── Fields ──
  const [title, setTitle] = React.useState({ ar: "", en: "", ru: "" });
  const [description, setDescription] = React.useState({ ar: "", en: "", ru: "" });
  const [slug, setSlug] = React.useState("");
  const [categoryId, setCategoryId] = React.useState("");
  /** `products.badge` — one of `PRODUCT_BADGES` by value, or "" for none. */
  const [badge, setBadge] = React.useState("");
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
  /** Trader IDs assigned to this product. Governs which traders appear in the SKU picker. */
  const [traderIds, setTraderIds] = React.useState<number[]>([]);
  /**
   * The one trader whose code a generated SKU carries — the first assigned
   * on step 1. Traders are picked ONCE, there, never per SKU; a product with
   * more than one assigned trader still generates against the first.
   */
  const traderCode = data?.traders.find((tr) => traderIds.includes(tr.id))?.code;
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
    setBadge(d.badge ?? "");
    setIsDropshipping(d.isDropshipping);
    setIsWholesale(d.isWholesale);
    setThumbnail(d.thumbnail);
    setImages(d.images);
    setGroups(d.groups);
    setOffers(d.offers);
    setKeywords(d.keywords);
    setTraderIds(d.traderIds ?? []);
    // A draft saved under the 5-step staff layout can name step 4; a merchant
    // only has four steps. Clamp so a stale draft cannot land him on a step
    // that renders nothing.
    setStep(Math.min(d.step, STEPS.length - 1));
  }, [STEPS]);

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
            setBadge(p.badge ?? "");
            setIsDropshipping(p.isDropshipping);
            setIsWholesale(p.isWholesale);
            setThumbnail(p.thumbnail ?? "");
            setImages(p.images);
            setGroups(parseVarieties(p.varieties));
            setOffers(p.offers.map((o) => hydrateOffer(o, d)));
            setKeywords(parseKeywords(p.keywords));
            setUpdatedAt(p.updatedAt);
            setTraderIds(p.traderIds ?? []);
          } else {
            // Create mode has no row to hydrate from, so a discarded draft
            // must fall back to these blanks explicitly — otherwise the
            // fields above just keep whatever was last typed in.
            setTitle({ ar: "", en: "", ru: "" });
            setDescription({ ar: "", en: "", ru: "" });
            setSlug("");
            setSlugTouched(false);
            setCategoryId("");
            setBadge("");
            setIsDropshipping(true);
            setIsWholesale(false);
            setThumbnail("");
            setImages([]);
            setGroups([]);
            setOffers([]);
            setKeywords([]);
            setUpdatedAt(undefined);
            setTraderIds([]);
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

  // A merchant's product is Wholesale and never Drop-shipping — pin both flags
  // after every load/draft-restore so no stale value can carry a marketplace
  // side he is not allowed to run. The server enforces the same thing; this is
  // so the wizard's own validation and payload agree with it.
  React.useEffect(() => {
    if (!merchantMode) return;
    setIsDropshipping(false);
    setIsWholesale(true);
  }, [merchantMode, data]);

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
        badge,
        isDropshipping,
        isWholesale,
        thumbnail,
        images,
        groups,
        offers,
        keywords,
        traderIds,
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
    badge,
    isDropshipping,
    isWholesale,
    thumbnail,
    images,
    groups,
    offers,
    keywords,
    traderIds,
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
    const before = combinations(groups);
    setGroups(next);
    const keys = combinations(next);
    // Only a combination that did not exist before gets new rows (for every
    // owner). Rows an owner already deleted stay deleted.
    const newKeys = keys.filter((k) => !before.includes(k));
    setOffers((prev) =>
      prev.map((o) => ({ ...o, skus: reconcileSkus(o, keys, isDropshipping, next, title.en, { newKeys }) })),
    );
  };

  /** A sale type was switched off with rows under it: delete them, or keep them hidden (the form skips them). */
  const askAboutHiddenSkus = async (type: "dropshipping" | "wholesale"): Promise<void> => {
    const isType = (s: ProductSkuForm): boolean =>
      !s.ownerSellerId && (type === "wholesale") === (s.saleType === "wholesale");
    const n = offers.reduce((c, o) => c + o.skus.filter(isType).length, 0);
    if (n === 0) return;
    const label = type === "wholesale" ? "Services" : "Drop-shipping";
    const choice = await popup.choose({
      type: "warning",
      title: `${label} still has ${n} SKU${n === 1 ? "" : "s"}`,
      message: `Delete all ${n}, or keep them hidden?`,
      actions: [
        { key: "delete", label: `Delete all ${n}`, tone: "danger" },
        { key: "hide", label: "Keep them hidden", tone: "warning" },
      ],
    });
    if (choice === "delete") {
      setOffers((prev) => dropEmptyMarkets(prev.map((o) => ({ ...o, skus: o.skus.filter((s) => !isType(s)) }))));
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

  /** Edits one derived SKU row (step 4's grid — code and stock only). */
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
        : [...prev, makeOfferDraft(countryId, data, title.en, prev.length, traderCode)];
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
            code: single ? (code ?? o.baseSku) : ownerCodeFor(o, key, groups, title.en),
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

  // ── Merchant market rows ──
  //
  // A merchant does not meet the two-card sale-type editor. He adds a market
  // and the ONE Services SKU it carries in a single row: country, code, price.
  // The row is stamped `wholesale` + his own id here so the wizard's own
  // validation and preview are coherent — the server re-forces the exact same
  // shape in `AdminProductService.forceMerchantShape`, so nothing here is
  // load-bearing for security, only for what the screen shows him.
  //
  // AGENCY: acts as one of ITS merchants. The merchant is picked once at the top
  // of Basic info (scoped list from `orderMarketers`), every wholesale row is
  // stamped with him, and the id also rides on the payload so the server (which
  // asserts it is inside the agency scope) owns the product by him.
  const isAgency = user?.roleKey === "agency";
  const [onBehalf, setOnBehalf] = React.useState<string>("");
  const [merchantChoices, setMerchantChoices] = React.useState<SelectOption[]>([]);
  React.useEffect(() => {
    if (!isAgency) return;
    fetchOrderMarketers("", 50)
      .then((rows) => setMerchantChoices(rows.map((r) => ({ value: r.id, label: r.label }))))
      .catch(() => undefined);
  }, [isAgency]);
  // Editing: adopt the owner already on the product's wholesale rows.
  React.useEffect(() => {
    if (!isAgency || onBehalf) return;
    const own = offers
      .flatMap((o) => o.skus)
      .find((s) => s.saleType === "wholesale" && s.merchantId);
    if (own?.merchantId) setOnBehalf(own.merchantId);
  }, [isAgency, offers, onBehalf]);
  const pickMerchant = (opt: SelectOption | null): void => {
    const v = opt?.value ?? "";
    setOnBehalf(v);
    setOffers((prev) =>
      prev.map((o) => ({
        ...o,
        skus: o.skus.map((s) => (s.saleType === "wholesale" ? { ...s, merchantId: v } : s)),
      })),
    );
  };
  const merchantId = isAgency ? onBehalf || undefined : user?.id;

  const addMerchantMarket = (countryId: number): void => {
    if (!data || !merchantId) return;
    setOffers((prev) => {
      if (prev.some((o) => o.countryId === countryId)) return prev;
      const draft = makeOfferDraft(countryId, data, title.en, prev.length);
      return [
        ...prev,
        {
          ...draft,
          skus: [
            {
              varietyKey: "",
              code: draft.baseSku,
              traderPrice: undefined,
              stock: 0,
              virtualStock: 0,
              shippingLaneId: draft.laneId,
              active: true,
              saleType: "wholesale" as const,
              merchantId,
            },
          ],
        },
      ];
    });
  };

  const patchMerchantMarket = (
    countryId: number,
    next: { countryId?: number; code?: string; traderPrice?: string },
  ): void => {
    setOffers((prev) => {
      // A country change collapses onto an existing row for that country rather
      // than creating a duplicate market the server would reject.
      if (
        next.countryId !== undefined &&
        next.countryId !== countryId &&
        prev.some((o) => o.countryId === next.countryId)
      ) {
        return prev;
      }
      return prev.map((o) => {
        if (o.countryId !== countryId) return o;
        const country =
          next.countryId !== undefined
            ? data?.countries.find((c) => c.id === next.countryId)
            : undefined;
        return {
          ...o,
          countryId: next.countryId ?? o.countryId,
          // The SKU code encodes the country — regenerate it on a country
          // change unless the merchant has typed his own.
          baseSku: country ? generateSkuCode(country.code, title.en) : o.baseSku,
          skus: o.skus.map((s) =>
            s.ownerSellerId
              ? s
              : {
                  ...s,
                  code:
                    next.code ??
                    (country ? generateSkuCode(country.code, title.en) : s.code),
                  traderPrice:
                    next.traderPrice !== undefined ? next.traderPrice : s.traderPrice,
                },
          ),
        };
      });
    });
  };

  const removeMerchantMarket = (countryId: number): void => {
    setOffers((prev) => prev.filter((o) => o.countryId !== countryId));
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

  const validate = (): FormFailure[] => {
    const found = validateValues(
      buildProductSchema(
        (id) => data?.countries.find((c) => c.id === id)?.name ?? `market #${id}`,
      ),
      validationValues(),
    );
    if (isAgency && !onBehalf) {
      found.unshift({ field: "merchantId", message: "Choose the merchant this product is for." });
    }
    return found;
  };

  const buildPayload = () => ({
    ...(productId ? { id: productId, updatedAt } : {}),
    ...(isAgency && onBehalf ? { merchantId: onBehalf } : {}),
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
    // Sent verbatim so an untouched badge round-trips; "" (None) omits the key,
    // which the server stores as NULL.
    badge: badge || undefined,
    thumbnail: thumbnail.trim() || undefined,
    images,
    keywords: serializeKeywords(keywords),
    traderIds: traderIds.length > 0 ? traderIds : undefined,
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
          // Only new drop-shipping rows get a traderId — existing SKUs are
          // never retroactively re-assigned (business rule).
          traderId:
            s.saleType !== "wholesale" && !s.id && s.traderId
              ? s.traderId
              : undefined,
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

  /**
   * Fuzzy duplicate check before the confirm dialog. WARNING ONLY: a lookup
   * failure or a match never blocks — the user decides in the dialog.
   */
  const askConfirm = async (kind: "review" | "publish"): Promise<void> => {
    setCheckingDup(true);
    try {
      setDuplicates(await fetchProductDuplicates(title.en.trim() || title.ar.trim(), productId));
    } catch {
      setDuplicates([]);
    } finally {
      setCheckingDup(false);
      setConfirming(kind);
    }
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

  /** Default code of a new variant value: the product's main SKU + a 2-letter suffix. */
  const suggestSku = (valueLabel: string): string =>
    generateVariantSkuCode({
      valueLabel,
      isFirstNewValue: true,
      mainSku: offers.find((o) => o.baseSku)?.baseSku ?? "",
      titleEn: title.en,
    });

  /** SKUs (every owner, every market) that belong to one variant value. */
  const skuCountFor = (groupKey: string, valueKey: string): number => {
    const part = `${groupKey}:${valueKey}`;
    return offers.reduce(
      (n, o) => n + o.skus.filter((x) => !x.ownerSellerId && x.varietyKey.split("|").includes(part)).length,
      0,
    );
  };

  /** Owners' SKU rows — one full row per SKU. Shown on Markets and again under Variants. */
  const staffOfferEditor = (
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
        // The box has changed — now say what is still under the type just turned off.
        if (isDropshipping && !d) void askAboutHiddenSkus("dropshipping");
        if (isWholesale && !w) void askAboutHiddenSkus("wholesale");
      }}
      onAddMerchant={addMerchant}
      onRemoveMerchant={removeMerchant}
      onWholesalePatch={patchWholesaleSku}
      onPatchSku={patchSku}
      onRemoveSku={removeSku}
      traderCode={traderCode}
    />
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {!data.product && (
          <Button
            size="sm"
            variant="warning"
            onClick={discardDraft}
            title="Discard all unsaved changes to this draft."
          >
            Discard draft
          </Button>
        )}
        {!!productId && (
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              {title.en || `Product #${productId}`}
            </h1>
            {data.product && (
              <p className="mt-0.5 text-sm text-[var(--text-body)]">{data.product.statusLabel}</p>
            )}
          </div>
        )}
        <Link href="/products" className="ms-auto">
          <Button size="sm" variant="outline">
            ← Products
          </Button>
        </Link>
      </div>

      {/* The approval panel is a reviewer surface — a merchant never sees it.
          His product's standing reads from the status label above and the
          badge on the products list, nowhere else. */}
      {productId && !merchantMode && (
        <StatusPanel productId={productId} onMoved={() => load(true)} />
      )}

      <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <Stepper steps={STEPS} current={step} className="mb-5" onStepClick={setStep} />

        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            {isAgency && (
              <div className="sm:col-span-2">
                <SearchSelectField
                  label="Merchant"
                  required
                  name="merchantId"
                  value={onBehalf}
                  onChange={(v: string) => pickMerchant(v ? { value: v, label: v } : null)}
                  error={fieldErrors.merchantId}
                  placeholder="Choose the merchant this product is for…"
                  options={merchantChoices}
                  onSearch={(q: string) => {
                    fetchOrderMarketers(q, 50)
                      .then((rows) => setMerchantChoices(rows.map((r) => ({ value: r.id, label: r.label }))))
                      .catch(() => undefined);
                  }}
                />
              </div>
            )}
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
            {/* Category and Badge share one row — Category is required, Badge is
                an optional curated pill placed by operations. Both drop to their
                own line when the panel is too narrow for two columns. */}
            <SearchSelectField
              label="Category"
              required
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
            {/* Badge is a merchandising pill the platform assigns ("Best
                seller", "New"). A merchant does not label his own product for
                the storefront, so the control is not his to see. */}
            {!merchantMode && (
              <SearchSelectField
                label="Badge"
                name="badge"
                value={badge}
                onChange={setBadge}
                placeholder="No badge"
                options={[
                  { value: "", label: "No badge" },
                  ...PRODUCT_BADGES.map((b) => ({ value: b.value, label: b.label })),
                ]}
              />
            )}
            {/* Assigned Traders — staff only. Determines which traders appear
                in the SKU picker on the Variants step. A merchant never sees
                this: he has no traders and his SKUs carry no trader prefix. */}
            {!merchantMode && data.traders.length > 0 && (
              <fieldset className="col-span-full">
                <legend className="mb-1.5 text-xs font-medium text-[var(--text-label)]">
                  Assigned Traders
                </legend>
                <div className="flex flex-wrap gap-3">
                  {data.traders.map((tr) => (
                    <label
                      key={tr.id}
                      className="flex cursor-pointer items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 rounded border-[var(--border)] accent-[var(--color-primary)]"
                        checked={traderIds.includes(tr.id)}
                        onChange={(e) => {
                          setTraderIds((prev) =>
                            e.target.checked
                              ? [...prev, tr.id]
                              : prev.filter((id) => id !== tr.id),
                          );
                        }}
                      />
                      <span className="font-mono text-xs font-semibold">{tr.code}</span>
                      <span>{tr.name}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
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
              {merchantMode ? (
                <MerchantMarketEditor
                  offers={offers}
                  lookups={lookups}
                  onAdd={addMerchantMarket}
                  onPatch={patchMerchantMarket}
                  onRemove={removeMerchantMarket}
                />
              ) : (
                staffOfferEditor
              )}
            </div>
            {(fieldErrors.offers || fieldErrors.saleType) && (
              <p role="alert" className="sr-only">
                {fieldErrors.offers || fieldErrors.saleType}
              </p>
            )}
          </>
        )}

        {step === VARIANTS_STEP && (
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
              <VarietyEditor
                groups={groups}
                onChange={changeGroups}
                suggestSku={suggestSku}
                skuCountFor={skuCountFor}
              />
            </div>

            {/* The owners' rows — every SKU of every owner, with its code,
                price and stock. Same component as the Markets step. */}
            {staffOfferEditor}

            {fieldErrors.varieties && (
              <p role="alert" className="sr-only">
                {fieldErrors.varieties}
              </p>
            )}
          </div>
        )}

        {step === REVIEW_STEP && (
          <Review
            title={title.en}
            slug={slug}
            onSlugChange={changeSlug}
            keywords={keywords}
            onKeywordsChange={setKeywords}
            offers={offers}
            data={lookups}
            groupCount={groups.filter((g) => g.values.some(isApplied)).length}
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
            {step === LAST_STEP && canSubmitReview && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy || checkingDup}
                onClick={() => void askConfirm("review")}
              >
                {(busy || checkingDup) && <Spinner />}
                {merchantMode ? "Submit product" : "Send to Review"}
              </Button>
            )}
            {step === LAST_STEP && canPublish && canManage && (
              <Button size="sm" disabled={busy || checkingDup} onClick={() => void askConfirm("publish")}>
                {(busy || checkingDup) && <Spinner />}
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
          tone={duplicates.length > 0 ? "danger" : "default"}
          title={
            confirming === "publish"
              ? "Publish this product?"
              : merchantMode
                ? "Submit this product?"
                : "Send for review?"
          }
          description={
            confirming === "publish"
              ? "It saves, then walks straight to accepted_admin and becomes visible on the marketplace."
              : merchantMode
                ? "It saves your product and sends it to our team for review. Nothing is public until they accept it."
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
                {confirming === "publish"
                  ? duplicates.length > 0 ? "Publish anyway" : "Publish"
                  : merchantMode
                    ? duplicates.length > 0 ? "Submit anyway" : "Submit"
                    : duplicates.length > 0 ? "Send anyway" : "Send to Review"}
              </Button>
            </>
          }
        >
          {duplicates.length > 0 && (
            // Impossible to miss on purpose: full-width, amber, icon, bold
            // headline, thumbnails — and it sits ABOVE everything else.
            <div
              role="alert"
              className="mb-3 rounded-[var(--radius-md)] border-2 border-warning bg-warning/15 p-3 shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-warning)_20%,transparent)]"
            >
              <p className="flex items-center gap-2 text-base font-bold text-[var(--text-strong)]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" className="shrink-0 text-warning" aria-hidden="true">
                  <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" strokeLinejoin="round" />
                  <path d="M12 9v4M12 17h.01" strokeLinecap="round" />
                </svg>
                Similar products already exist.
              </p>
              <ul className="mt-3 flex max-h-56 flex-col gap-2 overflow-y-auto">
                {duplicates.map((d) => (
                  <li
                    key={d.id}
                    className="flex items-center gap-3 rounded-[var(--radius-sm)] bg-[var(--surface)] p-2 text-sm"
                  >
                    {d.thumbnail ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={d.thumbnail} alt="" className="h-10 w-10 shrink-0 rounded object-cover" />
                    ) : (
                      <span className="h-10 w-10 shrink-0 rounded bg-[var(--surface-muted)]" />
                    )}
                    <span className="min-w-0 flex-1 truncate font-medium" title={d.title}>
                      #{d.id} · {d.title}
                    </span>
                    <span className="shrink-0 rounded-full bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-semibold">
                      {d.status === "accepted_admin" ? "Live" : "Pending"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {confirming === "publish" && (
            <p className="text-sm text-[var(--text-body)]">
              Everything on every step is written to the database and the product goes live.
            </p>
          )}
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
 * The MERCHANT's whole "Market Handling" step.
 *
 * Not `OfferEditor` with props turned off — that component is built around the
 * two sale-type cards, the merchant picker and the variant matrix, none of
 * which a merchant may see. This is the reduced thing the owner asked for: one
 * row per market — Country, SKU, Price — and an "Add a SKU" control. Every row
 * is a Services SKU under his own name; that is enforced by the server, so it
 * is not restated here.
 *
 * It writes the SAME `offers` state the staff editor does (one offer per
 * market, each carrying exactly one `wholesale` SKU), so `buildPayload`,
 * validation and the Review preview need no merchant-specific branch.
 */
function MerchantMarketEditor({
  offers,
  lookups,
  onAdd,
  onPatch,
  onRemove,
}: {
  offers: ProductOfferForm[];
  lookups: ProductFormData;
  onAdd: (countryId: number) => void;
  onPatch: (
    countryId: number,
    next: { countryId?: number; code?: string; traderPrice?: string },
  ) => void;
  onRemove: (countryId: number) => void;
}) {
  const [adding, setAdding] = React.useState(false);
  const used = new Set(offers.map((o) => o.countryId));
  const addable = lookups.countries.filter((c) => !used.has(c.id));

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-[var(--text-body)]">
        Add the countries you sell this product in. Each one carries one SKU and
        its price — our team sets everything else during review.
      </p>

      <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)]">
        {offers.length === 0 && !adding && (
          <p className="px-3 py-6 text-center text-xs text-[var(--text-body)]">
            No markets yet — add one below.
          </p>
        )}

        {offers.length > 0 && (
          <div className="divide-y divide-[var(--border)]">
            {offers.map((offer) => {
              const country = lookups.countries.find((c) => c.id === offer.countryId);
              const row = offer.skus.find((s) => !s.ownerSellerId);
              const countryOptions = lookups.countries
                .filter((c) => c.id === offer.countryId || !used.has(c.id))
                .map((c) => ({ value: String(c.id), label: `${c.name} (${c.code})` }));
              return (
                <div
                  key={offer.countryId}
                  className="grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1.2fr_1fr_auto] lg:items-end"
                >
                  <Cell label="Country">
                    <Select
                      aria-label="Country"
                      placeholder="Select a country…"
                      options={countryOptions}
                      value={
                        countryOptions.find(
                          (o) => o.value === String(offer.countryId),
                        ) ?? null
                      }
                      onChange={(opt: SelectOption | null) => {
                        if (opt) onPatch(offer.countryId, { countryId: Number(opt.value) });
                      }}
                    />
                  </Cell>

                  <Cell label="SKU">
                    <input
                      className={`${fieldClass} font-mono`}
                      value={row?.code ?? ""}
                      onChange={(e) =>
                        onPatch(offer.countryId, { code: e.target.value })
                      }
                    />
                  </Cell>

                  <Cell label={`Price (${country?.currencySymbol ?? country?.currencyCode ?? ""})`}>
                    <input
                      className={fieldClass}
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="0.00"
                      value={row?.traderPrice ?? ""}
                      onChange={(e) =>
                        onPatch(offer.countryId, { traderPrice: e.target.value })
                      }
                    />
                  </Cell>

                  <div className="flex items-end justify-end lg:justify-self-end">
                    <button
                      type="button"
                      aria-label="Remove market"
                      title="Remove market"
                      onClick={() => onRemove(offer.countryId)}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border)] text-danger transition hover:bg-danger/10"
                    >
                      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                        <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12 19 6.41z" />
                      </svg>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="border-t border-[var(--border)] p-3">
          {adding ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.4fr_1.2fr_1fr_auto] lg:items-end">
              <Cell label="Country">
                <Select
                  aria-label="Country"
                  placeholder={
                    addable.length === 0 ? "Every country added" : "Choose a country…"
                  }
                  isDisabled={addable.length === 0}
                  options={addable.map((c) => ({
                    value: String(c.id),
                    label: `${c.name} (${c.code})`,
                  }))}
                  value={null}
                  onChange={(opt: SelectOption | null) => {
                    if (opt) {
                      onAdd(Number(opt.value));
                      setAdding(false);
                    }
                  }}
                />
              </Cell>
            </div>
          ) : (
            <button
              type="button"
              disabled={addable.length === 0}
              onClick={() => setAdding(true)}
              className="flex w-full items-center justify-center gap-2 rounded-[var(--radius-md)] border-2 border-dashed border-[var(--border)] px-4 py-3 text-sm font-semibold text-[var(--color-primary)] transition hover:border-[var(--color-primary)] hover:bg-[var(--color-primary)]/5 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
              {addable.length === 0 ? "Every country added" : "Add a SKU"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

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
        // ONE line per market: drop-shipping template + Services (wholesale)
        // rows read together — stock is the TOTAL of both, price the cheapest.
        const own = o.skus.filter((s) => !s.ownerSellerId);
        const svc = own.filter((s) => s.saleType === "wholesale");
        // Drop-shipping template when the market has drop-shipping rows;
        // otherwise Services: stock = SUM of its rows, price = the FIRST row's.
        const hasDs = own.some((s) => s.saleType !== "wholesale") || svc.length === 0;
        // Drop-shipping variants are priced individually, so the market's
        // price is the CHEAPEST of its rows (what the storefront shows as
        // "from"), falling back to the market default when none is priced.
        const dsPrices = own
          .filter((s) => s.saleType !== "wholesale")
          .map((s) => s.traderPrice ?? o.defaultTraderPrice)
          .filter((v): v is string => Boolean(v) && Number.isFinite(Number(v)))
          .sort((a, b) => Number(a) - Number(b));
        const minPrice = hasDs
          ? (dsPrices[0] ?? o.defaultTraderPrice ?? null)
          : (svc.find((s) => s.traderPrice)?.traderPrice ?? null);
        const units = hasDs ? (o.baseStock ?? 0) : svc.reduce((n, s) => n + s.stock, 0);
        return (
          <li
            key={o.countryId}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-md)] border border-[var(--border)] px-3 py-2 text-sm"
          >
            <span className="font-medium">{country?.name ?? o.countryId}</span>
            <span className="text-xs text-[var(--text-body)]">{lane?.label ?? "—"}</span>
            <span className="font-mono text-xs text-[var(--text-body)]">
              {o.baseSku || svc[0]?.code || "—"}
            </span>
            <span className="text-xs text-[var(--text-body)]">
              {minPrice ?? "—"} {country?.currencySymbol ?? country?.currencyCode}
            </span>
            <span className="text-xs text-[var(--text-body)]">{units} in stock</span>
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
                {c?.currencySymbol ?? c?.currencyCode}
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
