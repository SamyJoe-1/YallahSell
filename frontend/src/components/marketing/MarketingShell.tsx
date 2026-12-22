"use client";

import { usePathname } from "next/navigation";
import { LiteLocaleProvider as LocaleProvider } from "@/lib/i18n-core";
import { localeOf } from "@/lib/marketing/routes";
import { useMarketing } from "@/lib/marketing/content-context";
import { TopBar } from "@/components/marketing/TopBar";
import { MarketingNavbar } from "@/components/marketing/MarketingNavbar";
import { Footer } from "@/components/marketing/Footer";
import { ThemeSwitcherDock } from "@/components/marketing/ThemeSwitcherDock";
import { FloatingSocials } from "@/components/marketing/FloatingSocials";
import { FestiveSnow } from "@/components/festive/FestiveSnow";
import { FESTIVE } from "@/lib/festive";

/**
 * Chrome for every public/marketing page: utility top bar, sticky navbar,
 * footer, and the floating theme capsule. Locale comes from the same
 * LocaleProvider the dashboard uses, so the ar/en + RTL behavior is identical
 * across the whole app.
 *
 * THE LOCALE COMES FROM THE URL HERE, not from localStorage. `/ar/*` is Arabic
 * for everyone, including a visitor whose last session was English — otherwise
 * the page a search engine indexed and the page a searcher lands on are
 * different pages. The stored preference still applies everywhere it is the
 * only signal (the dashboard), and the switcher writes it on the way past.
 *
 * One shell serves both locales, so this is also the only place that has to
 * know the URL scheme.
 */
export function MarketingShell({ children }: { children: React.ReactNode }) {
  const locale = localeOf(usePathname());

  return (
    <LocaleProvider forcedLocale={locale}>
      <div className="flex min-h-dvh flex-col bg-[var(--surface-page)]">
        <TopBar />
        <MarketingNavbar />
        <main id="main" className="relative flex-1">
          {children}
        </main>
        <Footer />
        {/* Left-edge furniture: the theme dock holds the middle band, the
            social deck the bottom corner — see globals.css for the split. */}
        <ThemeSwitcherDock />
        <SocialsDock />
        {/* Under the sticky navbar (z-60) and every dialog. */}
        {FESTIVE && <FestiveSnow className="z-[55]" />}
      </div>
    </LocaleProvider>
  );
}

/** Reads the active locale's copy for the trigger's accessible name (inside the provider). */
function SocialsDock() {
  return <FloatingSocials label={useMarketing().footer.followUs} />;
}
