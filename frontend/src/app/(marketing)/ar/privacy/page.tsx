import type { Metadata } from "next";
import { LegalBody } from "@/components/marketing/LegalBody";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  locale: "ar",
  key: "privacy",
  noindex: true,
});

export default function ArabicPrivacyPage() {
  return <LegalBody kind="privacy" />;
}
