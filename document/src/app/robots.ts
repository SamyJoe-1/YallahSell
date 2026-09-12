import type { MetadataRoute } from "next";

const BASE = process.env.NEXT_PUBLIC_DOCS_URL ?? "http://localhost:3003";

/**
 * Fully open. This site holds no customer data and no account state — it is
 * product documentation, and being read by both search engines and AI agents
 * is the entire point of publishing it.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/" }],
    sitemap: `${BASE}/sitemap.xml`,
    host: BASE,
  };
}
