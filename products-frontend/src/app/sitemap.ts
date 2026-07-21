import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/**
 * Public URL map. Product detail URLs join here the day the product page is
 * real (the backend already exposes slugsForSitemap for exactly that) — until
 * then, listing pages carry the crawl budget.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE.url,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${SITE.url}/all-products`,
      changeFrequency: "daily",
      priority: 0.9,
    },
  ];
}
