"use client";

import { LocaleProvider, useI18n } from "@/lib/i18n";
import { MARKETING } from "@/lib/marketing/content";
import { TopBar } from "@/components/marketing/TopBar";
import { MarketingNavbar } from "@/components/marketing/MarketingNavbar";
import { Footer } from "@/components/marketing/Footer";
import { ThemeSwitcherDock } from "@/components/marketing/ThemeSwitcherDock";
import { FloatingSocials } from "@/components/marketing/FloatingSocials";

/**
 * Chrome for every public/marketing page: utility top bar, sticky navbar,
 * footer, and the floating theme capsule. Locale comes from the same
 * LocaleProvider the dashboard uses, so the ar/en + RTL behavior is identical
 * across the whole app.
 */
export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <LocaleProvider>
      <div className="flex min-h-dvh flex-col bg-[var(--surface-page)]">
        <TopBar />
        <MarketingNavbar />
        <main id="main" className="flex-1">
          {children}
        </main>
        <Footer />
        {/* Left-edge furniture: the theme dock holds the middle band, the
            social deck the bottom corner — see globals.css for the split. */}
        <ThemeSwitcherDock />
        <SocialsDock />
      </div>
    </LocaleProvider>
  );
}

/** Reads the locale for the trigger's accessible name (inside the provider). */
function SocialsDock() {
  const { locale } = useI18n();
  return <FloatingSocials label={MARKETING[locale].footer.followUs} />;
}
