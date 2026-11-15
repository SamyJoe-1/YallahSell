import type { MetadataRoute } from "next";
import { SITE } from "@/lib/marketing/content";

/**
 * Crawl policy for the marketing site.
 *
 * WHY AI CRAWLERS ARE NAMED EXPLICITLY. `User-agent: *` already allows them, so
 * these rules change nothing today — that is the point. They are here so a
 * future "block the scrapers" edit has to make a deliberate decision about each
 * one instead of catching them in a wildcard. These are the crawlers that decide
 * whether this site can be CITED in an AI answer; blocking them removes the
 * citation, not just the training.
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

/**
 * Authenticated and operator-only surfaces. Not access control — robots.txt is
 * publicly readable and advisory — just crawl-budget hygiene, backed by real
 * auth on the routes themselves.
 */
const DISALLOW = [
  "/dashboard",
  "/login",
  "/register",
  "/forgot-password",
  // Temporary content editor. Also noindex'd on the page itself.
  "/home/mdf",
  // Internal phone-normalizer test bench. Also noindex'd on the page itself.
  "/phone-checker",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: DISALLOW },
      { userAgent: AI_CRAWLERS, allow: "/", disallow: DISALLOW },
    ],
    // The blog is served at /blog by its own app (blog/), which cannot own
    // /robots.txt — so its sitemap index is declared here.
    sitemap: [`${SITE.url}/sitemap.xml`, `${SITE.url}/blog/sitemap.xml`],
    host: SITE.url,
  };
}
