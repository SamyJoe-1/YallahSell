import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MARKETING, SITE, SERVICE_SLUGS, type ServiceSlug } from "@/lib/marketing/content";
import { ServiceDetail } from "@/components/marketing/ServiceDetail";

interface Params {
  slug: string;
}

function isServiceSlug(slug: string): slug is ServiceSlug {
  return (SERVICE_SLUGS as readonly string[]).includes(slug);
}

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
  const page = MARKETING.en.servicePages[slug];
  return {
    title: `${page.name} — ${page.headline}`,
    description: page.intro,
    alternates: { canonical: `/services/${slug}` },
    openGraph: {
      type: "website",
      url: `${SITE.url}/services/${slug}`,
      siteName: SITE.name,
      title: `${page.name} | ${SITE.name}`,
      description: page.intro,
    },
  };
}

export default async function ServicePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  if (!isServiceSlug(slug)) notFound();

  const page = MARKETING.en.servicePages[slug];
  // `<` escaped per the Next.js JSON-LD guide — see the note in the home page.
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Service",
    name: page.name,
    description: page.intro,
    url: `${SITE.url}/services/${slug}`,
    provider: { "@type": "Organization", name: SITE.name, url: SITE.url },
    areaServed: ["SA", "AE", "KW", "QA", "BH", "OM"],
  }).replace(/</g, "\\u003c");

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <ServiceDetail slug={slug} />
    </>
  );
}
