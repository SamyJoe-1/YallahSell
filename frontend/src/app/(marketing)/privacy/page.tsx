import type { Metadata } from "next";
import { LegalBody } from "@/components/marketing/LegalBody";
import { pageMetadata } from "@/lib/marketing/page-meta";

// Noindex until counsel supplies the real clauses — publishing placeholder
// legal text to the index would be worse than not ranking for it at all.
export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  locale: "en",
  key: "privacy",
  noindex: true,
});

export default function PrivacyPage() {
  return <LegalBody kind="privacy" />;
}
