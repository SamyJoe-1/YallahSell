import { SERVICE_SLUGS, type ServiceSlug } from "@/lib/marketing/content";
import { MARKETING } from "@/lib/marketing/content-data";
import { ogCard, ogClamp, OG_SIZE, OG_CONTENT_TYPE } from "@/lib/og/card";

/**
 * Per-service share card, prerendered alongside the three brand pages.
 *
 * `generateImageMetadata` is deliberately not used: there is exactly one card
 * per route and `generateStaticParams` on the page already fixes the slug set,
 * so the simple form is the correct one.
 */
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export function generateStaticParams() {
  return SERVICE_SLUGS.map((slug) => ({ slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = MARKETING.en.servicePages[slug as ServiceSlug];

  // An unknown slug cannot reach here (`dynamicParams = false` on the page),
  // but the card must not throw if that ever changes — fall back to the brand.
  if (!page) {
    return ogCard({
      title: "Sell across the Gulf. We handle the rest.",
      domain: "YallahSell.store",
    });
  }

  return ogCard({
    eyebrow: page.name,
    title: page.headline,
    subtitle: ogClamp(page.intro, 120),
    domain: "YallahSell.store",
  });
}
