import type { Metadata } from "next";
import { LegalDocView } from "@/components/marketing/LegalDocView";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/refund",
  locale: "ar",
  key: "refund",
});

export default function ArabicRefundPage() {
  return <LegalDocView slug="refund" />;
}
