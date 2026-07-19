import type { Metadata } from "next";
import { MARKETING } from "@/lib/marketing/content";
import { LegalBody } from "@/components/marketing/LegalBody";

const l = MARKETING.en.legal;

export const metadata: Metadata = {
  title: l.termsTitle,
  description: l.termsIntro,
  alternates: { canonical: "/terms" },
  // Noindex until counsel supplies the real clauses — see /privacy.
  robots: { index: false, follow: true },
};

export default function TermsPage() {
  return <LegalBody kind="terms" />;
}
