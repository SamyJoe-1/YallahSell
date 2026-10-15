/**
 * Start-up warm-up — the fix for "the deploy looks fine and the home page is empty".
 *
 * `next build` prerenders `/`, `/ar`, `/llms.txt`, the sitemap and the feeds. In
 * a Docker build there is NO API to read from (the backend is another container
 * that does not exist yet), so those pages are baked from the empty fallback in
 * lib/api.ts `buildSafe` — and ISR then treats them as fresh for an hour. A
 * visitor in that hour sees "No articles matched". Verified by simulation.
 *
 * So when the container starts, in the background:
 *   1. wait until the API actually answers a blog query;
 *   2. POST our own /api/revalidate for the `blog` tag (marks every baked page
 *      stale — the same hook the backend uses after an edit);
 *   3. request each baked page twice: stale-while-revalidate serves the stale
 *      copy to the first request and regenerates behind it, so the second is
 *      the real one.
 * Never blocks start-up and never throws: if the API takes ten minutes, the
 * blog still serves (empty) pages meanwhile and heals as soon as it appears.
 * Production only — in dev nothing is prerendered from a missing API.
 */
const PAGES = [
  "/blog",
  "/blog/ar",
  "/blog/llms.txt",
  "/blog/sitemap.xml",
  "/blog/sitemaps/categories.xml",
  "/blog/sitemaps/posts-0.xml",
  "/blog/feed.xml",
  "/blog/ar/feed.xml",
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function apiReady(): Promise<boolean> {
  try {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (process.env.BLOG_INTERNAL_TOKEN) headers["x-blog-internal"] = process.env.BLOG_INTERNAL_TOKEN;
    const res = await fetch(process.env.INTERNAL_GRAPHQL_URL ?? "http://127.0.0.1:4000/graphql", {
      method: "POST",
      headers,
      body: JSON.stringify({ query: "{ blogCategories(locale:\"en\"){ id } }" }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return false;
    const body = (await res.json()) as { errors?: unknown[] };
    return !body.errors?.length;
  } catch {
    return false;
  }
}

async function warm(): Promise<void> {
  const secret = process.env.BLOG_REVALIDATE_SECRET;
  const base = `http://127.0.0.1:${process.env.PORT ?? "3004"}`;
  if (!secret) return;

  // 1. our own server must be listening, and the API must be answering
  for (let i = 0; i < 200; i++) {
    if (await apiReady()) {
      try {
        const self = await fetch(`${base}/blog/api/revalidate`, {
          method: "POST",
          headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" },
          body: JSON.stringify({ tags: ["blog"] }),
          signal: AbortSignal.timeout(4000),
        });
        if (self.ok) break; // server is up and the hook accepted us
      } catch {
        /* our own HTTP server is not listening yet — keep waiting */
      }
    }
    await sleep(3000);
  }

  // 3. regenerate each baked page (request 1 = stale + triggers rebuild, 2 = fresh)
  for (const path of PAGES) {
    for (let pass = 0; pass < 2; pass++) {
      try {
        await fetch(`${base}${path}`, { signal: AbortSignal.timeout(15000) });
      } catch {
        /* a page failing to warm is not fatal; it heals on its own revalidate window */
      }
      await sleep(pass === 0 ? 1500 : 200);
    }
  }
  console.log("[blog] start-up warm-up complete");
}

export function register(): void {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  void warm();
}
