import type { Metadata } from "next";
import { ComingSoon } from "@/components/marketing/ComingSoon";
import { pageMetadata } from "@/lib/marketing/page-meta";

export const metadata: Metadata = pageMetadata({
  path: "/academy",
  locale: "ar",
  key: "academy",
  noindex: true,
});

export default function ArabicAcademyPage() {
  return <ComingSoon pageTitle="الأكاديمية" />;
}
