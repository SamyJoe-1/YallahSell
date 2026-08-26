import { MARKETING } from "@/lib/marketing/content";
import { ogCard, ogClamp, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og/card";

/**
 * Site-wide default share card. Every route inherits this unless it declares
 * its own `opengraph-image` (see `services/[slug]`), so the auth pages and the
 * legal pages get a branded preview for free.
 */
export const alt = "YallahSell — sell across the Gulf, we handle the rest";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  const en = MARKETING.en;
  return ogCard({
    title: `${en.hero.title} ${en.hero.titleAccent}`,
    subtitle: ogClamp(en.hero.subtitle, 130),
    domain: "yallahsell.com",
  });
}
