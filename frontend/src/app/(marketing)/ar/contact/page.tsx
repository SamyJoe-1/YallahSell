import type { Metadata } from "next";
import { ContactBody } from "@/components/marketing/ContactBody";
import { pageMetadata } from "@/lib/marketing/page-meta";
import { contactJsonLd } from "@/lib/marketing/page-schema";

export const metadata: Metadata = pageMetadata({
  path: "/contact",
  locale: "ar",
  key: "contact",
});

export default function ArabicContactPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: contactJsonLd("ar") }}
      />
      <ContactBody />
    </>
  );
}
