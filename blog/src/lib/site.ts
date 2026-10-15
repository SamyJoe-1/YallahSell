/**
 * Cross-property wiring for the blog. The blog is served at
 * https://yallahsell.com/blog — same origin as the main site, by reverse proxy
 * (blog/docs/DEPLOY.md) — so it inherits the apex domain's authority instead
 * of starting a subdomain from zero.
 *
 * NEXT_PUBLIC_* are inlined at build time; they are stable per environment.
 */
export const BASE_PATH = "/blog";

export const SITE = {
  name: "YallahSell Blog",
  /** Main site origin (no trailing slash). */
  mainUrl: (process.env.NEXT_PUBLIC_MAIN_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  /** This app's canonical origin + base path, e.g. https://yallahsell.com/blog */
  url: (process.env.NEXT_PUBLIC_BLOG_URL ?? "http://localhost:3004/blog").replace(/\/$/, ""),
  /** Production builds only are indexable; every other environment is noindex. */
  indexable: process.env.NEXT_PUBLIC_BLOG_INDEXABLE === "1",
  twitter: process.env.NEXT_PUBLIC_TWITTER_HANDLE ?? "",
} as const;

/** The organization entity is OWNED by the main site; the blog only references it. */
export const ORG_ID = `${SITE.mainUrl}/#organization`;
export const BLOG_ID = `${SITE.url}#blog`;

/**
 * Server-side GraphQL endpoint — runtime env, never baked (see the catalog's
 * lib/site.ts for the full rationale). 127.0.0.1, not localhost (Windows ::1).
 */
export function graphqlUrl(): string {
  return process.env.INTERNAL_GRAPHQL_URL ?? "http://127.0.0.1:4000/graphql";
}

/**
 * Where `/uploads/...` is publicly served. Production: the apex domain (the
 * proxy forwards /uploads to the API). Dev: the API directly.
 */
const ASSET_ORIGIN = (process.env.NEXT_PUBLIC_ASSET_ORIGIN ?? "http://127.0.0.1:4000").replace(/\/$/, "");

/** Absolute URL for an uploaded asset path (`/uploads/...`). */
export function assetUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  return `${ASSET_ORIGIN}${path}`;
}
