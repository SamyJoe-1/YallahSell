import type { NextConfig } from "next";
import { storePreviewOrigins } from "./src/lib/store.preview";

/**
 * The API origin as seen from THIS Next server (not from the browser).
 * Runtime-read, unprefixed — see src/lib/site.ts (`graphqlUrl`) for why.
 */
// 127.0.0.1, not localhost — see src/lib/site.ts (`graphqlUrl`) for why.
const INTERNAL_GRAPHQL_URL =
  process.env.INTERNAL_GRAPHQL_URL ?? "http://127.0.0.1:4000/graphql";

const nextConfig: NextConfig = {
  /**
   * Emits .next/standalone — a self-contained server carrying only the traced
   * dependencies. Without it a Docker image has to ship the entire node_modules
   * tree, which is roughly an order of magnitude larger and slows every pull,
   * deploy and rollback.
   */
  output: "standalone",

  // Never stop a build to ask "Upgrade now / Skip". Upgrades are done by hand.
  experimental: { agentUpgrade: false },

  /**
   * Same-origin `/graphql` — see frontend/next.config.ts for the full rationale.
   * Production routes this at Caddy; this rewrite exists so `next dev` on the
   * host still resolves the relative URL the client sends.
   */
  async rewrites() {
    const API_ORIGIN = INTERNAL_GRAPHQL_URL.replace(/\/graphql\/?$/, "");
    return [
      { source: "/graphql", destination: INTERNAL_GRAPHQL_URL },
      // Uploaded media — Caddy serves it in production; this is dev parity
      // (a store logo uploaded from the dashboard is a `/uploads/...` path).
      { source: "/uploads/:path*", destination: `${API_ORIGIN}/uploads/:path*` },
    ];
  },

  /**
   * 087 — store theme stylesheets are linked with a `?v=` version
   * (`lib/store.themes.ts` CSS_VERSION), so the file at a given URL never
   * changes: cache it for a year, at the browser and at the CDN.
   */
  async headers() {
    return [
      /**
       * 103 — baseline hardening on every page EXCEPT the editor preview
       * (which sets its own frame-ancestors below). No other site may frame a
       * store (clickjacking a checkout), the browser may not MIME-sniff, and
       * powerful device APIs are off. A full `script-src` CSP is NOT set: seller
       * ad pixels (Meta/TikTok/Snap/...) inject their own scripts by design.
       */
      {
        source: "/((?!s/preview|lp/preview).*)",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
        ],
      },
      /**
       * 088 — only the dashboard may frame the store editor's live preview
       * (the page itself also ignores messages from anyone else).
       */
      {
        source: "/lp/preview",
        headers: [
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors 'self' ${storePreviewOrigins().join(" ")}`,
          },
        ],
      },
      {
        source: "/s/preview/product",
        headers: [
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors 'self' ${storePreviewOrigins().join(" ")}`,
          },
        ],
      },
      {
        source: "/s/preview",
        headers: [
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors 'self' ${storePreviewOrigins().join(" ")}`,
          },
        ],
      },
      {
        source: "/store-themes/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
