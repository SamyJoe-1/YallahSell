import type { Metadata } from "next";
import { MARKETING } from "@/lib/marketing/content";
import { LegalBody } from "@/components/marketing/LegalBody";

const l = MARKETING.en.legal;

export const metadata: Metadata = {
  title: l.privacyTitle,
  description: l.privacyIntro,
  alternates: { canonical: "/privacy" },
  // Noindex until counsel supplies the real clauses — publishing placeholder
  // legal text to the index would be worse than not ranking for it at all.
  robots: { index: false, follow: true },
};

export default function PrivacyPage() {
  return <LegalBody kind="privacy" />;
}
