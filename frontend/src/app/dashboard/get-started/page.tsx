"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { banners, markets } from "@/lib/dashboard/get-started";
import { GreetingHeader } from "@/components/dashboard/get-started/GreetingHeader";
import { BannerSlider } from "@/components/dashboard/get-started/BannerSlider";
import { MarketPicker, useStoredMarket } from "@/components/dashboard/get-started/MarketPicker";
import { ServicesSection } from "@/components/dashboard/get-started/ServicesSection";
import { AdvantagesSection } from "@/components/dashboard/get-started/AdvantagesSection";

/**
 * Get Started — the seller's landing page after login.
 *
 * ── WIDTH: WHEN TO CONTAIN, WHEN TO BLEED ────────────────────────────────────
 *
 * The brief asked for this to be a deliberate decision rather than a habit, so
 * the rule this page follows is: **containment tracks reading, bleed tracks
 * looking.**
 *
 *  - The whole page sits in one `--gs-w` container (1360px). On a 2560px
 *    monitor an uncontained page stretches a 13-word sentence across two feet
 *    of glass; the eye loses the line return and the page reads as a wall.
 *
 *  - The BANNER bleeds past that container, out to the edges of <main>. It is
 *    artwork, not prose: there is no line length to protect, and the extra
 *    width is the difference between a hero and a picture of a hero. It bleeds
 *    with negative margins matched to <main>'s own padding (px-4 / sm:px-7),
 *    so the two stay in step — a fixed `100vw` trick would overshoot by the
 *    scrollbar's width and produce a horizontal scrollbar on Windows.
 *
 *  - The STATS BAND is contained but edge-to-edge WITHIN the container, one
 *    unbroken gradient rather than four cards, because it is a single claim.
 *
 * Everything else — greeting, market picker, service cards, advantage cards —
 * is text you read, so it stays inside the container.
 */
export default function GetStartedPage() {
  const { locale, t } = useI18n();
  const [market, selectMarket] = useStoredMarket();

  const slides = React.useMemo(() => banners(locale), [locale]);
  const marketList = React.useMemo(() => markets(locale), [locale]);
  const chosen = marketList.find((m) => m.code === market) ?? null;

  return (
    <div className="mx-auto w-full min-w-0 max-w-[var(--gs-w,1360px)] space-y-8 pb-4">
      <GreetingHeader />

      {/* Full-bleed band — see the width note in the file header. */}
      <div className="-mx-4 sm:-mx-7">
        <div className="px-4 sm:px-7">
          <BannerSlider banners={slides} />
        </div>
      </div>

      <section aria-labelledby="gs-market">
        <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="gs-market" className="text-[19px] font-extrabold text-[var(--text-heading)]">
              {t("gs.marketTitle")}
            </h2>
            <p className="mt-1 text-[13.5px] text-[var(--text-muted)]">{t("gs.marketSub")}</p>
          </div>
          {chosen && (
            <p className="text-[12.5px] font-semibold text-[var(--text-muted)]">
              {t("gs.marketChosen")}{" "}
              <span className="font-extrabold text-[var(--brand)]">{chosen.name}</span>
            </p>
          )}
        </header>

        <MarketPicker value={market} onChange={selectMarket} />
      </section>

      {/* The services section is the ANSWER to the question above it, so it
          exists only once the question has been answered. Rendering it greyed
          out or empty would answer it for the user. */}
      {chosen && <ServicesSection marketName={chosen.name} />}

      <AdvantagesSection />
    </div>
  );
}
