import type { Locale } from "@/lib/i18n";
import enContent from "@/content/marketing/en.json";
import arContent from "@/content/marketing/ar.json";
import type { MarketingContent } from "./content";

/**
 * The bundled copy, both languages.
 *
 * SERVER-SIDE (and dashboard/register) USE ONLY. This sits in its own module
 * because `content.ts` also exports the small static data (SITE, routes,
 * countries) that PUBLIC CLIENT components import — and a module that holds the
 * JSON is dragged into the client chunk whole, legal documents included
 * (measured: ~110 KB raw of copy shipped to every public page, unused).
 * Public client components read copy through `useMarketing()` instead.
 */
const en: MarketingContent = enContent as MarketingContent;
const ar: MarketingContent = arContent as MarketingContent;

export const MARKETING: Record<Locale, MarketingContent> = { en, ar };
