import { MARKETING } from "@/lib/marketing/content-data";
import { heroOgCard, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og/card";

/**
 * Site-wide default share card. Every route inherits this unless it declares
 * its own `opengraph-image` (see `services/[slug]`), so the auth pages and the
 * legal pages get a branded preview for free.
 *
 * The homepage is the link that actually gets shared cold (WhatsApp, DMs), so
 * it uses `heroOgCard` — a recreation of the real hero section — rather than
 * the generic text-only `ogCard` every other route falls back to.
 */
export const alt = "YallahSell — sell across the Gulf, we handle the rest";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  const en = MARKETING.en;
  const stats = en.stats.items;
  return heroOgCard({
    badge: en.hero.badge,
    title: en.hero.title,
    titleAccent: en.hero.titleAccent,
    subtitle: en.hero.subtitle,
    ctaPrimary: en.hero.ctaPrimary,
    ctaSecondary: en.hero.ctaSecondary,
    statSupport: stats[3],
    statSellers: stats[0],
  });
}
