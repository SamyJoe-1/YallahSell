import type { Metadata } from "next";
import { LegalDocView } from "@/components/marketing/LegalDocView";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/terms",
  locale: "en",
  key: "terms",
});

export default function TermsPage() {
  return <LegalDocView slug="terms" />;
}
