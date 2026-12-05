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
export type LandingTemplate = "card" | "flyer" | "editorial" | "minimal";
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
  minimal: "lp.tpl.minimal",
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
  /** 083 — last 30 UTC days. */
  views30d: number;
  leads30d: number;
  orders30d: number;
  revenue30d: string;
  openLeads: number;
  storeVisible: boolean;
}

/** 083 — one rung of the quantity ladder: `total` is the whole bundle price. */
export interface LandingOffer {
  qty: number;
  total: string;
  label?: string | null;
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
  offers: LandingOffer[];
  whatsapp?: string | null;
  thankYouMessage?: string | null;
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
  hasMore: boolean;
}

const ROW_FIELDS = `
  id slug title status template locale market
  productId productTitle productThumbnail
  countryId countryName countryCode flagSvg
  merchantId merchantName
  priceFrom { amount currencyCode currencySymbol }
  ordersCount lastOrderAt publishedAt rejectionReason publicUrl
  hasDraftPending draftRejectionReason
  createdAt updatedAt
  views30d leads30d orders30d revenue30d openLeads storeVisible`;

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
         offers { qty total label }
         whatsapp thankYouMessage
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
/** Country / category options for the product picker (seller-safe). */
export async function fetchLandingPickerFilters(): Promise<{
  countries: Array<{ id: number; name: string }>;
  categories: Array<{ id: number; name: string }>;
}> {
  const res = await gql<{
    landingPickerFilters: {
      countries: Array<{ id: number; name: string }>;
      categories: Array<{ id: number; name: string }>;
    };
  }>(
    `query LandingPickerFilters {
       landingPickerFilters { countries { id name } categories { id name } }
     }`,
    {},
    { auth: true },
  );
  return res.landingPickerFilters;
}

export async function fetchLandingProducts(params: {
  search?: string;
  countryId?: number;
  categoryId?: number;
  market: LandingMarket;
  merchantId?: string;
  page?: number;
}): Promise<LandingProductCard[]> {
  const res = await gql<{ landingProductPicker: LandingProductCard[] }>(
    `query LandingProductPicker(
       $search: String, $countryId: Int, $categoryId: Int, $market: LandingMarket!, $merchantId: String, $page: Int
     ) {
       landingProductPicker(
         search: $search, countryId: $countryId, categoryId: $categoryId, market: $market, merchantId: $merchantId, page: $page
       ) {
         id slug title thumbnail badge
         countryId countryCode countryName flagSvg
         skuCount inStock priceOnRequest hasMore
         traderPrice { amount currencyCode currencySymbol }
         suggestedPrice { amount currencyCode currencySymbol }
         commission { amount currencyCode currencySymbol }
       }
     }`,
    {
      search: params.search || undefined,
      countryId: params.countryId || undefined,
      categoryId: params.categoryId || undefined,
      page: params.page,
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
  offers?: { qty: number; total: string; label?: string }[];
  whatsapp?: string;
  thankYouMessage?: string;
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

/** 083 — clone a page (A/B test). The copy starts `pending`. */
export async function duplicateLandingPage(id: string): Promise<LandingRow> {
  const res = await gql<{ duplicateLandingPage: LandingRow }>(
    `mutation DuplicateLandingPage($id: ID!) {
       duplicateLandingPage(id: $id) { ${ROW_FIELDS} }
     }`,
    { id },
    { auth: true },
  );
  return res.duplicateLandingPage;
}

/* ── 083 — abandoned checkouts ─────────────────────────────────────────────── */

export type LandingLeadStatus = "open" | "converted" | "dismissed";

export interface LandingLead {
  id: string;
  landingPageId: string;
  pageTitle: string;
  pageSlug: string;
  fullName?: string | null;
  phone: string;
  city?: string | null;
  address?: string | null;
  quantity: number;
  varietyCode?: string | null;
  status: LandingLeadStatus;
  orderId?: string | null;
  merchantName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function fetchLandingLeads(
  q: URLSearchParams,
): Promise<TablePage<LandingLead>> {
  const res = await gql<{
    landingLeads: { rows: LandingLead[]; pageInfo: TablePage<LandingLead>["pageInfo"] };
  }>(
    `query LandingLeads($page: Int, $perPage: Int, $status: LandingLeadStatus, $landingPageId: String, $merchantId: String) {
       landingLeads(page: $page, perPage: $perPage, status: $status, landingPageId: $landingPageId, merchantId: $merchantId) {
         rows {
           id landingPageId pageTitle pageSlug fullName phone city address
           quantity varietyCode status orderId merchantName createdAt updatedAt
         }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      status: (q.get("status") as LandingLeadStatus | null) || undefined,
      landingPageId: q.get("landingPageId") || undefined,
      merchantId: q.get("merchantId") || undefined,
    },
    { auth: true },
  );
  return res.landingLeads;
}

export async function convertLandingLead(id: string): Promise<string> {
  const res = await gql<{ convertLandingLead: { orderId: string } }>(
    `mutation ConvertLandingLead($id: ID!) { convertLandingLead(id: $id) { orderId } }`,
    { id },
    { auth: true },
  );
  return res.convertLandingLead.orderId;
}

export async function dismissLandingLead(id: string): Promise<void> {
  await gql<{ dismissLandingLead: boolean }>(
    `mutation DismissLandingLead($id: ID!) { dismissLandingLead(id: $id) }`,
    { id },
    { auth: true },
  );
}

/* ── 083 — the merchant store ──────────────────────────────────────────────── */

export interface StorePageRow {
  id: string;
  slug: string;
  title: string;
  status: LandingStatus;
  thumbnail?: string | null;
  priceFrom?: Money | null;
  countryCode: string;
  storeVisible: boolean;
  storeSort: number;
}

export interface StoreSettings {
  /** 135 — one store per country. Null id = a store being created. */
  id?: string | null;
  countryId?: number | null;
  stores: { id: string; name: string; slug: string; countryName?: string | null }[];
  freeCountries: { id: number; name: string; code: string }[];
  /** 104 — products open as standalone landing pages (no cart). */
  landingMode?: boolean;
  /** 104 — ISO codes allowed to see the store; empty = everyone. */
  allowedCountries?: string[];
  slug?: string | null;
  name?: string | null;
  mark?: string | null;
  tagline?: string | null;
  about?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  brandColor: string;
  /** 087 — storefront theme key (see `components/store-hub/themes.ts`). */
  theme: string;
  locale: LandingLocale;
  whatsapp?: string | null;
  active: boolean;
  /** 114 — full access: saves publish without review. */
  trusted?: boolean;
  exists: boolean;
  publicUrl?: string | null;
  pages: StorePageRow[];
  /** 084 — the effective home-page layout (saved, or generated). */
  layout: StoreLayout;
  /** 084 — categories this seller's live products are in. */
  categories: StoreCategory[];
  /** 085 — store-wide ad pixels. */
  pixels: LandingPixel[];
  /** 085 — the hub's overview numbers (last 30 days). */
  stats: StoreStats;
}

export interface StoreStats {
  views30d: number;
  leads30d: number;
  orders30d: number;
  openLeads: number;
  revenue30d: Money[];
  livePages: number;
  pendingPages: number;
}

export interface StoreCategory {
  id: number;
  slug: string;
  /** What shoppers see: the seller's own name if set, else the original. */
  name: string;
  /** 105 — the catalogue name ("reset" returns to it). */
  originalName?: string;
  /** 105 — the seller's own name for this store only; null = none. */
  customName?: string | null;
  image?: string | null;
  count: number;
  /** 085 — shown on the store. */
  visible: boolean;
}

export type StoreSectionType =
  | "best_sellers"
  | "new_arrivals"
  | "categories"
  | "category_row"
  | "banner"
  | "double_banner"
  | "features"
  | "testimonials"
  // 089 — the blocks the theme references carry
  | "slider"
  | "triple_banner"
  | "brands"
  | "image_tiles"
  | "story"
  | "rich_text"
  | "faq"
  | "countdown"
  | "product_tabs";

export interface StoreSlide {
  image: string;
  eyebrow?: string | null;
  title?: string | null;
  subtitle?: string | null;
  cta?: string | null;
  href?: string | null;
}

export interface StoreSection {
  type: StoreSectionType;
  title?: string | null;
  subtitle?: string | null;
  categoryId?: number | null;
  limit?: number | null;
  banners?: StoreSlide[] | null;
  /** 089 — story / text block paragraph (plain text). */
  text?: string | null;
  /** 089 — FAQ entries. */
  faq?: { q: string; a: string }[] | null;
  /** 089 — countdown end, ISO 8601. */
  endsAt?: string | null;
  /** 089 — countdown button. */
  cta?: string | null;
  href?: string | null;
}

export interface StoreLayout {
  announcement?: string | null;
  heroSlides: StoreSlide[];
  features: { icon: string; title: string; sub: string }[];
  sections: StoreSection[];
  testimonials: { name: string; text: string; rating: number }[];
  socials: {
    instagram?: string | null;
    tiktok?: string | null;
    snapchat?: string | null;
    x?: string | null;
    facebook?: string | null;
    youtube?: string | null;
  };
  buttonColor: string;
  accentColor: string;
  generated: boolean;
}

/** 135 — which of the merchant's stores the screen is on: `?store=<id|new>`. */
export function currentStoreId(): string | undefined {
  if (typeof window === "undefined") return undefined;
  const v = new URLSearchParams(window.location.search).get("store");
  return v && /^(\d+|new)$/.test(v) ? v : undefined;
}

const STORE_FIELDS = `
  id countryId stores { id name slug countryName } freeCountries { id name code }
  slug name mark tagline about logoUrl bannerUrl brandColor theme locale whatsapp
  active trusted exists publicUrl landingMode allowedCountries
  categories { id slug name originalName customName image count visible }
  pixels { platform id label }
  stats {
    views30d leads30d orders30d openLeads livePages pendingPages
    revenue30d { amount currencyCode currencySymbol }
  }
  layout {
    announcement generated buttonColor accentColor
    heroSlides { image eyebrow title subtitle cta href }
    features { icon title sub }
    sections { type title subtitle categoryId limit banners { image eyebrow title subtitle cta href } text faq { q a } endsAt cta href }
    testimonials { name text rating }
    socials { instagram tiktok snapchat x facebook youtube }
  }
  pages {
    id slug title status thumbnail countryCode storeVisible storeSort
    priceFrom { amount currencyCode currencySymbol }
  }`;

export async function fetchStoreSettings(merchantId?: string): Promise<StoreSettings> {
  const res = await gql<{ storeSettings: StoreSettings }>(
    `query StoreSettings($merchantId: String, $storeId: String) { storeSettings(merchantId: $merchantId, storeId: $storeId) { ${STORE_FIELDS} } }`,
    { merchantId: merchantId || undefined, storeId: currentStoreId() },
    { auth: true },
  );
  return res.storeSettings;
}

/**
 * 088 — the store document the storefront renders (the API's public `Store`
 * shape), for the editor's LIVE PREVIEW: the saved store, live or still in
 * review. The editor merges unsaved edits into it and posts it to the real
 * storefront running in a frame. Typed loosely on purpose — the dashboard only
 * edits the fields below and passes everything else through untouched.
 */
export interface StorePreviewDoc {
  slug: string;
  name: string;
  mark: string;
  tagline?: string | null;
  logoUrl?: string | null;
  brandColor: string;
  theme: string;
  locale: LandingLocale;
  layout: StoreLayout;
  [k: string]: unknown;
}

const PREVIEW_MONEY = "{ amount currencyCode currencySymbol }";
const PREVIEW_IMG = "{ url alt width height blurDataURL }";
const PREVIEW_SLIDE = "{ image eyebrow title subtitle cta href }";

export async function fetchStorePreview(merchantId?: string): Promise<StorePreviewDoc> {
  const res = await gql<{ storePreview: StorePreviewDoc }>(
    `query StorePreview($merchantId: String, $storeId: String) { storePreview(merchantId: $merchantId, storeId: $storeId) {
      slug name mark tagline about logoUrl bannerUrl brandColor theme locale whatsapp
      products {
        pageId slug title badge countryCode inStock freeShipping offerQty
        categoryId skuCount defaultSkuCode ordersCount createdAt
        image ${PREVIEW_IMG} hoverImage ${PREVIEW_IMG}
        price ${PREVIEW_MONEY} compareAtPrice ${PREVIEW_MONEY} offerTotal ${PREVIEW_MONEY}
        offers { qty total label }
      }
      categories { id slug name image count }
      pixels { platform id label }
      layout {
        announcement generated buttonColor accentColor
        heroSlides ${PREVIEW_SLIDE}
        features { icon title sub }
        sections { type title subtitle categoryId limit banners ${PREVIEW_SLIDE} text faq { q a } endsAt cta href }
        testimonials { name text rating }
        socials { instagram tiktok snapchat x facebook youtube }
      }
    } }`,
    { merchantId: merchantId || undefined, storeId: currentStoreId() },
    { auth: true },
  );
  return res.storePreview;
}

export interface SaveStoreInput {
  storeId?: string;
  countryId?: number;
  /** Products open as one-page landing pages. */
  landingMode?: boolean;
  merchantId?: string;
  slug: string;
  name: string;
  mark?: string;
  tagline?: string;
  about?: string;
  logoUrl?: string;
  bannerUrl?: string;
  brandColor: string;
  /** 087 — omit to keep the saved theme. */
  theme?: string;
  locale: LandingLocale;
  whatsapp?: string;
  pages: { id: string; visible: boolean }[];
  /** 084 — omit to keep the saved layout. */
  layout?: Omit<StoreLayout, "generated">;
  resetLayout?: boolean;
  /** 085 — omit to keep the saved pixels. */
  pixels?: LandingPixel[];
}

/** 085 — one-click show/hide + order of products on the store. */
export async function setStorePages(
  pages: { id: string; visible: boolean }[],
  merchantId?: string,
): Promise<void> {
  await gql<{ setStorePages: boolean }>(
    `mutation SetStorePages($input: StorePagesInput!) { setStorePages(input: $input) }`,
    { input: { merchantId: merchantId || undefined, storeId: currentStoreId(), pages } },
    { auth: true },
  );
}

/** 085 — one-click show/hide + order of categories on the store. */
export async function setStoreCategories(
  categories: { id: number; visible: boolean; name?: string | null }[],
  merchantId?: string,
): Promise<void> {
  await gql<{ setStoreCategories: boolean }>(
    `mutation SetStoreCategories($input: StoreCategoriesInput!) { setStoreCategories(input: $input) }`,
    { input: { merchantId: merchantId || undefined, storeId: currentStoreId(), categories } },
    { auth: true },
  );
}

export async function saveStore(input: SaveStoreInput): Promise<StoreSettings> {
  const res = await gql<{ saveStore: StoreSettings }>(
    `mutation SaveStore($input: SaveStoreInput!) { saveStore(input: $input) { ${STORE_FIELDS} } }`,
    { input },
    { auth: true },
  );
  return res.saveStore;
}

export async function setStoreTrusted(merchantId: string, trusted: boolean, storeId?: string): Promise<void> {
  await gql<{ setStoreTrusted: boolean }>(
    `mutation SetStoreTrusted($merchantId: String!, $trusted: Boolean!, $storeId: String) {
       setStoreTrusted(merchantId: $merchantId, trusted: $trusted, storeId: $storeId)
     }`,
    { merchantId, trusted, storeId: storeId ?? currentStoreId() },
    { auth: true },
  );
}

export async function setStoreActive(merchantId: string, active: boolean, storeId?: string): Promise<void> {
  await gql<{ setStoreActive: boolean }>(
    `mutation SetStoreActive($merchantId: String!, $active: Boolean!, $storeId: String) {
       setStoreActive(merchantId: $merchantId, active: $active, storeId: $storeId)
     }`,
    { merchantId, active, storeId: storeId ?? currentStoreId() },
    { auth: true },
  );
}

/* ── 086 — staff: every merchant's store ──────────────────────────────────── */

export interface StoreRow {
  id: string;
  countryName?: string | null;
  merchantId: string;
  merchantName?: string | null;
  slug: string;
  name: string;
  logoUrl?: string | null;
  brandColor: string;
  active: boolean;
  trusted?: boolean;
  publicUrl?: string | null;
  livePages: number;
  pendingPages: number;
  createdAt: string;
}

export async function fetchStores(q: URLSearchParams): Promise<TablePage<StoreRow>> {
  const active = q.get("active");
  const res = await gql<{ stores: { rows: StoreRow[]; pageInfo: TablePage<StoreRow>["pageInfo"] } }>(
    `query Stores($page: Int, $perPage: Int, $search: String, $active: Boolean) {
       stores(page: $page, perPage: $perPage, search: $search, active: $active) {
         rows { id countryName merchantId merchantName slug name logoUrl brandColor active trusted publicUrl livePages pendingPages createdAt }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      search: q.get("search") || undefined,
      active: active === "1" ? true : active === "0" ? false : undefined,
    },
    { auth: true },
  );
  return res.stores;
}

/* ── 090 — My Store → Domain ──────────────────────────────────────────────── */

export type StoreDomainStatus = "pending" | "active" | "failed";

export interface StoreDomain {
  hostname: string;
  status: StoreDomainStatus;
  sslStatus: string | null;
  lastError: string | null;
  checkedAt: string | null;
  /** 103 — when DNS TXT ownership was proven (null = not yet). */
  verifiedAt: string | null;
  /** 103 — the ownership TXT record: full name + value. */
  txtName: string;
  txtValue: string;
  /** The CNAME record's Name as typed at the DNS provider (`www`, `shop`, `@`). */
  recordName: string;
  apex: boolean;
}

export interface StoreDomainInfo {
  enabled: boolean;
  subdomainUrl: string | null;
  cnameTarget: string | null;
  homeUrl: string | null;
  domain: StoreDomain | null;
}

const DOMAIN_FIELDS = `enabled subdomainUrl cnameTarget homeUrl
  domain { hostname status sslStatus lastError checkedAt verifiedAt txtName txtValue recordName apex }`;

export async function fetchStoreDomain(merchantId?: string): Promise<StoreDomainInfo> {
  const res = await gql<{ storeDomain: StoreDomainInfo }>(
    `query StoreDomain($merchantId: String, $storeId: String) { storeDomain(merchantId: $merchantId, storeId: $storeId) { ${DOMAIN_FIELDS} } }`,
    { merchantId: merchantId || undefined, storeId: currentStoreId() },
    { auth: true },
  );
  return res.storeDomain;
}

export async function connectStoreDomain(hostname: string, merchantId?: string): Promise<StoreDomainInfo> {
  const res = await gql<{ connectStoreDomain: StoreDomainInfo }>(
    `mutation ConnectStoreDomain($input: ConnectStoreDomainInput!) { connectStoreDomain(input: $input) { ${DOMAIN_FIELDS} } }`,
    { input: { hostname, merchantId: merchantId || undefined, storeId: currentStoreId() } },
    { auth: true },
  );
  return res.connectStoreDomain;
}

export async function checkStoreDomain(merchantId?: string): Promise<StoreDomainInfo> {
  const res = await gql<{ checkStoreDomain: StoreDomainInfo }>(
    `mutation CheckStoreDomain($merchantId: String, $storeId: String) { checkStoreDomain(merchantId: $merchantId, storeId: $storeId) { ${DOMAIN_FIELDS} } }`,
    { merchantId: merchantId || undefined, storeId: currentStoreId() },
    { auth: true },
  );
  return res.checkStoreDomain;
}

export async function deleteStore(merchantId?: string): Promise<void> {
  await gql<{ deleteStore: boolean }>(
    `mutation DeleteStore($merchantId: String, $storeId: String) { deleteStore(merchantId: $merchantId, storeId: $storeId) }`,
    { merchantId: merchantId || undefined, storeId: currentStoreId() },
    { auth: true },
  );
}

export async function removeStoreDomain(merchantId?: string): Promise<StoreDomainInfo> {
  const res = await gql<{ removeStoreDomain: StoreDomainInfo }>(
    `mutation RemoveStoreDomain($merchantId: String, $storeId: String) { removeStoreDomain(merchantId: $merchantId, storeId: $storeId) { ${DOMAIN_FIELDS} } }`,
    { merchantId: merchantId || undefined, storeId: currentStoreId() },
    { auth: true },
  );
  return res.removeStoreDomain;
}

/* ── 103 — phone blocklist + abuse reports ────────────────────────────────── */

export interface BlockedPhone {
  id: string;
  merchantId: string | null;
  phone: string;
  reason: string | null;
  createdAt: string;
}

export async function fetchBlockedPhones(p: {
  merchantId?: string;
  platform?: boolean;
  search?: string;
  page?: number;
}): Promise<{ rows: BlockedPhone[]; pageInfo: TablePage<BlockedPhone>["pageInfo"] }> {
  const res = await gql<{
    blockedPhones: { rows: BlockedPhone[]; pageInfo: TablePage<BlockedPhone>["pageInfo"] };
  }>(
    `query BlockedPhones($merchantId: String, $platform: Boolean, $search: String, $page: Int) {
       blockedPhones(merchantId: $merchantId, platform: $platform, search: $search, page: $page, perPage: 25) {
         rows { id merchantId phone reason createdAt }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      merchantId: p.merchantId || undefined,
      platform: p.platform ?? false,
      search: p.search || undefined,
      page: p.page ?? 1,
    },
    { auth: true },
  );
  return res.blockedPhones;
}

export async function blockPhone(input: {
  merchantId?: string;
  platform?: boolean;
  phoneCode: string;
  phone: string;
  reason?: string;
}): Promise<void> {
  await gql<{ blockPhone: boolean }>(
    `mutation BlockPhone($input: BlockPhoneInput!) { blockPhone(input: $input) }`,
    { input: { ...input, merchantId: input.merchantId || undefined, platform: input.platform ?? false } },
    { auth: true },
  );
}

export async function unblockPhone(id: string): Promise<void> {
  await gql<{ unblockPhone: boolean }>(
    `mutation UnblockPhone($id: ID!) { unblockPhone(id: $id) }`,
    { id },
    { auth: true },
  );
}

/* ── 104 — store protection + automatic abuse blocks ──────────────────────── */

export async function setStoreProtection(input: {
  merchantId?: string;
  landingMode: boolean;
  allowedCountries: string[];
}): Promise<StoreSettings> {
  const res = await gql<{ setStoreProtection: StoreSettings }>(
    `mutation SetStoreProtection($input: StoreProtectionInput!) {
       setStoreProtection(input: $input) { ${STORE_FIELDS} }
     }`,
    { input: { ...input, merchantId: input.merchantId || undefined, storeId: currentStoreId() } },
    { auth: true },
  );
  return res.setStoreProtection;
}

export interface AbuseBlock {
  id: string;
  kind: "phone" | "device" | "fp" | "ip";
  value: string;
  mode: "block" | "challenge";
  reason: string;
  strike: number;
  until: string | null;
  merchantId: string | null;
  createdAt: string;
}

export async function fetchAbuseBlocks(p: { merchantId?: string; all?: boolean; page?: number }): Promise<{
  rows: AbuseBlock[];
  pageInfo: TablePage<AbuseBlock>["pageInfo"];
}> {
  const res = await gql<{ abuseBlocks: { rows: AbuseBlock[]; pageInfo: TablePage<AbuseBlock>["pageInfo"] } }>(
    `query AbuseBlocks($merchantId: String, $all: Boolean, $page: Int) {
       abuseBlocks(merchantId: $merchantId, all: $all, page: $page, perPage: 50) {
         rows { id kind value mode reason strike until merchantId createdAt }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    { merchantId: p.merchantId || undefined, all: p.all ?? false, page: p.page ?? 1 },
    { auth: true },
  );
  return res.abuseBlocks;
}

export async function liftAbuseBlock(id: string): Promise<void> {
  await gql<{ liftAbuseBlock: boolean }>(`mutation LiftAbuseBlock($id: ID!) { liftAbuseBlock(id: $id) }`, { id }, { auth: true });
}

/* ── 105 — store billing (subscription + fees) ─────────────────────────────── */

export interface StoreBillingCharge {
  id: string;
  kind: "orders" | "monthly";
  plan: string;
  amount: string;
  orders: number;
  freeOrders: number;
  note: string;
  createdAt: string;
}

export interface StoreBilling {
  plan: "default" | "per_order" | "monthly";
  amount: string;
  rate: string;
  nextChargeAt?: string | null;
  startedAt?: string | null;
  freePerDay: number;
  todayOrders: number;
  todayFree: number;
  monthFees: string;
  totalFees: string;
  charges: StoreBillingCharge[];
}

export async function fetchStoreBilling(merchantId?: string): Promise<StoreBilling> {
  const res = await gql<{ storeBilling: StoreBilling }>(
    `query StoreBilling($merchantId: String) {
       storeBilling(merchantId: $merchantId) {
         plan amount rate nextChargeAt startedAt freePerDay todayOrders todayFree monthFees totalFees
         charges { id kind plan amount orders freeOrders note createdAt }
       }
     }`,
    { merchantId: merchantId || undefined },
    { auth: true },
  );
  return res.storeBilling;
}

export async function setStorePlan(
  merchantId: string,
  plan: "default" | "per_order" | "monthly",
  amount?: string,
): Promise<void> {
  await gql<{ setStorePlan: boolean }>(
    `mutation SetStorePlan($input: SetStorePlanInput!) { setStorePlan(input: $input) }`,
    { input: { merchantId, plan, amount } },
    { auth: true },
  );
}
