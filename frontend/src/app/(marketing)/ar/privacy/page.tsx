import type { Metadata } from "next";
import { LegalDocView } from "@/components/marketing/LegalDocView";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  locale: "ar",
  key: "privacy",
});

export default function ArabicPrivacyPage() {
  return <LegalDocView slug="privacy" />;
}
