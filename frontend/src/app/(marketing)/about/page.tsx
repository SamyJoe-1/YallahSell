import type { Metadata } from "next";
import { MARKETING, SITE } from "@/lib/marketing/content";
import { AboutBody } from "@/components/marketing/AboutBody";

const a = MARKETING.en.aboutPage;

export const metadata: Metadata = {
  title: "About us",
  description: a.intro,
  alternates: { canonical: "/about" },
  openGraph: {
    type: "website",
    url: `${SITE.url}/about`,
    siteName: SITE.name,
    title: `About us | ${SITE.name}`,
    description: a.intro,
  },
};

export default function AboutPage() {
  // `<` escaped per the Next.js JSON-LD guide — see the note in the home page.
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "AboutPage",
    name: `About ${SITE.name}`,
    url: `${SITE.url}/about`,
    description: a.intro,
    mainEntity: {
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
      sameAs: [
        "https://www.facebook.com/ClickShareOfficial",
        "https://www.instagram.com/clickshareofficial",
        "https://x.com/clicksharehq",
        "https://www.linkedin.com/company/102389305",
      ],
    },
  }).replace(/</g, "\\u003c");

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <AboutBody />
    </>
  );
}
