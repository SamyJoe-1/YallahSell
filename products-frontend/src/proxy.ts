import { NextResponse, type NextRequest } from "next/server";
import { STORE_HOST_MARK } from "@/lib/store-host";

/**
 * 090 — merchant stores on their OWN hosts.
 *
 *   store521.yallahsell.app/p/x   ─┐
 *   shop.brand.com/p/x            ─┴→ rewrite → /s/~<slug>/p/x
 *
 * The catalog's own host (SITE.url) and localhost pass straight through, so
 * nothing changes for the catalog, `/lp/*` or the existing `/s/<slug>` URLs.
 *
 * WHY `~<slug>` AND NOT `<slug>`: the store pages build their links from a
 * base path. Under `/s/<slug>` the base is `/s/<slug>`; on the store's own
 * host it is ''. Encoding that in the route PARAM (instead of reading the Host
 * header in the page) keeps every store page statically cacheable — the two
 * variants are simply two cache entries. See `storeRoute()` in lib/store-host.
 *
 * Which store a host is: `storeHost(host)` on the API (Redis-cached, negatives
 * too), plus a 60s in-process copy here so a busy shop costs nothing per
 * request. A host that is not the store's CANONICAL one (its subdomain, once a
 * custom domain is active) gets a 308 to the canonical host — one URL per
 * page for search engines.
 */

const INTERNAL_GRAPHQL_URL = process.env.INTERNAL_GRAPHQL_URL ?? "http://127.0.0.1:4000/graphql";

/** Hosts that are the catalog itself — never a store. */
const OWN_HOSTS = new Set(
  [process.env.NEXT_PUBLIC_SITE_URL, process.env.NEXT_PUBLIC_MAIN_URL, "http://localhost", "http://127.0.0.1"]
    .filter((u): u is string => Boolean(u))
    .map((u) => {
      try {
        return new URL(u).hostname.toLowerCase();
      } catch {
        return "";
      }
    })
    .filter(Boolean),
);

/** Paths that are not store pages and must keep working on any host. */
const PASS_THROUGH = /^\/(?:_next|graphql|uploads|store-themes|api|lp|fonts|favicon\.ico|icon|apple-icon)(?:\/|$)/;

type HostAnswer = { slug: string; homeUrl: string } | null;
const memo = new Map<string, { at: number; v: HostAnswer }>();
const MEMO_MS = 60_000;
const MEMO_MAX = 5_000;

async function lookup(host: string): Promise<HostAnswer | undefined> {
  const hit = memo.get(host);
  if (hit && Date.now() - hit.at < MEMO_MS) return hit.v;
  try {
    const res = await fetch(INTERNAL_GRAPHQL_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query: "query($h: String!) { storeHost(host: $h) { slug homeUrl } }",
        variables: { h: host },
      }),
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    const json = (await res.json()) as { data?: { storeHost: HostAnswer } };
    if (!json.data) return undefined;
    if (memo.size >= MEMO_MAX) memo.clear();
    memo.set(host, { at: Date.now(), v: json.data.storeHost });
    return json.data.storeHost;
  } catch {
    // API down: serve the stale answer if we have one, else let it 404 below.
    return hit?.v ?? undefined;
  }
}

export async function proxy(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase().replace(/:\d+$/, "");
  if (!host || OWN_HOSTS.has(host)) return NextResponse.next();

  const { pathname, search } = req.nextUrl;
  if (PASS_THROUGH.test(pathname)) return NextResponse.next();

  const store = await lookup(host);
  if (store === undefined) {
    return new NextResponse("Store temporarily unavailable", { status: 503, headers: { "retry-after": "30" } });
  }
  if (!store) return new NextResponse("Not found", { status: 404 });

  // One canonical host per store (subdomain → custom domain once it is live).
  const canonical = new URL(store.homeUrl);
  if (canonical.hostname !== host && (req.method === "GET" || req.method === "HEAD")) {
    return NextResponse.redirect(new URL(pathname + search, canonical), 308);
  }

  // `/s/<slug>/…` typed on the store's own host → the clean path.
  const legacy = `/s/${store.slug}`;
  if (pathname === legacy || pathname.startsWith(`${legacy}/`)) {
    return NextResponse.redirect(new URL((pathname.slice(legacy.length) || "/") + search, req.url), 308);
  }

  const url = req.nextUrl.clone();
  url.pathname = `/s/${STORE_HOST_MARK}${store.slug}${pathname === "/" ? "" : pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
