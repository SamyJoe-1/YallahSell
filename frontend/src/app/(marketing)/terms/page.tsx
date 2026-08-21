import type { Metadata } from "next";
import { LegalBody } from "@/components/marketing/LegalBody";
import { pageMetadata } from "@/lib/marketing/page-meta";

// Noindex until counsel supplies the real clauses — see `privacy/page.tsx`.
export const metadata: Metadata = pageMetadata({
  path: "/terms",
  locale: "en",
  key: "terms",
  noindex: true,
});

export default function TermsPage() {
  return <LegalBody kind="terms" />;
}
