/**
 * Editor-side SEO checklist. Mirrors what actually moves rankings for an
 * article (not keyword-density folklore): a specific title and description of
 * the right length, a clean slug, real structure (H2s), enough depth, an image
 * with alt text, internal links, and FAQ blocks (FAQPage rich results).
 */
export interface EditorStats {
  words: number;
  h2: number;
  images: number;
  imagesNoAlt: number;
  links: number;
  internalLinks: number;
  faq: number;
}

/** Same rules as backend blog.slug.ts — keep in step. */
export function slugify(input: string, keepTrailingDash = false): string {
  const s = input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[ً-ٰٟـ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ء-ي٠-٩\s-]/g, " ")
    .replace(/[\s_-]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 160);
  return keepTrailingDash ? s : s.replace(/-+$/, "");
}

export function seoChecks(
  tr: { title: string; slug: string; excerpt: string; metaTitle: string; metaDescription: string; coverAlt: string; stats: EditorStats },
  hasCover: boolean,
): Array<{ key: string; ok: boolean; label: string }> {
  const title = tr.metaTitle || tr.title;
  const desc = tr.metaDescription || tr.excerpt;
  const s = tr.stats;
  return [
    { key: "title", ok: title.length >= 30 && title.length <= 60, label: `Title 30–60 chars (${title.length})` },
    { key: "desc", ok: desc.length >= 70 && desc.length <= 160, label: `Description 70–160 chars (${desc.length})` },
    { key: "slug", ok: tr.slug.length >= 3 && tr.slug.length <= 75 && tr.slug.split("-").length <= 10, label: "Short, readable slug" },
    { key: "words", ok: s.words >= 600, label: `600+ words for depth (${s.words})` },
    { key: "h2", ok: s.h2 >= 2, label: `2+ H2 sections (${s.h2})` },
    { key: "cover", ok: hasCover && tr.coverAlt.trim().length > 0, label: "Cover image with alt text" },
    { key: "alt", ok: s.imagesNoAlt === 0, label: `Every image has alt text${s.imagesNoAlt ? ` (${s.imagesNoAlt} missing)` : ""}` },
    { key: "internal", ok: s.internalLinks >= 1, label: "Links to another YallahSell page" },
    { key: "faq", ok: s.faq >= 2, label: `FAQ block, 2+ questions (${s.faq})` },
  ];
}
