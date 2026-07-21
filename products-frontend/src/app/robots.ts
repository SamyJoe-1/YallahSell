import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Placeholder pages stay out of the index until they are real.
        disallow: ["/product/"],
      },
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
