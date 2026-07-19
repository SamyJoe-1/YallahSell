import type { Metadata } from "next";
import { MARKETING, SITE, SERVICE_SLUGS } from "@/lib/marketing/content";
import { Hero } from "@/components/marketing/sections/Hero";
import { ServicesGrid } from "@/components/marketing/sections/ServicesGrid";
import { WhyUs } from "@/components/marketing/sections/WhyUs";
import { StatsBand } from "@/components/marketing/sections/StatsBand";
import { Faq } from "@/components/marketing/sections/Faq";
import { CtaBanner } from "@/components/marketing/sections/CtaBanner";

const en = MARKETING.en;

export const metadata: Metadata = {
  title: "ClickShare — Dropshipping, Fulfillment & COD Across the Gulf",
  description:
    "Saudi platform with 15 years of e-commerce expertise: winning products, warehousing, shipping, call center and cash-on-delivery collection in one place — with zero upfront costs.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: SITE.url,
    siteName: SITE.name,
    title: "ClickShare — Sell across the Gulf. We handle the rest.",
    description: en.hero.subtitle,
    locale: "en_US",
    alternateLocale: "ar_SA",
  },
  twitter: {
    card: "summary_large_image",
    title: "ClickShare — Sell across the Gulf. We handle the rest.",
    description: en.hero.subtitle,
  },
};

/**
 * Structured data (Organization + WebSite + FAQPage) — rendered server-side
 * in the SSR baseline locale so crawlers and LLMs get it without JS.
 *
 * `<` is escaped to its unicode form per the Next.js JSON-LD guide: raw
 * JSON.stringify would let a `</script>` inside any future dynamic value break
 * out of the tag. Today's payload is static, but the escape keeps that true
 * when the copy starts coming from the CMS/DB.
 */
function serialize(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
function jsonLd(): string {
  return serialize([
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: SITE.name,
      url: SITE.url,
      email: SITE.email,
      telephone: SITE.phone,
      address: {
        "@type": "PostalAddress",
        addressLocality: "Riyadh",
        addressCountry: "SA",
      },
      areaServed: ["SA", "AE", "KW", "QA", "BH", "OM"],
      description: en.footer.about,
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE.name,
      url: SITE.url,
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: en.services.title,
      itemListElement: SERVICE_SLUGS.map((slug, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: en.servicePages[slug].name,
        url: `${SITE.url}/services/${slug}`,
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: en.faq.items.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ]);
}

export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd() }}
      />
      <Hero />
      <ServicesGrid />
      <WhyUs />
      <StatsBand />
      <Faq />
      <CtaBanner />
    </>
  );
}
