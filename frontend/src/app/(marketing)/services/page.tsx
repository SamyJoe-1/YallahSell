import type { Metadata } from "next";
import { ServicesHub } from "@/components/marketing/ServicesHub";
import { pageMetadata } from "@/lib/marketing/page-meta";
import { servicesJsonLd } from "@/lib/marketing/page-schema";

export const metadata: Metadata = pageMetadata({
  path: "/services",
  locale: "en",
  key: "services",
});

/**
 * `/services` — the hub for the three service brand pages.
 *
 * This route did not exist until now, and its absence was a live 404: the
 * storefront's footer links here on every page (`MAIN_LINKS.services`), and the
 * service pages had no parent to link them together.
 */
export default function ServicesPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: servicesJsonLd("en") }}
      />
      <ServicesHub />
    </>
  );
}
