import type { Metadata } from "next";
import { AboutBody } from "@/components/marketing/AboutBody";
import { pageMetadata } from "@/lib/marketing/page-meta";
import { aboutJsonLd } from "@/lib/marketing/page-schema";

export const metadata: Metadata = pageMetadata({
  path: "/about",
  locale: "ar",
  key: "about",
});

export default function ArabicAboutPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: aboutJsonLd("ar") }}
      />
      <AboutBody />
    </>
  );
}
