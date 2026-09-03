import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";

/**
 * Storefront cache invalidation hook, called by the backend's cache-admin
 * flush — never by a browser.
 *
 * WHY THIS ENDPOINT EXISTS
 * ------------------------
 * `lib/catalog.ts` caches the API hop with `next: { revalidate }`, and the
 * homepage is ISR (`export const revalidate = 60`). Flushing Redis alone does
 * not clear this tier: an operator fixes data in SQL, flushes the backend
 * cache, and the public site keeps serving the old render until its own window
 * elapses. Without this hook, "flush" is a half-truth.
 *
 * WHY IT IS SAFE TO CALL UNDER LOAD
 * ----------------------------------
 * `revalidateTag` marks entries stale rather than evicting them. Next keeps
 * serving the existing render while it regenerates in the background and
 * dedupes concurrent regeneration per route — so no visitor waits and there is
 * no stampede. The backend calls this only AFTER it has flushed and re-warmed
 * Redis, so the regeneration reads a warm key rather than falling through to
 * MySQL.
 *
 * SECURITY
 * --------
 * Bearer token, compared in constant time. An unauthenticated cache-buster
 * would be a free way to force endless regeneration — cheap DoS against both
 * this app and the API behind it. Unauthorised callers get a flat 401 with no
 * detail, and the tag list is whitelisted so a caller cannot invalidate
 * arbitrary tags. `force-dynamic` keeps the route itself from ever being
 * cached or statically evaluated at build time.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Only tags this app actually attaches to fetches.
 *
 * MUST stay in sync with `CATALOG_TAGS` in `lib/catalog.ts`. A tag attached to
 * a fetch but missing here is silently dropped: the caller gets a 200 and the
 * page stays stale, which is the hardest kind of cache bug to find because
 * every observable signal says the invalidation succeeded. `catalog:product`
 * was exactly that — attached by `fetchProduct`, absent from this set.
 */
const ALLOWED_TAGS = new Set([
  "catalog",
  "catalog:home",
  "catalog:list",
  "catalog:facets",
  "catalog:search",
  "catalog:product",
  "landing:page",
]);

function tokenMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  // timingSafeEqual throws on length mismatch, so compare lengths first —
  // length is not the secret, the bytes are.
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request): Promise<NextResponse> {
  const secret = process.env.NEXT_REVALIDATE_SECRET;
  if (!secret) {
    // Misconfiguration must fail closed, never open.
    console.error("[revalidate] NEXT_REVALIDATE_SECRET is not set — refusing.");
    return NextResponse.json({ error: "Not configured" }, { status: 503 });
  }

  const header = request.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!provided || !tokenMatches(provided, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let tags: unknown;
  try {
    ({ tags } = (await request.json()) as { tags?: unknown });
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!Array.isArray(tags) || tags.some((t) => typeof t !== "string")) {
    return NextResponse.json(
      { error: "Body must be { tags: string[] }" },
      { status: 400 },
    );
  }

  const accepted = (tags as string[]).filter((t) => ALLOWED_TAGS.has(t));
  const rejected = (tags as string[]).filter((t) => !ALLOWED_TAGS.has(t));

  // The "max" profile is load-bearing, not boilerplate. With it, the tag is
  // marked STALE: Next keeps serving the existing render and refreshes in the
  // background on the next visit (stale-while-revalidate). Omitting it — the
  // deprecated single-argument form — EXPIRES the entry immediately, so the
  // next request is a blocking cache miss. On a busy marketplace that turns a
  // routine flush into a latency spike plus a burst of rebuilds. Never drop
  // this argument.
  for (const tag of accepted) revalidateTag(tag, "max");

  console.log(
    `[revalidate] revalidated: ${accepted.join(", ") || "none"}` +
      (rejected.length ? ` · ignored unknown: ${rejected.join(", ")}` : ""),
  );

  return NextResponse.json({
    revalidated: accepted,
    ignored: rejected,
    at: new Date().toISOString(),
  });
}
