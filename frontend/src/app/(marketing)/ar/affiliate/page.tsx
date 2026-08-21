import type { Metadata } from "next";
import { ComingSoon } from "@/components/marketing/ComingSoon";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/affiliate",
  locale: "ar",
  key: "affiliate",
  noindex: true,
});

export default function ArabicAffiliatePage() {
  return <ComingSoon pageTitle="برنامج التسويق بالعمولة" />;
}
