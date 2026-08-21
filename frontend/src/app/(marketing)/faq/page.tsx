import type { Metadata } from "next";
import { FaqBody } from "@/components/marketing/FaqBody";
import { pageMetadata } from "@/lib/marketing/page-meta";
import { faqJsonLd } from "@/lib/marketing/page-schema";

export const metadata: Metadata = pageMetadata({ path: "/faq", locale: "en", key: "faq" });

export default function FaqPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: faqJsonLd("en") }}
      />
      <FaqBody />
    </>
  );
}
