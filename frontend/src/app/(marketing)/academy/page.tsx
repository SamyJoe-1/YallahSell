import type { Metadata } from "next";
import { ComingSoon } from "@/components/marketing/ComingSoon";
import { pageMetadata } from "@/lib/marketing/page-meta";

/**
 * Noindex until there are courses, but the canonical and the hreflang pair are
 * still declared: the URL is linked from the header and footer on every page,
 * and a linked URL with no canonical is one Google will pick a canonical FOR.
 */
export const metadata: Metadata = pageMetadata({
  path: "/academy",
  locale: "en",
  key: "academy",
  noindex: true,
});

export default function AcademyPage() {
  return <ComingSoon pageTitle="Academy" />;
}
