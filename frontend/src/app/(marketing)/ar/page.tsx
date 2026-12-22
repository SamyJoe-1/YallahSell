import type { Metadata } from "next";
import { Hero } from "@/components/marketing/sections/Hero";
import { ServicesGrid } from "@/components/marketing/sections/ServicesGrid";
import { WhyUs } from "@/components/marketing/sections/WhyUs";
import { StatsBand } from "@/components/marketing/sections/StatsBand";
import { Faq } from "@/components/marketing/sections/Faq";
import { SideBanners } from "@/components/marketing/SideBanners";
import { CtaBanner } from "@/components/marketing/sections/CtaBanner";
import { YearPopup } from "@/components/year-popup/YearPopup";
import { FESTIVE } from "@/lib/festive";
import { pageMetadata } from "@/lib/marketing/page-meta";
import { homeJsonLd } from "@/lib/marketing/page-schema";

/**
 * Arabic home, at `/ar`.
 *
 * SAME BODY COMPONENTS as the English page — not a copy. The components read
 * their copy from `useMarketing()`, which resolves against the locale the shell
 * pins from the URL, so a change to the home page layout lands in both
 * languages or in neither. Only the metadata and the structured-data locale
 * differ, and both come from shared builders for the same reason.
 */
export const metadata: Metadata = pageMetadata({ path: "/", locale: "ar", key: "home" });

export default function ArabicHomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: homeJsonLd("ar") }}
      />
      <SideBanners locale="ar" />
      <Hero />
      <ServicesGrid />
      <WhyUs />
      <StatsBand />
      <Faq />
      <CtaBanner />
      {FESTIVE && <YearPopup locale="ar" />}
    </>
  );
}
