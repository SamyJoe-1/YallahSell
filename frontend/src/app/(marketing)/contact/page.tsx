import type { Metadata } from "next";
import { MARKETING, SITE } from "@/lib/marketing/content";
import { ContactBody } from "@/components/marketing/ContactBody";

const p = MARKETING.en.contactPage;

export const metadata: Metadata = {
  title: "Contact us",
  description: p.intro,
  alternates: { canonical: "/contact" },
  openGraph: {
    type: "website",
    url: `${SITE.url}/contact`,
    siteName: SITE.name,
    title: `Contact us | ${SITE.name}`,
    description: p.intro,
  },
};

export default function ContactPage() {
  // `<` escaped per the Next.js JSON-LD guide — see the note in the home page.
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "ContactPage",
    url: `${SITE.url}/contact`,
    description: p.intro,
    mainEntity: {
      "@type": "Organization",
      name: SITE.name,
      url: SITE.url,
      contactPoint: [
        {
          "@type": "ContactPoint",
          contactType: "customer support",
          email: SITE.email,
          telephone: SITE.phone,
          availableLanguage: ["ar", "en"],
          areaServed: ["SA", "AE", "KW", "QA", "BH", "OM"],
        },
      ],
    },
  }).replace(/</g, "\\u003c");

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <ContactBody />
    </>
  );
}
