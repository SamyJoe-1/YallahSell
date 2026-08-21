import type { Metadata } from "next";
import { ComingSoon } from "@/components/marketing/ComingSoon";
import { pageMetadata } from "@/lib/marketing/page-meta";

// Noindex, but still canonical + hreflang — see the note in `academy/page.tsx`.
export const metadata: Metadata = pageMetadata({
  path: "/affiliate",
  locale: "en",
  key: "affiliate",
  noindex: true,
});

export default function AffiliatePage() {
  return <ComingSoon pageTitle="Affiliate Program" />;
}
