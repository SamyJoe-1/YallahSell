import type { MetadataRoute } from "next";
import { SITE } from "@/lib/marketing/content";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/dashboard", "/login", "/register", "/forgot-password"],
      },
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
