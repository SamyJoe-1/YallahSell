import { gql } from "../graphql";
import type { TablePage } from "@/components/table/types";
import type { MessageKey } from "@/lib/i18n";

/**
 * Stores → Landing Pages (041).
 *
 * Its own file, matching `integrations.ts`: the backend surface is its own
 * module (LandingModule), and one file per API module keeps "where does this
 * query live" answerable.
 *
 * ▲ NOTHING HERE TALKS TO THE PUBLIC PAGE. `/lp/<slug>` is served by
 *   `products-frontend`, which calls `landingPage(slug)` itself against a
 *   different model that carries no seller economics. This file is the
 *   dashboard's half only.
 */

export type LandingStatus = "pending" | "approved" | "rejected";
export type LandingTemplate = "card" | "flyer" | "editorial";
export type LandingLocale = "ar" | "en";
export type LandingMarket = "dropshipping" | "wholesale";

export type PixelPlatform =
  | "tiktok"
  | "meta"
  | "google_ads"
  | "ga4"
  | "snapchat"
  | "pinterest"
  | "linkedin";

export interface Money {
  amount: string;
  currencyCode: string;
  currencySymbol?: string | null;
}

/**
 * Status → the Pill tone the table paints it with.
 *
 * `pending` is amber and not neutral on purpose: it is not a resting state, it
 * is a page waiting on somebody. Same reasoning as an integration's `pending`.
 */
export const STATUS_TONE: Record<
  LandingStatus,
  "success" | "warning" | "danger"
> = {
  approved: "success",
  pending: "warning",
  rejected: "danger",
};

export const STATUS_LABEL: Record<LandingStatus, MessageKey> = {
  approved: "lp.status.approved",
  pending: "lp.status.pending",
  rejected: "lp.status.rejected",
};

export const TEMPLATE_LABEL: Record<LandingTemplate, MessageKey> = {
  card: "lp.tpl.card",
  flyer: "lp.tpl.flyer",
  editorial: "lp.tpl.editorial",
};

/**
 * ONE market, TWO vocabularies.
 *
 * The database calls it `dropshipping` / `wholesale` and always will — it is
 * the same `SaleType` the SKUs carry. What a person is shown depends on who
 * they are, and both spellings are the owner's:
 *
 *            dropshipping        wholesale
 *   staff    "Drop-shipping"     "Services"
 *   seller   "Marketplace"       "My Products"
 *
 * A seller does not think of our stock as "drop-shipping", he thinks of it as
 * the marketplace he buys from; staff selling the platform's own service lines
 * call the other half Services. Neither is a translation of the other, so this
 * is a lookup and not a locale string. `cell.wholesale` already renders
 * "Services" on the Products screen — the same key, reused, so the two screens
 * cannot drift.
 */
export function marketLabel(market: LandingMarket, isStaff: boolean): MessageKey {
  if (market === "dropshipping") {
    return isStaff ? "lp.market.dropshipping" : "lp.market.marketplace";
  }
  return isStaff ? "lp.market.services" : "lp.market.myProducts";
}

export interface LandingRow {
  id: string;
  slug: string;
  title: string;
  status: LandingStatus;
  template: LandingTemplate;
  locale: LandingLocale;
  market: LandingMarket;
  productId: number;
  productTitle: string;
  productThumbnail?: string | null;
  countryId: number;
  countryName: string;
  countryCode: string;
  flagSvg?: string | null;
  /** Null on a merchant's own list — every row would be his own name. */
  merchantId?: string | null;
  merchantName?: string | null;
  priceFrom?: Money | null;
  ordersCount: number;
  lastOrderAt?: string | null;
  publishedAt?: string | null;
  rejectionReason?: string | null;
  /** Absolute `/lp/<slug>`. Null until approved — a pending link is a 404. */
  publicUrl?: string | null;
  /** An edit to this (already-live) page is awaiting review. The page itself
   * keeps serving its last approved content either way. */
  hasDraftPending: boolean;
  draftRejectionReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LandingTheme {
  brand: string;
  brandDeep: string;
  brandTint: string;
  cta: string;
  ctaHover: string;
  brandDark: string;
  brandDeepDark: string;
  brandTintDark: string;
  ctaDark: string;
  ctaHoverDark: string;
}

export interface LandingImage {
  url: string;
  alt: string;
  width: number;
  height: number;
  blurDataURL?: string | null;
}

export interface LandingTrustItem {
  icon: string;
  title: string;
  sub: string;
}

export interface LandingPayment {
  value: string;
  title: string;
  sub: string;
  tag?: string | null;
}

export interface LandingDetailBlock {
  icon: string;
  title: string;
  html: string;
}

export interface LandingReviews {
  score: string;
  count: string;
  items: { name: string; text: string }[];
}

export interface LandingEditorial {
  eyebrow: string;
  story: string;
  tiers: { label: string; values: string[] }[];
  facts: { label: string; value: string }[];
}

export interface LandingFlags {
  rail: boolean;
  trust: boolean;
  urgency: boolean;
  reviews: boolean;
  details: boolean;
  stickyBar: boolean;
  tapToForm: boolean;
  formFirst: boolean;
}

export interface LandingCopy {
  orderTitle?: string | null;
  orderPill?: string | null;
  urgencyLabel?: string | null;
  submit?: string | null;
  tapHint?: string | null;
  barCta?: string | null;
}

export interface LandingPixel {
  platform: PixelPlatform;
  id: string;
  label?: string | null;
}

export interface LandingEditorSku {
  skuId: string;
  code: string;
  varietyKey: string;
  varietyLabel: string;
  price: string;
  compareAtPrice?: string | null;
  imageIndex?: number | null;
  stock: number;
  inStock: boolean;
  suggestedMin?: string | null;
  suggestedMax?: string | null;
  /** The 035 floor. A price below it is refused by the server. */
  floor?: string | null;
}

export interface VarietyValue {
  value: string;
  label: string;
  hex?: string | null;
  hex2?: string | null;
  image?: string | null;
}

export interface VarietyGroup {
  key: string;
  label: string;
  kind: string;
  values: VarietyValue[];
}

export interface LandingCountryOption {
  id: number;
  name: string;
  code: string;
  flagSvg?: string | null;
  currencyCode: string;
}

export interface LandingSeed {
  slug: string;
  title: string;
  badge?: string | null;
  merchantName: string;
  merchantMark: string;
  theme: LandingTheme;
  images: LandingImage[];
  trust: LandingTrustItem[];
  payments: LandingPayment[];
  details: LandingDetailBlock[];
  editorial?: LandingEditorial | null;
  flags: LandingFlags;
  footerHtml: string;
  freeShipping: boolean;
  currencyCode: string;
  currencySymbol?: string | null;
  feeProfileId?: number | null;
  skus: LandingEditorSku[];
  varieties: VarietyGroup[];
  countries: LandingCountryOption[];
}

export interface LandingDetail {
  row: LandingRow;
  /** The pending draft's own slug, only when it differs from `row.slug` (which
   * always names what is actually live). Resume editing from this, not from
   * `row.slug`, when it is present. */
  draftSlug?: string | null;
  theme: LandingTheme;
  badge?: string | null;
  merchantName: string;
  merchantMark: string;
  images: LandingImage[];
  trust: LandingTrustItem[];
  payments: LandingPayment[];
  details: LandingDetailBlock[];
  reviews?: LandingReviews | null;
  editorial?: LandingEditorial | null;
  flags: LandingFlags;
  copy?: LandingCopy | null;
  footerHtml: string;
  offerEndsAt?: string | null;
  freeShipping: boolean;
  pixels: LandingPixel[];
  feeProfileId?: number | null;
  currencyCode: string;
  currencySymbol?: string | null;
  skus: LandingEditorSku[];
  varieties: VarietyGroup[];
}

export interface LandingProductCard {
  id: number;
  slug: string;
  title: string;
  thumbnail?: string | null;
  badge?: string | null;
  countryId: number;
  countryCode: string;
  countryName: string;
  flagSvg?: string | null;
  skuCount: number;
  inStock: boolean;
  traderPrice?: Money | null;
  suggestedPrice?: Money | null;
  /** Drop-shipping only — what the seller keeps at the suggested price. */
  commission?: Money | null;
  priceOnRequest: boolean;
}

const ROW_FIELDS = `
  id slug title status template locale market
  productId productTitle productThumbnail
  countryId countryName countryCode flagSvg
  merchantId merchantName
  priceFrom { amount currencyCode currencySymbol }
  ordersCount lastOrderAt publishedAt rejectionReason publicUrl
  hasDraftPending draftRejectionReason
  createdAt updatedAt`;

const CONTENT_FIELDS = `
  theme {
    brand brandDeep brandTint cta ctaHover
    brandDark brandDeepDark brandTintDark ctaDark ctaHoverDark
  }
  images { url alt width height blurDataURL }
  trust { icon title sub }
  payments { value title sub tag }
  details { icon title html }
  flags { rail trust urgency reviews details stickyBar tapToForm formFirst }
  editorial { eyebrow story tiers { label values } facts { label value } }`;

const SKU_FIELDS = `
  skuId code varietyKey varietyLabel price compareAtPrice imageIndex
  stock inStock suggestedMin suggestedMax floor`;

/**
 * PAGES ON THE SERVER, like `fetchIntegrations`.
 *
 * A seller's own list is tiny, but this same query serves the review queue
 * across every merchant, so the page envelope is built by the API (doctrine §6:
 * never return unbounded lists). That the service answers a seller's own page
 * out of one cached document is an implementation detail on its side of the
 * wire, not a difference here.
 */
export async function fetchLandingPages(
  q: URLSearchParams,
): Promise<TablePage<LandingRow>> {
  const res = await gql<{
    landingPages: {
      rows: LandingRow[];
      pageInfo: TablePage<LandingRow>["pageInfo"];
    };
  }>(
    `query LandingPages(
       $page: Int, $perPage: Int, $search: String,
       $status: LandingStatus, $market: LandingMarket,
       $template: LandingTemplate, $countryId: Int, $userId: String
     ) {
       landingPages(
         page: $page, perPage: $perPage, search: $search,
         status: $status, market: $market,
         template: $template, countryId: $countryId, userId: $userId
       ) {
         rows { ${ROW_FIELDS} }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      search: q.get("search") || undefined,
      status: (q.get("status") as LandingStatus | null) || undefined,
      market: (q.get("market") as LandingMarket | null) || undefined,
      template: (q.get("template") as LandingTemplate | null) || undefined,
      countryId: q.get("countryId") ? Number(q.get("countryId")) : undefined,
      userId: q.get("userId") || undefined,
    },
    { auth: true },
  );
  return res.landingPages;
}

export async function fetchLandingPage(id: string): Promise<LandingDetail> {
  const res = await gql<{ landingPageDetail: LandingDetail }>(
    `query LandingPageDetail($id: ID!) {
       landingPageDetail(id: $id) {
         row { ${ROW_FIELDS} }
         draftSlug
         ${CONTENT_FIELDS}
         badge merchantName merchantMark
         reviews { score count items { name text } }
         copy { orderTitle orderPill urgencyLabel submit tapHint barCta }
         footerHtml offerEndsAt freeShipping
         pixels { platform id label }
         feeProfileId currencyCode currencySymbol
         skus { ${SKU_FIELDS} }
         varieties { key label kind values { value label hex hex2 image } }
       }
     }`,
    { id },
    { auth: true },
  );
  return res.landingPageDetail;
}

/**
 * Step 2's card wall.
 *
 * No page, no cursor, no total — the server caps it. That is the owner's
 * ruling for this screen and it is also what keeps a `COUNT(*)` over a fulltext
 * predicate off a type-ahead.
 */
export async function fetchLandingProducts(params: {
  search?: string;
  countryId?: number;
  market: LandingMarket;
  merchantId?: string;
}): Promise<LandingProductCard[]> {
  const res = await gql<{ landingProductPicker: LandingProductCard[] }>(
    `query LandingProductPicker(
       $search: String, $countryId: Int, $market: LandingMarket!, $merchantId: String
     ) {
       landingProductPicker(
         search: $search, countryId: $countryId, market: $market, merchantId: $merchantId
       ) {
         id slug title thumbnail badge
         countryId countryCode countryName flagSvg
         skuCount inStock priceOnRequest
         traderPrice { amount currencyCode currencySymbol }
         suggestedPrice { amount currencyCode currencySymbol }
         commission { amount currencyCode currencySymbol }
       }
     }`,
    {
      search: params.search || undefined,
      countryId: params.countryId || undefined,
      market: params.market,
      merchantId: params.merchantId || undefined,
    },
    { auth: true },
  );
  return res.landingProductPicker;
}

export async function fetchLandingSeed(params: {
  productId: number;
  countryId: number;
  market: LandingMarket;
  locale: LandingLocale;
  template: LandingTemplate;
  merchantId?: string;
}): Promise<LandingSeed> {
  const res = await gql<{ landingPageSeed: LandingSeed }>(
    `query LandingPageSeed(
       $productId: Int!, $countryId: Int!, $market: LandingMarket!,
       $locale: LandingLocale!, $template: LandingTemplate!, $merchantId: String
     ) {
       landingPageSeed(
         productId: $productId, countryId: $countryId, market: $market,
         locale: $locale, template: $template, merchantId: $merchantId
       ) {
         slug title badge merchantName merchantMark
         ${CONTENT_FIELDS}
         footerHtml freeShipping currencyCode currencySymbol feeProfileId
         skus { ${SKU_FIELDS} }
         varieties { key label kind values { value label hex hex2 image } }
         countries { id name code flagSvg currencyCode }
       }
     }`,
    params,
    { auth: true },
  );
  return res.landingPageSeed;
}

export interface SaveLandingInput {
  id?: string;
  merchantId?: string;
  market: LandingMarket;
  productId: number;
  countryId: number;
  feeProfileId?: number;
  slug: string;
  template: LandingTemplate;
  locale: LandingLocale;
  title: string;
  badge?: string;
  merchantName: string;
  merchantMark: string;
  theme: LandingTheme;
  images: { url: string; alt: string }[];
  trust: LandingTrustItem[];
  payments: LandingPayment[];
  details: LandingDetailBlock[];
  reviews?: LandingReviews;
  editorial?: LandingEditorial;
  flags: LandingFlags;
  copy?: LandingCopy;
  footerHtml?: string;
  offerEndsAt?: string;
  freeShipping: boolean;
  pixels: LandingPixel[];
  skus: {
    skuId: string;
    price: string;
    compareAtPrice?: string;
    imageIndex?: number;
  }[];
  /** Requires `landing-pages.publish`. Refused, not downgraded, without it. */
  publish: boolean;
}

export async function saveLandingPage(
  input: SaveLandingInput,
): Promise<LandingRow> {
  const res = await gql<{ saveLandingPage: LandingRow }>(
    `mutation SaveLandingPage($input: SaveLandingPageInput!) {
       saveLandingPage(input: $input) { ${ROW_FIELDS} }
     }`,
    { input },
    { auth: true },
  );
  return res.saveLandingPage;
}

export async function reviewLandingPage(
  id: string,
  status: "approved" | "rejected",
  reason?: string,
): Promise<LandingRow> {
  const res = await gql<{ reviewLandingPage: LandingRow }>(
    `mutation ReviewLandingPage($input: ReviewLandingPageInput!) {
       reviewLandingPage(input: $input) { ${ROW_FIELDS} }
     }`,
    { input: { id, status, reason } },
    { auth: true },
  );
  return res.reviewLandingPage;
}

/** Takes a LIVE page off the public web and puts it back in the queue. */
export async function reopenLandingPage(id: string): Promise<LandingRow> {
  const res = await gql<{ reopenLandingPage: LandingRow }>(
    `mutation ReopenLandingPage($id: ID!) {
       reopenLandingPage(id: $id) { ${ROW_FIELDS} }
     }`,
    { id },
    { auth: true },
  );
  return res.reopenLandingPage;
}
