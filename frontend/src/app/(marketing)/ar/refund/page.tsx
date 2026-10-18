import type { Metadata } from "next";
import { FullContentBoundary } from "@/components/marketing/FullContentBoundary";
import { LegalDocView } from "@/components/marketing/LegalDocView";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/refund",
  locale: "ar",
  key: "refund",
});

export default function ArabicRefundPage() {
  return (
    <FullContentBoundary>
      <LegalDocView slug="refund" />
    </FullContentBoundary>
  );
}
