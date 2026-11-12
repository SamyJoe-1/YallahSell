import { reportFault } from "./log";
import { refusalFrom } from "./order-guard";
import { graphqlUrl } from "./site";
import type { Money, SkuSelection, VarietyGroup } from "./catalog";
import { LANDING_FIXTURES } from "./landing.fixtures";

/**
 * COD landing pages — the customer-facing conversion page.
 *
 * ── WHAT THIS IS NOT ────────────────────────────────────────────────────────
 * `/product/[slug]` is the SELLER's deal sheet: trader price, cost to door,
 * suggested resale range, ROI calculator. This is the opposite audience — the
 * end customer a seller sends traffic to, who has never heard of a margin and
 * must never see one. Nothing in the types below carries seller economics, and
 * that is a security boundary, not a styling choice: a landing page that
 * accidentally serialised `traderPrice` into its payload would publish every
 * merchant's buy price to their own customers.
 *
 * For the same reason the word "SKU" appears nowhere a customer can read. The
 * customer picks a VARIETY ("colour: burgundy"); the SKU code behind it is
 * carried through submission and never rendered.
 *
 * ── MERCHANT-OWNED VS PLATFORM-OWNED ────────────────────────────────────────
 * Almost everything here is merchant content: title, badge, trust strip, FAQ,
 * palette, which blocks appear and in what order. What the merchant CANNOT
 * remove is the order form, the price, and the payment method — `LandingFlags`
 * has no switch for them, deliberately. A block a merchant can delete is a
 * block that will eventually be deleted by accident on a page we are serving
 * to their traffic.
 *
 * Fixed UI chrome (field labels, "Total", "Free") comes from `lib/i18n`, so
 * the merchant writes content and never re-translates the form.
 */

// ── Types (mirror backend/src/landing/landing.models.ts once it exists) ──────

export type LandingLocale = "ar" | "en";

/**
 * Per-merchant palette. Two values per role because the page renders in the
 * VISITOR's colour scheme, not the merchant's — a brand hue picked against
 * white is routinely unreadable on a dark ground, so the merchant's editor
 * resolves both and stores both rather than letting the page guess one.
 */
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

/**
 * One buyable combination.
 *
 * `varietyKey` is the SAME canonical encoding as the catalogue's — keys sorted,
 * `key:value` joined with `|` — so `lib/variants` resolves this page's picker
 * with the exact code that resolves the seller's. See `canonicalKey`.
 */
export interface LandingSku {
  id: string;
  /** Carried into the order payload; never rendered. */
  code: string;
  varietyKey: string;
  selection: SkuSelection[];
  price: Money;
  compareAtPrice?: Money | null;
  inStock: boolean;
  /** Index into `LandingPage.images`, so a variety switch moves the gallery. */
  imageIndex?: number | null;
}

export interface LandingTrustItem {
  icon: LandingIcon;
  title: string;
  sub: string;
}

export interface LandingPayment {
  value: string;
  title: string;
  sub: string;
  tag?: string | null;
}

export interface LandingReviews {
  score: string;
  count: string;
  items: { name: string; text: string }[];
}

/** Rich text is sanitised server-side; see `LandingDetails`. */
export interface LandingDetail {
  icon: LandingIcon;
  title: string;
  html: string;
}

/**
 * Extra structure the `editorial` template renders; ignored by the others.
 *
 * `tiers` is deliberately generic rather than "fragrance notes": a premium
 * product almost always has ONE ordered breakdown that is the real reason
 * someone pays the price — a perfume's top/heart/base, a watch's
 * complications, a rug's knot count and dye source. Rendering that structure
 * honestly is what separates a premium page from a cheap one with a bigger
 * font, so it is typed as content rather than left to free HTML.
 *
 * It is optional on purpose: a merchant who has nothing structured to say
 * gets the rest of the template, not an empty scaffold with headings over
 * blank rows.
 */
export interface LandingEditorial {
  /** Small letterspaced line above the title — house name, collection, year. */
  eyebrow: string;
  tiers: { label: string; values: string[] }[];
  /** One paragraph. Not rich text — the editorial measure is the design. */
  story: string;
  facts: { label: string; value: string }[];
}

export type LandingIcon =
  | "truck"
  | "return"
  | "cash"
  | "shield"
  | "bolt"
  | "leaf"
  | "list"
  | "bag"
  | "star"
  | "help";

/**
 * Which blocks render, and in what order.
 *
 * Note what is absent: there is no `form`, `price` or `payment` switch. Those
 * are the page's reason to exist and the merchant does not get to turn them
 * off (see the header comment).
 */
export interface LandingFlags {
  rail: boolean;
  trust: boolean;
  urgency: boolean;
  reviews: boolean;
  details: boolean;
  stickyBar: boolean;
  /** Tapping the photo opens the form. */
  tapToForm: boolean;
  /** Form above the gallery — for warm traffic that already decided. */
  formFirst: boolean;
}

/**
 * Which React tree renders this page. Not a CSS skin of one layout — the two
 * are structurally different:
 *
 * - `card`   the deal-sheet gallery: swipeable photos, a variety picker,
 *            trust strip, reviews, collapsed FAQ, a sticky buy bar. Right for
 *            a product with real choices to explain.
 * - `flyer`  a stack of full-bleed marketing images — the merchant's own ad
 *            creative, one under the other — with every image linking straight
 *            to a short order form below. No gallery, no variety engine, no
 *            sticky bar: the images already made the pitch. Right for a single
 *            fixed offer sold off a pre-made poster.
 * - `editorial`
 *            a type-led lookbook: alternating full-bleed colour FIELDS instead
 *            of cards, a classical-naskh display face, an oversized editorial
 *            price, and structural room for what a premium product actually
 *            has to say (a fragrance's note pyramid, a watch's movement).
 *            Right for high-ticket COD — oud, jewellery, premium skincare —
 *            where a discount-poster treatment actively destroys the price.
 *
 * A merchant picks one per page, not per product — the same product could have
 * a `card` page for cold traffic and a `flyer` page for a Reels ad that already
 * shows the thing in use.
 */
export type LandingTemplate = "card" | "flyer" | "editorial" | "minimal";

export interface LandingPage {
  id: string;
  slug: string;
  template: LandingTemplate;
  locale: LandingLocale;
  merchantName: string;
  /** One or two characters for the mark; never an uploaded logo on the LCP path. */
  merchantMark: string;
  theme: LandingTheme;

  title: string;
  badge?: string | null;
  /** Ordered; index 0 is the LCP image and the only one fetched eagerly. */
  images: LandingImage[];

  varieties: VarietyGroup[];
  skus: LandingSku[];

  trust: LandingTrustItem[];
  payments: LandingPayment[];
  cities: string[];
  phoneCodes: string[];
  defaultPhoneCode: string;

  reviews?: LandingReviews | null;
  details: LandingDetail[];
  /** Only read when `template === "editorial"`. */
  editorial?: LandingEditorial | null;
  footerHtml: string;

  /** ISO instant. Null = no countdown, whatever `flags.urgency` says. */
  offerEndsAt?: string | null;
  freeShipping: boolean;
  flags: LandingFlags;
  /** Merchant overrides for otherwise-translated chrome. Sparse by design. */
  copy?: Partial<Record<LandingCopyKey, string>> | null;
  /** The seller's ad pixels. Empty is the common case and renders nothing. */
  pixels: LandingPixel[];

  /**
   * 083 — the quantity ladder, "2 for 349". `total` is the WHOLE bundle price;
   * the server prices the order from the same rungs, never from the client.
   */
  offers: LandingOffer[];
  /** International digits, no '+'. Null = no chat button. */
  whatsapp?: string | null;
  thankYouMessage?: string | null;
  /** The seller's live store, when he has one. */
  store?: { slug: string; name: string } | null;
}

export interface LandingOffer {
  qty: number;
  total: string;
  label?: string | null;
}

export type LandingCopyKey =
  | "orderTitle"
  | "orderPill"
  | "urgencyLabel"
  | "submit"
  | "tapHint"
  | "barCta";

/**
 * One of the seller's ad-platform ids (041).
 *
 * PUBLIC by necessity: a browser pixel is a client-side beacon and its id is
 * visible to anyone who opens the network tab. Nothing here is a credential —
 * see `components/landing/Pixels.tsx` for what is and is not done with them.
 */
export interface LandingPixel {
  platform:
    | "tiktok"
    | "meta"
    | "google_ads"
    | "ga4"
    | "snapchat"
    | "pinterest"
    | "linkedin";
  id: string;
  /** Google Ads only — the conversion label. Null on every other platform. */
  label?: string | null;
}

export interface LandingImage {
  url: string;
  alt: string;
  /** Intrinsic size — required, so the gallery never reflows on load. */
  width: number;
  height: number;
  /** Tiny inline placeholder; keeps the LCP slot painted on a slow connection. */
  blurDataURL?: string | null;
}

// ── Transport ────────────────────────────────────────────────────────────────

export const LANDING_TAG = "landing:page";

/**
 * Six hours, matching the catalogue's long window.
 *
 * TTL is NOT the freshness mechanism here either (doctrine §5.1): a merchant
 * publishing an edit fires /api/revalidate with `LANDING_TAG`, so the change is
 * live immediately. This ceiling only bounds the damage of a missed
 * invalidation on a page that, unlike the seller catalogue, is the target of
 * paid traffic — a stale price on an ad-funded page costs real money.
 */
const WINDOW_LONG = 21_600;

const LANDING_QUERY = `
  query LandingPage($slug: String!) {
    landingPage(slug: $slug) {
      id slug template locale merchantName merchantMark
      theme {
        brand brandDeep brandTint cta ctaHover
        brandDark brandDeepDark brandTintDark ctaDark ctaHoverDark
      }
      title badge
      images { url alt width height blurDataURL }
      varieties { key label kind values { value label hex hex2 image } }
      skus {
        id code varietyKey
        selection { key value }
        price { amount currencyCode currencySymbol }
        compareAtPrice { amount currencyCode currencySymbol }
        inStock imageIndex
      }
      trust { icon title sub }
      payments { value title sub tag }
      cities phoneCodes defaultPhoneCode
      reviews { score count items { name text } }
      details { icon title html }
      editorial {
        eyebrow story
        tiers { label values }
        facts { label value }
      }
      footerHtml offerEndsAt freeShipping
      flags {
        rail trust urgency reviews details stickyBar tapToForm formFirst
      }
      copy { orderTitle orderPill urgencyLabel submit tapHint barCta }
      pixels { platform id label }
      offers { qty total label }
      whatsapp thankYouMessage
      store { slug name }
    }
  }
`;

/**
 * One landing page, or null for an unknown or unpublished slug.
 *
 * The two are deliberately indistinguishable to the caller, exactly as
 * `fetchProduct` treats an unlisted product: a merchant's unpublished draft URL
 * must not be confirmable by probing.
 *
 * ── BACKEND STATUS ──────────────────────────────────────────────────────────
 * `landingPage` does not exist in the API yet — the schema for it is the one
 * decision still open (which blocks a merchant may edit drives the table
 * shape, and guessing it would mean a migration to undo). Until it ships this
 * reads `LANDING_FIXTURES`, gated on an env flag so the fallback cannot be
 * reached by accident in production. The query above is the exact contract the
 * resolver must satisfy; when it lands, delete the fixture branch and nothing
 * else in this file changes.
 */
export async function fetchLandingPage(slug: string): Promise<LandingPage | null> {
  if (process.env.NEXT_PUBLIC_LANDING_FIXTURES === "1") {
    return LANDING_FIXTURES[slug] ?? null;
  }

  try {
    const res = await fetch(graphqlUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: LANDING_QUERY, variables: { slug } }),
      next: { revalidate: WINDOW_LONG, tags: [LANDING_TAG, "catalog"] },
    });
    if (!res.ok) throw new Error(`Landing API ${res.status}`);
    const json = (await res.json()) as {
      data?: { landingPage: LandingPage | null };
      errors?: Array<{ message: string }>;
    };
    if (json.errors?.length) throw new Error(json.errors[0].message);
    return json.data?.landingPage ?? null;
  } catch (e) {
    reportFault({
      code: "LANDING_PAGE_UNAVAILABLE",
      message: e instanceof Error ? e.message : "Unknown error",
      route: `/lp/${slug}`,
      source: "products-frontend:landing",
    });
    // Rethrow. A null here would render "page not found" on what is really an
    // API outage — on a page a merchant is actively paying to send traffic to,
    // that turns an incident into silently burnt ad spend.
    throw e;
  }
}

// ── Order submission ─────────────────────────────────────────────────────────

export interface LandingOrderPayload {
  landingPageId: string;
  /** The resolved SKU. Never chosen on the client from a price. */
  skuCode: string;
  quantity: number;
  fullName: string;
  phoneCode: string;
  phone: string;
  city: string;
  address: string;
  paymentMethod: string;
  /** Client-generated, stable across retries — see below. */
  idempotencyKey: string;
  /** 103 — Cloudflare Turnstile token (single use). */
  captchaToken?: string | null;
  /** 104 — browser identity for the abuse engine (see lib/order-guard.ts). */
  deviceId?: string;
  fingerprint?: string;
  /**
   * Read from the URL the ad dropped the customer on. A MAP here because that
   * is what `readUtm` produces and what a caller thinks in; it is converted to
   * the API's `[{key, value}]` list inside `submitLandingOrder`, because
   * GraphQL has no arbitrary-map scalar and inventing one would mean an input
   * nothing validates.
   */
  utm?: Record<string, string> | null;
}

const ORDER_MUTATION = `
  mutation SubmitLandingOrder($input: LandingOrderInput!) {
    submitLandingOrder(input: $input) { id duplicate }
  }
`;

/**
 * Place a COD order.
 *
 * IDEMPOTENCY IS NOT OPTIONAL (doctrine §6). The customer is on a phone, on a
 * flaky connection, tapping a button whose response they cannot see. Without a
 * client-generated key held stable across retries, one buyer produces three
 * orders and a call-center agent phones them three times. The key is minted
 * once per form instance, not per submit.
 *
 * PRICE IS NOT IN THE PAYLOAD. The server re-derives it from `skuCode`. A
 * client-supplied price on a public endpoint is an invitation to order a
 * 400-riyal product for 4.
 *
 * Never routed through the cached `gql` helper: a mutation must not be cached
 * and must not be replayable by a tag revalidation.
 */
export async function submitLandingOrder(
  payload: LandingOrderPayload,
): Promise<{ id: string; duplicate: boolean }> {
  const res = await fetch(graphqlUrl(), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": payload.idempotencyKey,
    },
    cache: "no-store",
    body: JSON.stringify({
      query: ORDER_MUTATION,
      variables: {
        input: {
          ...payload,
          utm: payload.utm
            ? Object.entries(payload.utm).map(([key, value]) => ({ key, value }))
            : null,
        },
      },
    }),
  });
  const json = (await res.json()) as {
    data?: { submitLandingOrder: { id: string; duplicate: boolean } };
    errors?: Array<{ message: string; extensions?: { details?: { reason?: string; whatsapp?: string | null } } }>;
  };
  // Surface the server's message verbatim — these are the deliberate,
  // customer-safe validation strings from the DTO, not internals. 104: typed,
  // so the form can tell a challenge / limit / block apart.
  if (json.errors?.length) throw refusalFrom(json.errors[0]);
  if (!json.data) throw new Error("No response from the order API");
  return json.data.submitLandingOrder;
}

// ── 083: funnel beacons ──────────────────────────────────────────────────────

/**
 * Fire-and-forget GraphQL POST for the two funnel beacons below. Never throws
 * and never blocks the page: a broken counter must be invisible to a customer
 * on a paid landing page. `keepalive` lets a beacon sent as the tab closes
 * still reach the server.
 */
function beacon(query: string, variables: Record<string, unknown>): void {
  try {
    void fetch(graphqlUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      keepalive: true,
      body: JSON.stringify({ query, variables }),
    }).catch(() => undefined);
  } catch {
    /* best-effort */
  }
}

/** One page view, counted server-side (bots and floods dropped there). */
export function trackLandingView(landingPageId: string): void {
  beacon(
    `mutation($id: String!) { trackLandingView(landingPageId: $id) }`,
    { id: landingPageId },
  );
}

export interface LandingLeadPayload {
  landingPageId: string;
  /** The form's idempotency key — the same form's order converts this lead. */
  sessionKey: string;
  fullName?: string;
  phoneCode: string;
  phone: string;
  city?: string;
  address?: string;
  skuCode?: string;
  quantity: number;
  utm?: Record<string, string> | null;
  /** 104 — a blocked device's captures are dropped server-side. */
  deviceId?: string;
}

/**
 * An abandoned-checkout capture: the customer typed a usable phone number.
 * Upserted server-side by `sessionKey`, so re-sending as fields fill is one row.
 */
export function captureLandingLead(p: LandingLeadPayload): void {
  beacon(
    `mutation($input: LandingLeadInput!) { captureLandingLead(input: $input) }`,
    {
      input: {
        ...p,
        utm: p.utm ? Object.entries(p.utm).map(([key, value]) => ({ key, value })) : null,
      },
    },
  );
}

// The merchant store (083/084) lives in `lib/store.ts`.

/**
 * 083 — the merchant stores and their listed landing pages, for the sitemap.
 * Degrades to empty: a sitemap that 500s teaches Google to fetch it less often.
 */
export async function fetchStoreSitemap(): Promise<Array<{ path: string; updatedAt: string }>> {
  try {
    const res = await fetch(graphqlUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: "{ storeSitemap { path updatedAt } }" }),
      next: { revalidate: 3600, tags: [LANDING_TAG] },
    });
    if (!res.ok) throw new Error(`Store sitemap API ${res.status}`);
    const json = (await res.json()) as {
      data?: { storeSitemap: Array<{ path: string; updatedAt: string }> };
      errors?: Array<{ message: string }>;
    };
    if (json.errors?.length) throw new Error(json.errors[0].message);
    return json.data?.storeSitemap ?? [];
  } catch (e) {
    reportFault({
      code: "STORE_SITEMAP_UNAVAILABLE",
      message: e instanceof Error ? e.message : "Unknown error",
      route: "/sitemap.xml",
      source: "products-frontend:store",
    });
    return [];
  }
}
