import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";

/**
 * Crawl policy for the storefront.
 *
 * `/product/` USED TO BE DISALLOWED here, back when the route was a
 * `ComingSoon` placeholder. It is now the real product detail page — the
 * highest-value page this property owns and the only one carrying `Product`
 * structured data — so the block is gone. Leaving it would have kept the
 * entire catalog out of every index, Google's and every AI engine's alike,
 * while the sitemap and the schema quietly worked for nobody.
 *
 * `/dev/` is a rendering probe, not content. It also carries
 * `robots: { index: false, follow: false }` on the page itself; this line only
 * saves the fetch.
 *
 * WHY AI CRAWLERS ARE NAMED EXPLICITLY. `User-agent: *` already allows them,
 * so these rules change nothing today — that is the point. They are here so a
 * future "block the scrapers" edit has to make a deliberate decision about
 * each one instead of catching them in a wildcard. GPTBot, ClaudeBot,
 * PerplexityBot and Google-Extended are the crawlers that decide whether this
 * catalog can be CITED in an AI answer; blocking them removes the citation,
 * not just the training.
 */
const AI_CRAWLERS = [
  "GPTBot",
  "ChatGPT-User",
  "OAI-SearchBot",
  "ClaudeBot",
  "Claude-User",
  "anthropic-ai",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot-Extended",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/dev/", "/track"],
      },
      {
        userAgent: AI_CRAWLERS,
        allow: "/",
        disallow: ["/dev/"],
      },
    ],
    sitemap: `${SITE.url}/sitemap.xml`,
    host: SITE.url,
  };
}
