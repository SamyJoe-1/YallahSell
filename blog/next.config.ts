import type { NextConfig } from "next";

/** API origin as seen from THIS server (runtime, unprefixed). */
const API_ORIGIN = (process.env.INTERNAL_GRAPHQL_URL ?? "http://127.0.0.1:4000/graphql").replace(/\/graphql$/, "");
const MAIN = process.env.NEXT_PUBLIC_MAIN_URL ?? "http://localhost:3000";

/**
 * Content-Security-Policy.
 *
 * 'unsafe-inline' on script-src is a deliberate, stated trade: pages are
 * statically generated (ISR), so a per-request nonce is impossible, and we
 * need inline JSON-LD + the pre-paint theme script. The XSS boundary is
 * enforced earlier instead: article HTML is rendered from an allow-list and
 * sanitized at SAVE time (backend blog.content.ts), so no user-controlled
 * markup reaches the page unsanitized. Ad networks need their own origins.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"} https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://fundingchoicesmessages.google.com https://www.googletagmanager.com`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https:${process.env.NODE_ENV === "production" ? "" : " http://127.0.0.1:4000 http://localhost:4000"}`,
  "font-src 'self' data:",
  "connect-src 'self' https://*.google.com https://*.googlesyndication.com https://*.doubleclick.net https://www.google-analytics.com",
  "frame-src https://*.doubleclick.net https://*.googlesyndication.com https://*.google.com https://www.youtube-nocookie.com",
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(process.env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : []),
].join("; ");

const nextConfig: NextConfig = {
  basePath: "/blog",
  output: "standalone",
  poweredByHeader: false,
  compress: true,
  reactStrictMode: true,
  images: {
    // AVIF first (≈30% smaller than WebP), WebP fallback — negotiated per browser.
    formats: ["image/avif", "image/webp"],
    deviceSizes: [360, 480, 640, 768, 1024, 1280, 1600],
    imageSizes: [96, 160, 240, 320, 400],
    minimumCacheTTL: 31536000,
    // Next 16 refuses to optimize images from private IPs (SSRF guard). Dev
    // serves uploads from 127.0.0.1; production never does.
    dangerouslyAllowLocalIP: process.env.NODE_ENV !== "production",
    // Uploaded covers are served from NEXT_PUBLIC_ASSET_ORIGIN (the apex domain
    // in production, the API in dev) — derived from it, never hardcoded, so the
    // image optimizer accepts exactly the host this deployment really uses.
    remotePatterns: (() => {
      const u = new URL(process.env.NEXT_PUBLIC_ASSET_ORIGIN ?? "http://127.0.0.1:4000");
      const protocol = u.protocol === "https:" ? ("https" as const) : ("http" as const);
      const base = { protocol, hostname: u.hostname, pathname: "/uploads/**" };
      return [
        u.port ? { ...base, port: u.port } : base,
        // dev convenience: the second local API port used by tests
        ...(process.env.NODE_ENV === "production" ? [] : [{ protocol: "http" as const, hostname: "127.0.0.1", port: "4100", pathname: "/uploads/**" }]),
      ];
    })(),
  },
  experimental: {
    // Inline the (small) CSS into the HTML: one fewer render-blocking request
    // on every first visit — the single biggest FCP win for a content site.
    inlineCss: true,
  },
  async headers() {
    const security = [
      { key: "Content-Security-Policy", value: CSP },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    ];
    return [
      { source: "/:path*", headers: security },
      // Hashed BUILD assets never change at a given URL — PRODUCTION ONLY.
      // In `next dev` a chunk keeps its filename while its contents change on
      // every edit; marking those immutable made a normal browser window serve
      // a stale stylesheet for a year (a broken layout that incognito, with no
      // cache, never showed). Next already sets the right header in prod; this
      // is belt-and-braces there and must stay OFF in dev.
      ...(process.env.NODE_ENV === "production"
        ? [{ source: "/_next/static/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] }]
        : []),
    ];
  },
  /**
   * DEV ONLY routing for what production's reverse proxy does: the analytics
   * beacon and uploaded media live on the API. basePath:false because these
   * paths sit OUTSIDE /blog.
   */
  async rewrites() {
    return [
      { source: "/blog-api/:path*", destination: `${API_ORIGIN}/blog-api/:path*`, basePath: false },
      { source: "/uploads/:path*", destination: `${API_ORIGIN}/uploads/:path*`, basePath: false },
    ];
  },
  async redirects() {
    // /blog/en/* is never canonical — English is unprefixed.
    return [
      { source: "/en/:path*", destination: "/:path*", permanent: true },
      // Only reachable on the app's own port (prod proxy sends just /blog*).
      { source: "/", destination: "/blog", permanent: false, basePath: false },
    ];
  },
  env: { NEXT_PUBLIC_MAIN_URL: MAIN },
};

export default nextConfig;
