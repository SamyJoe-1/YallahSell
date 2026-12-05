import type { LandingLocale, LandingPixel, SaveStoreInput, StoreSettings } from "@/lib/api/landing";

/**
 * The store's editable identity, as ONE object shared by the onboarding wizard
 * and the hub's Settings tab — so "what a save sends" is defined once, and a
 * tab can never drop a field another tab owns (the layout and the page order
 * are saved by their own tabs and are left out unless passed).
 */
export interface StoreDraft {
  slug: string;
  name: string;
  mark: string;
  tagline: string;
  about: string;
  logoUrl: string;
  bannerUrl: string;
  brandColor: string;
  /** 087 */
  theme: string;
  locale: LandingLocale;
  whatsapp: string;
  pixels: LandingPixel[];
  /** Products open as one-page landing pages. A new store starts ON. */
  landingMode: boolean;
}

/** Our primary — what a brand-new store starts in. */
export const DEFAULT_BRAND = "#2563ff";

export function draftFrom(s: StoreSettings | null): StoreDraft {
  return {
    slug: s?.slug ?? "",
    name: s?.name ?? "",
    mark: s?.mark ?? "",
    tagline: s?.tagline ?? "",
    about: s?.about ?? "",
    logoUrl: s?.logoUrl ?? "",
    bannerUrl: s?.bannerUrl ?? "",
    brandColor: s?.brandColor ?? DEFAULT_BRAND,
    theme: s?.theme ?? "classic",
    locale: s?.locale ?? "ar",
    whatsapp: s?.whatsapp ?? "",
    pixels: s?.pixels ?? [],
    landingMode: s?.landingMode ?? true,
  };
}

/** Latin slug from a store name; Arabic names fall back to "store-<n>". */
export function slugFrom(name: string): string {
  const s = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
  return s.length >= 3 ? s : "";
}

export const SLUG_OK = (s: string) => /^[a-z0-9](?:[a-z0-9-]{1,58})[a-z0-9]$/.test(s) && !s.includes("--");

export function whatsappOk(v: string): boolean {
  const s = v.trim();
  if (!s) return true;
  if (!/^[+\d\s\-()]+$/.test(s)) return false;
  const d = s.replace(/\D/g, "").replace(/^00/, "");
  return d.length >= 8 && d.length <= 15;
}

export function saveInput(
  d: StoreDraft,
  s: StoreSettings | null,
  merchantId: string | undefined,
  extra: Partial<SaveStoreInput> = {},
): SaveStoreInput {
  return {
    merchantId,
    storeId: s?.id ?? "new",
    countryId: s?.countryId ?? undefined,
    slug: d.slug.trim(),
    name: d.name.trim(),
    mark: d.mark.trim() || undefined,
    tagline: d.tagline.trim() || undefined,
    about: d.about.trim() || undefined,
    logoUrl: d.logoUrl || undefined,
    bannerUrl: d.bannerUrl || undefined,
    brandColor: d.brandColor,
    theme: d.theme,
    locale: d.locale,
    whatsapp: d.whatsapp.trim() || undefined,
    pixels: d.pixels,
    landingMode: d.landingMode,
    // The page list is owned by the Products tab; a save from anywhere else
    // re-sends what is there now, unchanged.
    pages: (s?.pages ?? []).map((p) => ({ id: p.id, visible: p.storeVisible })),
    ...extra,
  };
}
