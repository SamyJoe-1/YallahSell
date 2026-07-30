import type { MetadataRoute } from "next";
import { SITE } from "@/lib/marketing/content";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/dashboard",
          "/login",
          "/register",
          "/forgot-password",
          // Temporary content editor. Also noindex'd on the page itself —
          // robots.txt only asks crawlers not to fetch it, it is not access
          // control, and this file is publicly readable.
          "/home/mdf",
        ],
      },
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
  };
}
