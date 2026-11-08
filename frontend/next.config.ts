import type { NextConfig } from "next";

/**
 * The API origin as seen from THIS Next server (not from the browser).
 * Runtime-read, unprefixed — see src/lib/api-url.ts for why the prefix matters.
 */
const INTERNAL_GRAPHQL_URL =
    process.env.INTERNAL_GRAPHQL_URL ?? "http://localhost:4000/graphql";

const nextConfig: NextConfig = {
  /**
   * Emits .next/standalone — a self-contained server carrying only the traced
   * dependencies. Without it a Docker image has to ship the entire node_modules
   * tree, which is roughly an order of magnitude larger and slows every pull,
   * deploy and rollback.
   */
  output: "standalone",

  /**
   * DEV ONLY (ignored by `next build`/`start`): keep compiled routes alive.
   * Default is to evict a route after 60s idle / beyond 5 buffered, so the next
   * hard load (ctrl+click = new document) recompiles it for 1-5s while the
   * loading skeleton sits frozen. Navigation "feels instant" afterwards only
   * because the route is hot again.
   */
  onDemandEntries: {
    maxInactiveAge: 60 * 60 * 1000,
    pagesBufferLength: 50,
  },

  /**
   * Same-origin `/graphql`.
   *
   * The client always POSTs to a relative `/graphql`, so no API host is ever
   * compiled into the bundle. Something has to forward it:
   *
   *  - PRODUCTION (Docker): Caddy terminates the request and proxies /graphql
   *    straight to the API container. It never reaches Next, so this rewrite is
   *    unused there.
   *  - DEVELOPMENT (`next dev` on the host, API on :4000): nothing sits in
   *    front, so this rewrite is what makes the relative URL work at all.
   *
   * The value resolves at BUILD time (rewrites compile into the routes
   * manifest). That is acceptable only because production never takes this
   * path — Caddy intercepts first.
   */
  /**
   * The six-service catalog was consolidated into three brands: Dropshipping
   * stays as-is, Sourcing + Warehousing + Logistics merged into YallahShip,
   * and Call Center + B2B Sales merged into YallahCare. These were public,
   * indexed pages (`/services/<slug>`, both locale prefixes), so old links
   * and search results get a permanent redirect to the merged page instead
   * of a 404.
   */
  async redirects() {
    // One canonical host: www → apex (the canonical tag already says apex, so
    // leaving both live splits link equity and fails the www-canonicalization
    // SEO check). Needs the proxy to forward the original Host header.
    const wwwToApex = {
      source: "/:path*",
      has: [{ type: "host" as const, value: "www.yallahsell.com" }],
      destination: "https://yallahsell.com/:path*",
      permanent: true,
    };
    const toYallaship = ["sourcing", "warehousing", "logistics"];
    const toYallacare = ["call-center", "b2b-sales"];
    const entries = [
      ...toYallaship.map((slug) => [slug, "yallaship"] as const),
      ...toYallacare.map((slug) => [slug, "yallacare"] as const),
    ];
    return [
      wwwToApex,
      ...entries.flatMap(([from, to]) => [
        { source: `/services/${from}`, destination: `/services/${to}`, permanent: true },
        { source: `/ar/services/${from}`, destination: `/ar/services/${to}`, permanent: true },
      ]),
    ];
  },

  /**
   * Un-hashed files in /public (flags, brand art, hero poster) ship with no
   * Cache-Control, so every repeat view revalidates them — Lighthouse's
   * "efficient cache lifetimes". `_next/static` is already immutable.
   */
  async headers() {
    const cache = [
      {
        key: "Cache-Control",
        value: "public, max-age=2592000, stale-while-revalidate=86400",
      },
    ];
    return [
      "/flags/:path*",
      "/brand/:path*",
      "/banners/:path*",
      "/other/:path*",
      "/hero_thumb.jpg",
    ].map((source) => ({ source, headers: cache }));
  },

  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 2592000,
    // 60 for the hero poster + logo (Lighthouse "improve image delivery");
    // 75 stays the default everywhere else. Next 16 rejects unlisted values.
    qualities: [60, 75],
  },

  async rewrites() {
    // The API origin, derived from the GraphQL URL rather than configured
    // twice: two env vars that must agree is one env var and a future outage.
    const API_ORIGIN = INTERNAL_GRAPHQL_URL.replace(/\/graphql\/?$/, "");
    return [
      { source: "/graphql", destination: INTERNAL_GRAPHQL_URL },
      /**
       * REST passthrough — currently only the export download.
       *
       * `src/lib/api-url.ts` builds `/api/admin/exports/<id>` so the browser
       * fetches same-origin with its bearer token. Without this rewrite that
       * path hits Next's own router and 404s, and the failure surfaces as
       * "the file could not be downloaded" long after the export succeeded.
       */
      { source: "/api/:path*", destination: `${API_ORIGIN}/:path*` },
      /**
       * Partner REST API + Swagger docs — proxied so partners hit the main
       * domain (yallahsell.com/partner/docs, yallahsell.com/partner/orders, …)
       * instead of a separate API subdomain or port.
       */
      { source: "/partner/:path*", destination: `${API_ORIGIN}/partner/:path*` },
      /**
       * Uploaded media (`/uploads/<folder>/<uuid>.<ext>`). Production serves it
       * at Caddy before Next is reached; this keeps `next dev` showing the same
       * files (store logos, banners, product images) instead of 404s.
       */
      { source: "/uploads/:path*", destination: `${API_ORIGIN}/uploads/:path*` },
    ];
  },
};

export default nextConfig;
