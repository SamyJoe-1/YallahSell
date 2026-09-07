import type { Metadata } from "next";
import { LegalDocView } from "@/components/marketing/LegalDocView";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/refund",
  locale: "en",
  key: "refund",
});

export default function RefundPage() {
  return <LegalDocView slug="refund" />;
}
