import "server-only";
import { graphqlUrl } from "./site";
import type { Locale } from "./i18n";

/**
 * Server-only GraphQL client for the blog.
 *
 * Caching (the SECOND tier, §5.1): every call is a tagged `fetch` in Next's
 * data cache. The backend's BlogPublisherService POSTs to /api/revalidate on
 * every write with these tags, so a published edit is live within ~2s; the
 * `revalidate` window is only the backstop if that POST is ever lost.
 *
 * `x-blog-internal` exempts this server from the API's per-IP limits (every
 * render comes from one IP). Never sent from a browser — this module is
 * server-only.
 */
const REVALIDATE = 3600;

export class BlogApiError extends Error {}

async function gql<T>(
  query: string,
  variables: Record<string, unknown>,
  tags: string[],
  visitorIp?: string | null,
): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (visitorIp) {
    // Visitor-driven query (search): NOT exempt — the API rate-limits it per
    // real visitor IP, forwarded the way Cloudflare presents it.
    headers["cf-connecting-ip"] = visitorIp;
  } else if (process.env.BLOG_INTERNAL_TOKEN) {
    headers["x-blog-internal"] = process.env.BLOG_INTERNAL_TOKEN;
  }
  const res = await fetch(graphqlUrl(), {
    method: "POST",
    headers,
    body: JSON.stringify({ query, variables }),
    // Visitor queries are per-request (Redis caches them API-side); never
    // let Next's data cache key a response by one visitor's IP header.
    ...(visitorIp ? { cache: "no-store" as const } : { next: { revalidate: REVALIDATE, tags: ["blog", ...tags] } }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new BlogApiError(`Blog API HTTP ${res.status}`);
  const body = (await res.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (body.errors?.length) throw new BlogApiError(body.errors[0].message);
  return body.data as T;
}

export interface Alternate {
  locale: Locale;
  slug: string;
}
export interface Card {
  id: string;
  locale: Locale;
  slug: string;
  title: string;
  excerpt: string;
  coverUrl: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
  coverAlt: string | null;
  categorySlug: string | null;
  categoryName: string | null;
  authorName: string;
  publishedAt: string;
  updatedAt: string;
  readingMinutes: number;
  featured: boolean;
  alternates: Alternate[];
}
export interface Post extends Card {
  contentHtml: string;
  metaTitle: string | null;
  metaDescription: string | null;
  toc: Array<{ id: string; text: string; level: number }>;
  faq: Array<{ q: string; a: string }>;
  wordCount: number;
  related: Card[];
}
export interface Category {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  postsCount: number;
}
export interface AdCreative {
  id: number;
  imageUrl: string;
  mobileImageUrl: string | null;
  linkUrl: string;
  alt: string;
  weight: number;
}
export interface AdSlotConfig {
  key: string;
  provider: "off" | "adsense" | "direct";
  adsenseSlotId: string | null;
  creatives: AdCreative[];
}
export interface AdConfig {
  adsenseClient: string | null;
  slots: AdSlotConfig[];
}

const CARD = `id locale slug title excerpt coverUrl coverWidth coverHeight coverAlt categorySlug categoryName authorName publishedAt updatedAt readingMinutes featured alternates { locale slug }`;

export async function getCategories(locale: Locale): Promise<Category[]> {
  const d = await gql<{ blogCategories: Category[] }>(
    `query($l:String!){ blogCategories(locale:$l){ id slug name description postsCount } }`,
    { l: locale },
    ["blog-categories"],
  );
  return d.blogCategories;
}

export async function getFeed(
  locale: Locale,
  category: string | null,
  cursor: string | null,
): Promise<{ items: Card[]; nextCursor: string | null }> {
  const d = await gql<{ blogFeed: { items: Card[]; nextCursor: string | null } }>(
    `query($l:String!,$c:String,$k:String){ blogFeed(locale:$l, category:$c, cursor:$k){ items { ${CARD} } nextCursor } }`,
    { l: locale, c: category, k: cursor },
    ["blog-feed"],
  );
  return d.blogFeed;
}

export async function getFeatured(locale: Locale): Promise<Card[]> {
  const d = await gql<{ blogFeatured: Card[] }>(
    `query($l:String!){ blogFeatured(locale:$l){ ${CARD} } }`,
    { l: locale },
    ["blog-feed"],
  );
  return d.blogFeatured;
}

export async function getRecent(locale: Locale, limit: number): Promise<Card[]> {
  const d = await gql<{ blogRecent: Card[] }>(
    `query($l:String!,$n:Int!){ blogRecent(locale:$l, limit:$n){ ${CARD} } }`,
    { l: locale, n: limit },
    ["blog-feed"],
  );
  return d.blogRecent;
}

export async function getPost(
  locale: Locale,
  slug: string,
): Promise<{ post: Post | null; redirectSlug: string | null }> {
  const d = await gql<{ blogPost: { post: Post | null; redirectSlug: string | null } }>(
    `query($l:String!,$s:String!){ blogPost(locale:$l, slug:$s){ redirectSlug post { ${CARD} contentHtml metaTitle metaDescription wordCount toc { id text level } faq { q a } related { ${CARD} } } } }`,
    { l: locale, s: slug },
    [`blog-slug-${locale}-${slug}`],
  );
  return d.blogPost;
}

export async function searchPosts(locale: Locale, q: string, visitorIp: string | null): Promise<Card[]> {
  const d = await gql<{ blogSearch: Card[] }>(
    `query($l:String!,$q:String!){ blogSearch(locale:$l, q:$q){ ${CARD} } }`,
    { l: locale, q },
    ["blog-feed"],
    visitorIp ?? "0.0.0.0",
  );
  return d.blogSearch;
}

export async function getSitemap(page: number): Promise<{
  pages: number;
  entries: Array<{ locale: Locale; slug: string; updatedAt: string; alternates: Alternate[] }>;
}> {
  const d = await gql<{
    blogSitemap: {
      pages: number;
      entries: Array<{ locale: Locale; slug: string; updatedAt: string; alternates: Alternate[] }>;
    };
  }>(
    `query($p:Int!){ blogSitemap(page:$p){ pages entries { locale slug updatedAt alternates { locale slug } } } }`,
    { p: page },
    ["blog-feed"],
  );
  return d.blogSitemap;
}

export async function getAdConfig(): Promise<AdConfig> {
  try {
    const d = await gql<{ blogAdConfig: AdConfig }>(
      `{ blogAdConfig { adsenseClient slots { key provider adsenseSlotId creatives { id imageUrl mobileImageUrl linkUrl alt weight } } } }`,
      {},
      ["blog-ads"],
    );
    return d.blogAdConfig;
  } catch {
    // Ads must never take a page down.
    return { adsenseClient: null, slots: [] };
  }
}

/**
 * `next build` prerenders the home page with no API reachable (Docker build
 * stage). ONLY in that phase, a failed read becomes `fallback` so the build
 * succeeds; the first runtime revalidation fills the page in. At run time
 * errors still throw — ISR then keeps serving the last good page rather than
 * caching an empty one for an hour.
 */
export async function buildSafe<T>(p: Promise<T>, fallback: T): Promise<T> {
  if (process.env.NEXT_PHASE !== "phase-production-build") return p;
  try {
    return await p;
  } catch {
    return fallback;
  }
}
