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

export const metadata: Metadata = pageMetadata({ path: "/", locale: "en", key: "home" });

/**
 * Home, English. The Arabic twin is `ar/page.tsx` — same body, same builders,
 * different locale argument. Structured data is rendered server-side so
 * crawlers and LLMs get it without executing JavaScript.
 */
export default function HomePage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: homeJsonLd("en") }}
      />
      <SideBanners />
      <Hero />
      <ServicesGrid />
      <WhyUs />
      <StatsBand />
      <Faq />
      <CtaBanner />
      {FESTIVE && <YearPopup locale="en" />}
    </>
  );
}
