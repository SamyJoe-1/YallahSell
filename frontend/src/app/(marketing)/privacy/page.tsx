import type { Metadata } from "next";
import { FullContentBoundary } from "@/components/marketing/FullContentBoundary";
import { LegalDocView } from "@/components/marketing/LegalDocView";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  locale: "en",
  key: "privacy",
});

export default function PrivacyPage() {
  return (
    <FullContentBoundary>
      <LegalDocView slug="privacy" />
    </FullContentBoundary>
  );
}
