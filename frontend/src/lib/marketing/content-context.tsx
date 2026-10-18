"use client";

import * as React from "react";
import { useI18n } from "@/lib/i18n-core";
import type { MarketingContent } from "@/lib/marketing/content";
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
 * There is deliberately NO bundled default. The context used to default to
 * `MARKETING`, which made the bundler ship the full copy of both languages —
 * including ~55 KB of legal documents — in a client chunk loaded by every
 * public page. Every consumer sits under the layout's provider (or the
 * `FullContentBoundary`), so a missing provider is a wiring bug and now throws.
 */

const MarketingContentContext =
  React.createContext<Record<Locale, MarketingContent> | null>(null);

function useContent(): Record<Locale, MarketingContent> {
  const ctx = React.useContext(MarketingContentContext);
  if (!ctx) throw new Error("useMarketing must be used inside <MarketingContentProvider>");
  return ctx;
}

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
  return useContent()[locale];
}

/** Both locales at once — for the rare component that needs the non-active one. */
export function useMarketingAll(): Record<Locale, MarketingContent> {
  return useContent();
}
