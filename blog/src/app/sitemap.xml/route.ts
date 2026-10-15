import { getSitemap } from "@/lib/api";
import { SITE } from "@/lib/site";

export const revalidate = 3600;

/**
 * Sitemap INDEX (seo-launch #3). Children: one categories file + one file per
 * 40k-post page (each post page lists both languages with hreflang
 * alternates), so the blog stays under the 50k-URL/file limit at any size.
 */
export async function GET() {
  const { pages } = await getSitemap(0).catch(() => ({ pages: 1 }));
  const files = ["categories", ...Array.from({ length: pages }, (_, i) => `posts-${i}`)];
  const now = new Date().toISOString();
  const body = `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${files
    .map((f) => `<sitemap><loc>${SITE.url}/sitemaps/${f}.xml</loc><lastmod>${now}</lastmod></sitemap>`)
    .join("")}</sitemapindex>`;
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } });
}
