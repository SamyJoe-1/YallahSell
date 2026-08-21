import type { Metadata } from "next";
import { ServicesHub } from "@/components/marketing/ServicesHub";
import { pageMetadata } from "@/lib/marketing/page-meta";
import { servicesJsonLd } from "@/lib/marketing/page-schema";

export const metadata: Metadata = pageMetadata({
  path: "/services",
  locale: "ar",
  key: "services",
});

export default function ArabicServicesPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: servicesJsonLd("ar") }}
      />
      <ServicesHub />
    </>
  );
}
