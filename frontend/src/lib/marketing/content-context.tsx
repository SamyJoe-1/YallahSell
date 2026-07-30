"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n";
import { MARKETING, type MarketingContent } from "@/lib/marketing/content";
import type { Locale } from "@/lib/i18n";

/**
 * Carries the server-resolved marketing copy (bundled defaults + any runtime
 * overrides) down to the public page components.
 *
 * Before this existed, every marketing component imported `MARKETING` directly,
 * which baked the copy into the client bundle at build time and made runtime
 * edits impossible. Components now read `useMarketing()` instead; the value is
 * resolved on the server per request, so a saved edit shows up after
 * revalidation without a rebuild.
 *
 * The default value is the bundled `MARKETING`, so a component rendered outside
 * the provider (or before it mounts) still gets correct copy rather than
 * throwing — the site degrades to today's behavior, never to blank.
 */

const MarketingContentContext =
  React.createContext<Record<Locale, MarketingContent>>(MARKETING);

export function MarketingContentProvider({
  content,
  children,
}: {
  content: Record<Locale, MarketingContent>;
  children: React.ReactNode;
}) {
  return (
    <MarketingContentContext.Provider value={content}>
      {children}
    </MarketingContentContext.Provider>
  );
}

/** The active locale's marketing copy. Drop-in replacement for `MARKETING[locale]`. */
export function useMarketing(): MarketingContent {
  const { locale } = useI18n();
  return React.useContext(MarketingContentContext)[locale];
}

/** Both locales at once — for the rare component that needs the non-active one. */
export function useMarketingAll(): Record<Locale, MarketingContent> {
  return React.useContext(MarketingContentContext);
}
