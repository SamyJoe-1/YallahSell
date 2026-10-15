/** Blog-wide vocabulary. One place, imported by every blog file. */

export const BLOG_LOCALES = ['en', 'ar'] as const;
export type BlogLocale = (typeof BLOG_LOCALES)[number];

export function isBlogLocale(v: unknown): v is BlogLocale {
  return v === 'en' || v === 'ar';
}

/**
 * Fixed placement set — must match the seed in 001_blog_init.sql and the size
 * registry in blog/src/lib/ads.ts. The code owns WHERE ads can be; the admin
 * owns WHAT fills them.
 */
export const BLOG_AD_SLOT_KEYS = [
  'home_top',
  'home_infeed',
  'home_sidebar',
  'post_top',
  'post_incontent_1',
  'post_incontent_2',
  'post_sidebar',
  'post_bottom',
  'category_top',
  'mobile_anchor',
] as const;

/**
 * First path segments the public app owns. A post/category slug equal to one
 * of these would be shadowed by a route, so they are refused at save time.
 */
export const RESERVED_SLUGS = new Set([
  'ar',
  'en',
  'category',
  'search',
  'feed.xml',
  'sitemap.xml',
  'llms.txt',
  'llms-full.txt',
  'api',
  'page',
  'opengraph-image',
  '_next',
]);

/**
 * Cache policy (§5.1). Freshness comes from `bumpVersion(BLOG_NS)` on every
 * write; TTLs only reclaim cold keys.
 *   reference  categories, ad config        30d
 *   documents  one post                      7d
 *   lists      feeds, category pages, search 6h  (combinatorial keyspace)
 *   analytics  dashboard ranges              5m  (data changes every flush)
 */
export const BLOG_NS = 'blog';
export const BLOG_ANALYTICS_NS = 'blog-analytics';
export const TTL = {
  reference: 30 * 86400,
  document: 7 * 86400,
  list: 6 * 3600,
  analytics: 300,
} as const;

/** Public page size — fixed, so the combinatorial key space stays small. */
export const FEED_PAGE_SIZE = 12;
