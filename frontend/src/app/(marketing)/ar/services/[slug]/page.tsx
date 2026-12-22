import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SERVICE_SLUGS, isServiceSlug } from "@/lib/marketing/content";
import { ServiceDetail } from "@/components/marketing/ServiceDetail";
import { ServiceGuide } from "@/components/marketing/ServiceGuide";
import { servicePageMetadata } from "@/lib/marketing/page-meta";
import { serviceJsonLd } from "@/lib/marketing/page-schema";

interface Params {
  slug: string;
}

/**
 * The SLUGS ARE NOT TRANSLATED. `/ar/services/dropshipping`, not
 * `/ar/services/دروبشيبينغ`.
 *
 * One reason that outweighs the aesthetics: the slug is the join key between
 * the two locales. `alternatesFor` derives the English URL from the Arabic path
 * by stripping a prefix — with translated slugs that becomes a lookup table
 * that must be kept in sync by hand, and every miss silently breaks an hreflang
 * pair. Percent-encoded Arabic in a URL is also unreadable when shared, which
 * is the opposite of what a localised slug is for.
 */
export function generateStaticParams(): Params[] {
  return SERVICE_SLUGS.map((slug) => ({ slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (!isServiceSlug(slug)) return {};
  return servicePageMetadata({ slug, locale: "ar" });
}

export default async function ArabicServicePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  if (!isServiceSlug(slug)) notFound();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serviceJsonLd(slug, "ar") }}
      />
      <ServiceDetail slug={slug}>
        <ServiceGuide slug={slug} locale="ar" />
      </ServiceDetail>
    </>
  );
}
