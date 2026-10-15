import { getRecent, searchPosts, type Card } from "@/lib/api";
import { assetUrl } from "@/lib/site";
import { isLocale } from "@/lib/i18n";

/**
 * GET /blog/api/search?q=…&l=en|ar — feeds the search pop-up.
 *
 * Thin proxy over the API's `blogSearch` so the browser never talks to
 * GraphQL directly (no CORS, no internal token in the client). Two rules:
 *  - the VISITOR's IP is forwarded, so the API's 20/min search limit applies
 *    per person, not to this server;
 *  - responses are never cached by shared caches (private, no-store) — the
 *    API already caches results in Redis for 6h.
 * Empty/short `q` returns the latest posts, so the pop-up is useful before
 * anyone types.
 */
export interface SearchHit {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  category: string | null;
  cover: string | null;
  date: string;
  minutes: number;
}

const toHit = (c: Card): SearchHit => ({
  id: c.id,
  slug: c.slug,
  title: c.title,
  excerpt: c.excerpt,
  category: c.categoryName,
  cover: assetUrl(c.coverUrl),
  date: c.publishedAt,
  minutes: c.readingMinutes,
});

export async function GET(req: Request) {
  const url = new URL(req.url);
  const l = url.searchParams.get("l") ?? "en";
  const q = (url.searchParams.get("q") ?? "").normalize("NFKC").trim().slice(0, 80);
  const headers = { "cache-control": "private, no-store" };
  if (!isLocale(l)) return Response.json({ items: [], mode: "error" }, { status: 400, headers });

  try {
    if (q.length < 2) {
      const items = (await getRecent(l, 5)).map(toHit);
      return Response.json({ items, mode: "recent" }, { headers });
    }
    const ip =
      req.headers.get("cf-connecting-ip") ?? req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    const items = (await searchPosts(l, q, ip)).slice(0, 8).map(toHit);
    return Response.json({ items, mode: "search" }, { headers });
  } catch (e) {
    // Rate-limited or API down: say so without a stack; the pop-up shows its
    // own message and "see all results" still works.
    const limited = /too many/i.test((e as Error).message);
    return Response.json({ items: [], mode: limited ? "limited" : "error" }, { status: limited ? 429 : 502, headers });
  }
}
