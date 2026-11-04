import { reportFault } from "./log";
import { graphqlUrl, SITE } from "./site";
import { refusalFrom } from "./order-guard";
import { storeLink, storeRoute } from "./store-host";
import type { Money } from "./catalog";
import {
  LANDING_TAG,
  type LandingImage,
  type LandingLocale,
  type LandingOffer,
  type LandingPixel,
} from "./landing";

/**
 * The merchant STORE (083/084) — `/s/[store]`.
 *
 * A seller's shop: home page, category pages, a product page per landing
 * page, a cart and a COD checkout. Every product IS one of his live landing
 * pages; the cart is several of them, and the checkout writes ordinary orders
 * through the same server-side pricing as the single-page form.
 *
 * Nothing in these types carries seller economics. Same boundary as
 * `lib/landing.ts`.
 */

export interface StoreProduct {
  pageId: string;
  slug: string;
  title: string;
  badge?: string | null;
  image?: LandingImage | null;
  hoverImage?: LandingImage | null;
  price: Money;
  compareAtPrice?: Money | null;
  inStock: boolean;
  countryCode: string;
  offerQty?: number | null;
  offerTotal?: Money | null;
  offers: LandingOffer[];
  freeShipping: boolean;
  categoryId?: number | null;
  skuCount: number;
  /** Set when exactly one variety is sellable — the card can add directly. */
  defaultSkuCode?: string | null;
  ordersCount: number;
  createdAt: string;
}

export interface StoreCategory {
  id: number;
  slug: string;
  name: string;
  image?: string | null;
  count: number;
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
  // 089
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
  /** 089 */
  text?: string | null;
  faq?: { q: string; a: string }[] | null;
  endsAt?: string | null;
  cta?: string | null;
  href?: string | null;
}

export interface StoreLayout {
  announcement?: string | null;
  heroSlides: StoreSlide[];
  features: { icon: string; title: string; sub: string }[];
  sections: StoreSection[];
  testimonials: { name: string; text: string; rating: number }[];
  socials: Partial<Record<"instagram" | "tiktok" | "snapchat" | "x" | "facebook" | "youtube", string | null>>;
  buttonColor: string;
  accentColor: string;
  generated: boolean;
}

export interface Store {
  slug: string;
  /** 104 — products open as standalone landing pages; no cart. */
  landingMode: boolean;
  name: string;
  mark: string;
  tagline?: string | null;
  about?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  brandColor: string;
  /** 087 — theme key; `themeOf()` maps an unknown one to the base theme. */
  theme: string;
  locale: LandingLocale;
  whatsapp?: string | null;
  products: StoreProduct[];
  categories: StoreCategory[];
  layout: StoreLayout;
  /** 085 — store-wide ad pixels. */
  pixels: LandingPixel[];
  /** 090 — canonical home (own domain › subdomain › catalog `/s/<slug>`). */
  homeUrl?: string | null;
  /**
   * 090 — client-side, not from the API: the link base for THIS request —
   * `/s/<slug>` on the catalog host, '' on the store's own host. See
   * lib/store-host.ts.
   */
  base: string;
}

const MONEY = "{ amount currencyCode currencySymbol }";
const IMG = "{ url alt width height blurDataURL }";
const SLIDE = "{ image eyebrow title subtitle cta href }";

const STORE_QUERY = `
  query Store($slug: String!) {
    store(slug: $slug) {
      slug landingMode name mark tagline about logoUrl bannerUrl brandColor theme locale whatsapp homeUrl
      products {
        pageId slug title badge countryCode inStock freeShipping offerQty
        categoryId skuCount defaultSkuCode ordersCount createdAt
        image ${IMG} hoverImage ${IMG}
        price ${MONEY} compareAtPrice ${MONEY} offerTotal ${MONEY}
        offers { qty total label }
      }
      categories { id slug name image count }
      pixels { platform id label }
      layout {
        announcement generated buttonColor accentColor
        heroSlides ${SLIDE}
        features { icon title sub }
        sections { type title subtitle categoryId limit banners ${SLIDE} text faq { q a } endsAt cta href }
        testimonials { name text rating }
        socials { instagram tiktok snapchat x facebook youtube }
      }
    }
  }
`;

/**
 * One live store, or null (unknown and switched-off alike). Cached on the
 * `landing:page` tag: every landing-page or store write publishes it.
 * Rethrows on an API outage — a 404 for what is really an outage would read
 * as "this shop closed" to a customer who followed the seller's bio link.
 */
export async function fetchStore(param: string): Promise<Store | null> {
  // 090 — `param` is the route segment: `<slug>`, or `~<slug>` on a store host.
  const { slug, base } = storeRoute(param);
  try {
    const res = await fetch(graphqlUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: STORE_QUERY, variables: { slug } }),
      next: { revalidate: 21_600, tags: [LANDING_TAG] },
    });
    if (!res.ok) throw new Error(`Store API ${res.status}`);
    const json = (await res.json()) as {
      data?: { store: Omit<Store, "base"> | null };
      errors?: Array<{ message: string }>;
    };
    if (json.errors?.length) throw new Error(json.errors[0].message);
    const store = json.data?.store;
    if (!store) return null;
    // Links saved in the layout are `/s/<slug>/…`; on the store's own host
    // they map onto the clean base here, once, instead of in every renderer.
    const layout = base ? store.layout : remapHrefs(store.layout, (h) => storeLink(h, slug, base));
    return { ...store, layout, base };
  } catch (e) {
    reportFault({
      code: "STORE_UNAVAILABLE",
      message: e instanceof Error ? e.message : "Unknown error",
      route: `/s/${slug}`,
      source: "products-frontend:store",
    });
    throw e;
  }
}

/** Deep-copy `v`, passing every string `href` through `fn`. */
function remapHrefs<T>(v: T, fn: (href: string) => string): T {
  if (Array.isArray(v)) return v.map((x) => remapHrefs(x, fn)) as T;
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      out[k] = k === "href" && typeof x === "string" ? fn(x) : remapHrefs(x, fn);
    }
    return out as T;
  }
  return v;
}

/* ── Checkout ─────────────────────────────────────────────────────────────── */

export interface StoreOrderPayload {
  storeSlug: string;
  idempotencyKey: string;
  /** 103 — Cloudflare Turnstile token (single use). */
  captchaToken?: string | null;
  /** 104 — browser identity for the abuse engine (see lib/order-guard.ts). */
  deviceId?: string;
  fingerprint?: string;
  fullName: string;
  phoneCode: string;
  phone: string;
  city: string;
  address: string;
  items: { landingPageId: string; skuCode: string; quantity: number }[];
  utm?: Record<string, string> | null;
}

export interface StoreOrderResult {
  orderIds: string[];
  total: string;
  currencyCode: string;
  duplicate: boolean;
}

/** Never cached, never replayable by a tag revalidation. Prices are not sent. */
export async function submitStoreOrder(p: StoreOrderPayload): Promise<StoreOrderResult> {
  const res = await fetch(graphqlUrl(), {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": p.idempotencyKey },
    cache: "no-store",
    body: JSON.stringify({
      query: `mutation($input: StoreOrderInput!) {
        submitStoreOrder(input: $input) { orderIds total currencyCode duplicate }
      }`,
      variables: {
        input: {
          ...p,
          utm: p.utm ? Object.entries(p.utm).map(([key, value]) => ({ key, value })) : null,
        },
      },
    }),
  });
  const json = (await res.json()) as {
    data?: { submitStoreOrder: StoreOrderResult };
    errors?: Array<{ message: string; extensions?: { details?: { reason?: string; whatsapp?: string | null } } }>;
  };
  if (json.errors?.length) throw refusalFrom(json.errors[0]);
  if (!json.data) throw new Error("No response from the order API");
  return json.data.submitStoreOrder;
}

/** Checkout's city + dial-code lists: the first cart page's own (country-derived). */
export async function fetchCheckoutGeo(
  landingSlug: string,
): Promise<{ cities: string[]; phoneCodes: string[]; defaultPhoneCode: string } | null> {
  const res = await fetch(graphqlUrl(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      query: `query($s: String!) { landingPage(slug: $s) { cities phoneCodes defaultPhoneCode } }`,
      variables: { s: landingSlug },
    }),
  });
  const json = (await res.json()) as {
    data?: { landingPage: { cities: string[]; phoneCodes: string[]; defaultPhoneCode: string } | null };
  };
  return json.data?.landingPage ?? null;
}

/* ── Helpers shared by server and client components ──────────────────────── */

/** Percentage off, rounded, or null when there is no real discount. */
export function discountPct(price: Money, compare?: Money | null): number | null {
  if (!compare) return null;
  const p = Number(price.amount);
  const c = Number(compare.amount);
  if (!(c > p) || !(p > 0)) return null;
  return Math.round(((c - p) / c) * 100);
}

export function storeHref(store: string, path = ""): string {
  return `/s/${store}${path}`;
}

/** 090 — absolute canonical URL of a store page (for metadata / JSON-LD). */
export function storeCanonical(store: Pick<Store, "slug" | "homeUrl">, path = ""): string {
  const home = (store.homeUrl ?? `${SITE.url}/s/${store.slug}`).replace(/\/+$/, "");
  return `${home}${path}`;
}

const bestCache = new WeakMap<StoreProduct[], Set<string>>();
/**
 * 087 — the store's top sellers by real order count (zero-order products
 * never qualify): the themes' "best seller" tag. One per six products, at
 * least one, at most three — on a four-product shop a tag on three of them
 * would mean nothing. Memoised per products array, so a page full of cards
 * computes it once.
 */
export function bestSellerIds(products: StoreProduct[]): Set<string> {
  let hit = bestCache.get(products);
  if (!hit) {
    hit = new Set(
      products
        .filter((p) => p.ordersCount > 0)
        .sort((a, b) => b.ordersCount - a.ordersCount)
        .slice(0, Math.min(3, Math.max(1, Math.floor(products.length / 6))))
        .map((p) => p.pageId),
    );
    bestCache.set(products, hit);
  }
  return hit;
}
