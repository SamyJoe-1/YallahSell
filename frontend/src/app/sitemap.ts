import type { MetadataRoute } from "next";
import { SITE, PUBLIC_ROUTES } from "@/lib/marketing/content";

/**
 * Public URL sitemap, derived from the `PUBLIC_ROUTES` registry so it can
 * never drift from the routes that actually exist.
 *
 * Only indexable routes are emitted — each `index: false` entry carries a
 * `noindexReason` in the registry explaining the exclusion.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  return PUBLIC_ROUTES.filter((route) => route.index).map((route) => ({
    url: route.path === "/" ? SITE.url : `${SITE.url}${route.path}`,
    lastModified,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
