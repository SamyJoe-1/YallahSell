import type { StoreLayout, StoreSection, StoreSlide } from "@/lib/api/landing";

/**
 * The store layout on its way to the API (084, 089): the save payload and the
 * client mirror of the server's checks (`assertLayout`), so Save stays off
 * until the server would accept the layout.
 */

/** The payload the API takes: the layout minus the read-only `generated` flag, empty strings dropped. */
export function layoutPayload(l: StoreLayout): Omit<StoreLayout, "generated"> {
  const s = (v?: string | null) => (v && v.trim() ? v.trim() : undefined);
  const slide = (x: StoreSlide): StoreSlide => ({
    image: x.image,
    eyebrow: s(x.eyebrow),
    title: s(x.title),
    subtitle: s(x.subtitle),
    cta: s(x.cta),
    href: s(x.href),
  });
  return {
    announcement: s(l.announcement),
    heroSlides: l.heroSlides.filter((x) => x.image).map(slide),
    features: l.features
      .filter((f) => f.title.trim())
      .map((f) => ({ icon: f.icon, title: f.title.trim(), sub: f.sub.trim() })),
    sections: l.sections.map((x) => ({
      type: x.type,
      title: s(x.title),
      subtitle: s(x.subtitle),
      categoryId:
        x.type === "category_row" ? (x.categoryId ?? undefined) : undefined,
      limit: x.limit ?? undefined,
      banners: (x.banners ?? []).filter((b) => b.image).map(slide),
      // 089
      text: x.type === "story" || x.type === "rich_text" ? s(x.text) : undefined,
      faq:
        x.type === "faq"
          ? (x.faq ?? []).filter((f) => f.q.trim() && f.a.trim()).map((f) => ({ q: f.q.trim(), a: f.a.trim() }))
          : undefined,
      endsAt: x.type === "countdown" && x.endsAt ? x.endsAt : undefined,
      cta: x.type === "countdown" ? s(x.cta) : undefined,
      href: x.type === "countdown" ? s(x.href) : undefined,
    })),
    testimonials: l.testimonials.filter((r) => r.name.trim() && r.text.trim()),
    socials: Object.fromEntries(
      Object.entries(l.socials).map(([k, v]) => [k, s(v)]),
    ),
    buttonColor: l.buttonColor,
    accentColor: l.accentColor,
  };
}

/** 089 — how many images each block takes [min, max] (server: `assertLayout`). */
export const SECTION_IMAGES: Partial<Record<StoreSection["type"], [number, number]>> = {
  banner: [1, 1],
  double_banner: [2, 2],
  triple_banner: [3, 3],
  slider: [1, 6],
  brands: [1, 20],
  image_tiles: [1, 12],
  story: [1, 1],
};

/** Client mirror of the server's checks — the save button stays off until these pass. */
export function layoutErrors(l: StoreLayout): boolean {
  return l.sections.some((x) => sectionError(x));
}

/** 089 — what is missing from ONE section, or null. Same rules as the server. */
export function sectionError(x: StoreSection): "image" | "category" | "text" | "faq" | "date" | null {
  const range = SECTION_IMAGES[x.type];
  const imgs = (x.banners ?? []).filter((b) => b.image).length;
  if (range && imgs < range[0]) return "image";
  if (x.type === "category_row" && !x.categoryId) return "category";
  if (x.type === "rich_text" && !x.title?.trim() && !x.text?.trim()) return "text";
  if (x.type === "faq" && !(x.faq ?? []).some((f) => f.q.trim() && f.a.trim())) return "faq";
  if (x.type === "countdown" && !x.endsAt) return "date";
  return null;
}
