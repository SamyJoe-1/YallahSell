import type { MetadataRoute } from "next";
import { SITE, SERVICE_SLUGS } from "@/lib/marketing/content";

/** Public URL sitemap — coming-soon pages are noindex and deliberately absent. */
export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  return [
    {
      url: SITE.url,
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
    },
    ...SERVICE_SLUGS.map((slug) => ({
      url: `${SITE.url}/services/${slug}`,
      lastModified,
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];
}
