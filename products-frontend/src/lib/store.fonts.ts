import { Almarai, Cairo, El_Messiri, IBM_Plex_Sans_Arabic, Noto_Naskh_Arabic } from "next/font/google";
import type { StoreThemeSpec } from "./store.themes";

/**
 * 087 — the theme typefaces. Imported by the store shell only, so no other
 * route ships their @font-face rules. `preload: false` on all three: a store
 * uses ONE theme, and preloading the other two would download faces no glyph
 * on the page asks for. The browser fetches a face only once text uses it.
 * (The reference stores' own face for the coral/blossom/emerald family is a
 * commercial font served from their platform's CDN; Almarai is the closest
 * free geometric Arabic sans.)
 */
const naskh = Noto_Naskh_Arabic({
  subsets: ["arabic"],
  weight: ["400", "700"],
  variable: "--font-st-naskh",
  display: "swap",
  preload: false,
});
const plex = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-st-plex",
  display: "swap",
  preload: false,
});
const almarai = Almarai({
  subsets: ["arabic"],
  weight: ["400", "700", "800"],
  variable: "--font-st-almarai",
  display: "swap",
  preload: false,
});

const cairo = Cairo({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-st-cairo",
  display: "swap",
  preload: false,
});
const messiri = El_Messiri({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-st-messiri",
  display: "swap",
  preload: false,
});

const VARS: Record<StoreThemeSpec["font"], string> = {
  tajawal: "",
  naskh: naskh.variable,
  plex: plex.variable,
  almarai: almarai.variable,
  cairo: cairo.variable,
  messiri: messiri.variable,
};

/** Class that defines the theme's font variable on `.st` (empty for the base). */
export function storeFontClass(font: StoreThemeSpec["font"]): string {
  return VARS[font];
}
