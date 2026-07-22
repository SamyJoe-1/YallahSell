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
  async rewrites() {
    return [{ source: "/graphql", destination: INTERNAL_GRAPHQL_URL }];
  },
};

export default nextConfig;
