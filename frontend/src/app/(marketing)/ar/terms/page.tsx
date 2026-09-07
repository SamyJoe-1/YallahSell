import type { Metadata } from "next";
import { LegalDocView } from "@/components/marketing/LegalDocView";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/terms",
  locale: "ar",
  key: "terms",
});

export default function ArabicTermsPage() {
  return <LegalDocView slug="terms" />;
}
