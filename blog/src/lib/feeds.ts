import { getCategories, getRecent } from "./api";
import { type Locale, categoryPath, localePath, postPath, t } from "./i18n";
import { abs } from "./seo";
import { SITE, assetUrl } from "./site";

const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** RSS 2.0 — what feed readers, aggregators and many AI crawlers poll. */
export async function rssFeed(locale: Locale): Promise<Response> {
  const d = t(locale);
  const posts = await getRecent(locale, 30).catch(() => []);
  const self = abs(localePath(locale, "/feed.xml"));
  const items = posts
    .map((p) => {
      const url = abs(postPath(locale, p.slug));
      const img = assetUrl(p.coverUrl);
      return `<item><title>${xml(p.title)}</title><link>${url}</link><guid isPermaLink="true">${url}</guid><pubDate>${new Date(p.publishedAt).toUTCString()}</pubDate><dc:creator>${xml(p.authorName)}</dc:creator>${p.categoryName ? `<category>${xml(p.categoryName)}</category>` : ""}<description>${xml(p.excerpt)}</description>${img ? `<media:content url="${xml(img)}" medium="image"/>` : ""}</item>`;
    })
    .join("");
  const body = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>${xml(d.brand)}</title><link>${abs(localePath(locale, "/"))}</link><description>${xml(d.tagline)}</description><language>${locale}</language><atom:link href="${self}" rel="self" type="application/rss+xml"/>${items}</channel></rss>`;
  return new Response(body, {
    headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=900, s-maxage=3600" },
  });
}

/**
 * llms.txt (llmstxt.org) — a plain-markdown map of the blog for LLM agents:
 * what this is, the topics, and the latest articles with one-line summaries,
 * in both languages. Cheap for an agent to read, unambiguous to cite.
 */
export async function llmsTxt(): Promise<Response> {
  const [enPosts, arPosts, enCats] = await Promise.all([
    getRecent("en", 50).catch(() => []),
    getRecent("ar", 50).catch(() => []),
    getCategories("en").catch(() => []),
  ]);
  const lines = [
    `# ${SITE.name}`,
    "",
    `> ${t("en").tagline}. Published by YallahSell (${SITE.mainUrl}), a cash-on-delivery e-commerce, dropshipping and fulfillment platform. Articles are available in English and Arabic.`,
    "",
    "## Topics",
    ...enCats.map((c) => `- [${c.name}](${abs(categoryPath("en", c.slug))})${c.description ? `: ${c.description}` : ""}`),
    "",
    "## Latest articles (English)",
    ...enPosts.map((p) => `- [${p.title}](${abs(postPath("en", p.slug))}): ${p.excerpt}`),
    "",
    "## أحدث المقالات (العربية)",
    ...arPosts.map((p) => `- [${p.title}](${abs(postPath("ar", p.slug))}): ${p.excerpt}`),
    "",
    "## Optional",
    `- [Sitemap](${SITE.url}/sitemap.xml)`,
    `- [RSS (English)](${abs("/feed.xml")})`,
    `- [RSS (Arabic)](${abs("/ar/feed.xml")})`,
    `- [YallahSell](${SITE.mainUrl})`,
    "",
  ];
  return new Response(lines.join("\n"), {
    headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
