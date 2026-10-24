/**
 * 087 — storefront themes.
 *
 * A theme is PRESENTATION ONLY. Every theme renders the same store document
 * (sections, banners, products, testimonials): what changes is which header,
 * product card, section heading, category block and footer draw it, the type
 * face, and a stylesheet (`public/store-themes/<id>.css`, linked only for the
 * store that uses it — five themes never cost a visitor more than one).
 *
 * Each theme mirrors one reference storefront's layout, proportions and
 * motion (measured from the live sites at 1440px and 375px). Brand marks,
 * photography and copy are never taken from them: those are the seller's.
 *
 * Keep `STORE_THEME_IDS` in step with `backend/src/landing/landing.store.themes.ts`.
 */

export const STORE_THEME_IDS = ["classic", "moonlight", "heritage", "blossom", "coral", "emerald", "petal", "blush", "velvet", "deals"] as const;
export type StoreThemeId = (typeof STORE_THEME_IDS)[number];

export interface StoreThemeSpec {
  id: StoreThemeId;
  /** Font variable (set on `.st` by `storeFontVars`) that leads the stack. */
  font: "tajawal" | "naskh" | "plex" | "almarai" | "cairo" | "messiri";
  /** Header layout. */
  header: "classic" | "drawer" | "search" | "center" | "overlay";
  /** Thin utility bar above the header (language, contact). */
  topbar: boolean;
  /** Where the store's announcement sits ("ticker": scrolling, inside the header). */
  announce: "top" | "under-header" | "after-hero" | "ticker";
  /** Product card. */
  card: "classic" | "shine" | "tile" | "salla";
  /** Section heading. */
  head: "classic" | "center-sub" | "start-arrows" | "start-more" | "center-lines";
  /** Product rows: wrapping grid, or a one-line slider with arrows. */
  rows: "grid" | "slider";
  /** The "categories" section. */
  cats: "circles" | "banners" | "big-circles" | "band-circles" | "tiles";
  footer: "classic" | "dark" | "brand" | "brand-round" | "light";
  /** Hero: inside the page gutter (rounded) or edge to edge. */
  hero: "inset" | "full";
  /** The stylesheet to link, or null for the base look. */
  css: string | null;
}

/** Bump when any `public/store-themes/*.css` changes — the files are cached immutable. */
const CSS_VERSION = "15";
const css = (id: string) => `/store-themes/${id}.css?v=${CSS_VERSION}`;

export const STORE_THEMES: Record<StoreThemeId, StoreThemeSpec> = {
  // The 084 storefront, unchanged.
  classic: {
    id: "classic",
    font: "tajawal",
    header: "classic",
    topbar: false,
    announce: "top",
    card: "classic",
    head: "classic",
    rows: "grid",
    cats: "circles",
    footer: "classic",
    hero: "inset",
    css: null,
  },
  // Full-width grey header with a labelled drawer menu and a centred logo;
  // white cards with a light sweep on hover, five to a slider; black footer.
  moonlight: {
    id: "moonlight",
    font: "naskh",
    header: "drawer",
    topbar: false,
    announce: "top",
    card: "shine",
    head: "center-sub",
    rows: "slider",
    cats: "circles",
    footer: "dark",
    hero: "inset",
    css: css("moonlight"),
  },
  // Cream page, tan utility bar, a big search field in the header, a ticker
  // under the hero; borderless image-tile cards; category banners; tan footer.
  heritage: {
    id: "heritage",
    font: "plex",
    header: "search",
    topbar: true,
    announce: "after-hero",
    card: "tile",
    head: "start-arrows",
    rows: "slider",
    cats: "banners",
    footer: "brand",
    hero: "full",
    css: css("heritage"),
  },
  // White, centred logo, centred menu row; big circle categories; bordered
  // cards in a grid; rounded rose footer.
  blossom: {
    id: "blossom",
    font: "almarai",
    header: "center",
    topbar: false,
    announce: "under-header",
    card: "salla",
    head: "center-sub",
    rows: "grid",
    cats: "big-circles",
    footer: "brand-round",
    hero: "inset",
    css: css("blossom"),
  },
  // Translucent cream header with a utility bar, coral announcement band,
  // cream-tinted cards with stacked badges, circle categories on a cream band,
  // coral footer with a black bottom bar.
  coral: {
    id: "coral",
    font: "almarai",
    header: "center",
    topbar: true,
    announce: "under-header",
    card: "salla",
    head: "start-more",
    rows: "slider",
    cats: "band-circles",
    footer: "brand",
    hero: "full",
    css: css("coral"),
  },
  // Header laid over a tall full-bleed hero (solid once scrolled), centred
  // titles between two rules, outline buttons, light footer.
  emerald: {
    id: "emerald",
    font: "almarai",
    header: "overlay",
    topbar: true,
    announce: "top",
    card: "salla",
    head: "center-lines",
    rows: "slider",
    cats: "tiles",
    footer: "light",
    hero: "full",
    css: css("emerald"),
  },
  // White header (search at the start, big centred logo, bold menu row),
  // edge-to-edge 16:9 slider, 160px circles, square bordered cards with
  // outline buttons, brand-coloured footer over a deeper bottom bar.
  petal: {
    id: "petal",
    font: "cairo",
    header: "center",
    topbar: false,
    announce: "top",
    card: "salla",
    head: "center-sub",
    rows: "slider",
    cats: "circles",
    footer: "brand",
    hero: "full",
    css: css("petal"),
  },
  // Fixed brand bar with a scrolling announcement, labelled menu at the
  // start, logo centred; rounded white cards with pill buttons four to a
  // slider; headings at the start with an underlined "view more"; footer in
  // the brand colour with a back-to-top strip.
  blush: {
    id: "blush",
    font: "almarai",
    header: "drawer",
    topbar: false,
    announce: "ticker",
    card: "salla",
    head: "start-more",
    rows: "slider",
    cats: "circles",
    footer: "dark",
    hero: "full",
    css: css("blush"),
  },
  // Soft grey page, white three-row header with brand links, tall photo
  // hero, big rounded category pictures, transparent cards with brand titles
  // and rounded buttons, blush review band and footer.
  velvet: {
    id: "velvet",
    font: "messiri",
    header: "center",
    topbar: false,
    announce: "under-header",
    card: "salla",
    head: "center-sub",
    rows: "slider",
    cats: "tiles",
    footer: "brand",
    hero: "full",
    css: css("velvet"),
  },
  // Price-list look: logo + wide pill search, navy rounded hero panel, square
  // icon tiles, five white cards to a row with the price set large, footer
  // band in the brand colour over a near-black bar.
  deals: {
    id: "deals",
    font: "cairo",
    header: "search",
    topbar: false,
    announce: "top",
    card: "salla",
    head: "start-more",
    rows: "grid",
    cats: "circles",
    footer: "brand",
    hero: "inset",
    css: css("deals"),
  },
};

export function themeOf(id: string | null | undefined): StoreThemeSpec {
  return STORE_THEMES[(STORE_THEME_IDS as readonly string[]).includes(id ?? "") ? (id as StoreThemeId) : "classic"];
}
