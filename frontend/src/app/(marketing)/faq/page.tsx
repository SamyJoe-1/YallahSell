import type { Metadata } from "next";
import { MARKETING, SITE } from "@/lib/marketing/content";
import { FaqBody } from "@/components/marketing/FaqBody";

const p = MARKETING.en.faqPage;

export const metadata: Metadata = {
  title: "FAQ",
  description: p.intro,
  alternates: { canonical: "/faq" },
  openGraph: {
    type: "website",
    url: `${SITE.url}/faq`,
    siteName: SITE.name,
    title: `FAQ | ${SITE.name}`,
    description: p.intro,
  },
};

export default function FaqPage() {
  /**
   * FAQPage structured data — this is the canonical home for it (the Q&A also
   * appears on `/`, but only one URL should claim the rich result).
   * `<` escaped per the Next.js JSON-LD guide.
   */
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "FAQPage",
    url: `${SITE.url}/faq`,
    mainEntity: MARKETING.en.faq.items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  }).replace(/</g, "\\u003c");

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <FaqBody />
    </>
  );
}
