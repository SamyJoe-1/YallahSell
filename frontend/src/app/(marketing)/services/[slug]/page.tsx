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
  return servicePageMetadata({ slug, locale: "en" });
}

export default async function ServicePage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  if (!isServiceSlug(slug)) notFound();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serviceJsonLd(slug, "en") }}
      />
      <ServiceDetail slug={slug}>
        <ServiceGuide slug={slug} locale="en" />
      </ServiceDetail>
    </>
  );
}
