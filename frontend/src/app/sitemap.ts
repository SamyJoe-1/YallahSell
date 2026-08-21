import type { MetadataRoute } from "next";
import { PUBLIC_ROUTES } from "@/lib/marketing/content";
import { absoluteUrl } from "@/lib/marketing/routes";

/**
 * Public URL sitemap, derived from the `PUBLIC_ROUTES` registry so it can never
 * drift from the routes that actually exist.
 *
 * TWO ENTRIES PER PAGE, one per locale, each carrying the full `alternates`
 * set. That set includes the URL's OWN locale — Next does not add a
 * self-referencing alternate for the `<loc>` it is describing, and an hreflang
 * cluster whose members do not list themselves is discarded whole. It is the
 * most common way a correct-looking setup produces nothing at all.
 *
 * Only indexable routes are emitted — each `index: false` entry carries a
 * `noindexReason` in the registry explaining the exclusion, and listing a
 * noindex URL in a sitemap is a contradictory signal to crawlers.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  return PUBLIC_ROUTES.filter((route) => route.index).flatMap((route) => {
    const languages = {
      en: absoluteUrl(route.path, "en"),
      ar: absoluteUrl(route.path, "ar"),
      "x-default": absoluteUrl(route.path, "en"),
    };

    return (["en", "ar"] as const).map((locale) => ({
      url: absoluteUrl(route.path, locale),
      lastModified,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
      alternates: { languages },
    }));
  });
}
