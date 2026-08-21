import type { Metadata } from "next";
import { LegalBody } from "@/components/marketing/LegalBody";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/terms",
  locale: "ar",
  key: "terms",
  noindex: true,
});

export default function ArabicTermsPage() {
  return <LegalBody kind="terms" />;
}
