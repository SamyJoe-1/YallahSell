import { gql } from "../graphql";

/**
 * Blog admin API (the separate Blog dashboard under /blog-admin).
 * Every call is authenticated; the backend enforces the `blog.*` permissions.
 */

export type BlogPostStatus = "draft" | "scheduled" | "published" | "archived";
export type BlogAdProvider = "off" | "adsense" | "direct";
export type BlogLocale = "en" | "ar";

export interface BlogAdminRow {
  id: string;
  status: BlogPostStatus;
  featured: boolean;
  categoryName: string | null;
  titleEn: string | null;
  titleAr: string | null;
  slugEn: string | null;
  slugAr: string | null;
  coverUrl: string | null;
  authorName: string;
  publishedAt: string | null;
  updatedAt: string;
  viewsTotal: number;
}

export interface BlogTranslation {
  locale: BlogLocale;
  slug: string;
  title: string;
  excerpt: string;
  metaTitle: string | null;
  metaDescription: string | null;
  coverAlt: string | null;
  contentJson: string;
}

export interface BlogAdminPost {
  id: string;
  status: BlogPostStatus;
  featured: boolean;
  categoryId: number | null;
  coverUrl: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
  publishedAt: string | null;
  version: number;
  authorName: string;
  translations: BlogTranslation[];
}

export interface BlogCategory {
  id: number;
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string | null;
  descriptionAr: string | null;
  sortOrder: number;
  postsCount: number;
}

export interface BlogCreative {
  id: number;
  slotKey: string;
  name: string;
  imageUrl: string;
  mobileImageUrl: string | null;
  linkUrl: string;
  alt: string;
  weight: number;
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
}

export interface BlogSlot {
  key: string;
  provider: BlogAdProvider;
  adsenseSlotId: string | null;
  creatives: BlogCreative[];
}

export interface BlogTotals {
  views: number;
  uniques: number;
  sessions: number;
  bounceRate: number;
  readRate: number;
  avgReadSeconds: number;
  pagesPerSession: number;
  adblockRate: number;
}
export interface BlogDimRow {
  value: string;
  views: number;
}
export interface BlogAnalytics {
  from: string;
  to: string;
  totals: BlogTotals;
  previous: BlogTotals;
  series: Array<{ day: string; views: number; uniques: number }>;
  topPosts: Array<{
    postId: string;
    title: string;
    locale: BlogLocale;
    slug: string;
    views: number;
    uniques: number;
    readRate: number;
    avgReadSeconds: number;
  }>;
  sources: BlogDimRow[];
  referrers: BlogDimRow[];
  searchEngines: BlogDimRow[];
  aiAssistants: BlogDimRow[];
  countries: BlogDimRow[];
  devices: BlogDimRow[];
  browsers: BlogDimRow[];
  locales: BlogDimRow[];
  depth: { d25: number; d50: number; d75: number; d100: number };
  ads: Array<{ slotKey: string; label: string; impressions: number; clicks: number; ctr: number }>;
  publishedPosts: number;
  liveViews30m: number;
}

const ROW = `id status featured categoryName titleEn titleAr slugEn slugAr coverUrl authorName publishedAt updatedAt viewsTotal`;
const POST = `id status featured categoryId coverUrl coverWidth coverHeight publishedAt version authorName translations { locale slug title excerpt metaTitle metaDescription coverAlt contentJson }`;
const CAT = `id slug nameEn nameAr descriptionEn descriptionAr sortOrder postsCount`;
const SLOT = `key provider adsenseSlotId creatives { id slotKey name imageUrl mobileImageUrl linkUrl alt weight startsAt endsAt active }`;
const TOT = `views uniques sessions bounceRate readRate avgReadSeconds pagesPerSession adblockRate`;
const DIM = `value views`;

export async function fetchBlogPosts(args: {
  status?: BlogPostStatus | null;
  categoryId?: number | null;
  q?: string | null;
  cursor?: string | null;
}): Promise<{ items: BlogAdminRow[]; nextCursor: string | null; total: number }> {
  const d = await gql<{ blogAdminPosts: { items: BlogAdminRow[]; nextCursor: string | null; total: number } }>(
    `query BlogAdminPosts($s: BlogPostStatus, $c: Int, $q: String, $k: String) {
      blogAdminPosts(status: $s, categoryId: $c, q: $q, cursor: $k) { items { ${ROW} } nextCursor total }
    }`,
    { s: args.status ?? null, c: args.categoryId ?? null, q: args.q ?? null, k: args.cursor ?? null },
    { auth: true },
  );
  return d.blogAdminPosts;
}

export async function fetchBlogPost(id: string): Promise<BlogAdminPost> {
  const d = await gql<{ blogAdminPost: BlogAdminPost }>(
    `query BlogAdminPost($id: ID!) { blogAdminPost(id: $id) { ${POST} } }`,
    { id },
    { auth: true },
  );
  return d.blogAdminPost;
}

export interface BlogPostSaveInput {
  id?: string | null;
  version?: number | null;
  categoryId: number | null;
  featured: boolean;
  coverUrl: string | null;
  coverWidth: number | null;
  coverHeight: number | null;
  translations: Array<Omit<BlogTranslation, "locale"> & { locale: BlogLocale }>;
  idempotencyKey?: string | null;
}

export async function saveBlogPost(input: BlogPostSaveInput): Promise<BlogAdminPost> {
  const d = await gql<{ saveBlogPost: BlogAdminPost }>(
    `mutation SaveBlogPost($i: BlogPostSaveInput!) { saveBlogPost(input: $i) { ${POST} } }`,
    { i: input },
    { auth: true },
  );
  return d.saveBlogPost;
}

export async function setBlogPostStatus(input: {
  id: string;
  version: number;
  status: BlogPostStatus;
  publishedAt?: string | null;
}): Promise<BlogAdminPost> {
  const d = await gql<{ setBlogPostStatus: BlogAdminPost }>(
    `mutation SetBlogPostStatus($i: BlogPostStatusInput!) { setBlogPostStatus(input: $i) { ${POST} } }`,
    { i: input },
    { auth: true },
  );
  return d.setBlogPostStatus;
}

export async function deleteBlogPost(id: string): Promise<void> {
  await gql(`mutation DeleteBlogPost($id: ID!) { deleteBlogPost(id: $id) }`, { id }, { auth: true });
}

export async function fetchBlogCategories(): Promise<BlogCategory[]> {
  const d = await gql<{ blogAdminCategories: BlogCategory[] }>(
    `query BlogAdminCategories { blogAdminCategories { ${CAT} } }`,
    {},
    { auth: true },
  );
  return d.blogAdminCategories;
}

export async function saveBlogCategory(input: Omit<BlogCategory, "id" | "postsCount"> & { id?: number | null }): Promise<BlogCategory> {
  const d = await gql<{ saveBlogCategory: BlogCategory }>(
    `mutation SaveBlogCategory($i: BlogCategoryInput!) { saveBlogCategory(input: $i) { ${CAT} } }`,
    { i: input },
    { auth: true },
  );
  return d.saveBlogCategory;
}

export async function deleteBlogCategory(id: number): Promise<void> {
  await gql(`mutation DeleteBlogCategory($id: Int!) { deleteBlogCategory(id: $id) }`, { id }, { auth: true });
}

export async function fetchBlogSlots(): Promise<BlogSlot[]> {
  const d = await gql<{ blogAdminAdSlots: BlogSlot[] }>(`query BlogAdminAdSlots { blogAdminAdSlots { ${SLOT} } }`, {}, { auth: true });
  return d.blogAdminAdSlots;
}

export async function saveBlogSlot(input: { slotKey: string; provider: BlogAdProvider; adsenseSlotId: string | null }): Promise<BlogSlot[]> {
  const d = await gql<{ saveBlogAdSlot: BlogSlot[] }>(
    `mutation SaveBlogAdSlot($i: BlogAdSlotInput!) { saveBlogAdSlot(input: $i) { ${SLOT} } }`,
    { i: input },
    { auth: true },
  );
  return d.saveBlogAdSlot;
}

export async function saveBlogCreative(input: Omit<BlogCreative, "id"> & { id?: number | null }): Promise<BlogSlot[]> {
  const d = await gql<{ saveBlogAdCreative: BlogSlot[] }>(
    `mutation SaveBlogAdCreative($i: BlogAdCreativeInput!) { saveBlogAdCreative(input: $i) { ${SLOT} } }`,
    { i: input },
    { auth: true },
  );
  return d.saveBlogAdCreative;
}

export async function deleteBlogCreative(id: number): Promise<BlogSlot[]> {
  const d = await gql<{ deleteBlogAdCreative: BlogSlot[] }>(
    `mutation DeleteBlogAdCreative($id: Int!) { deleteBlogAdCreative(id: $id) { ${SLOT} } }`,
    { id },
    { auth: true },
  );
  return d.deleteBlogAdCreative;
}

export async function fetchBlogAnalytics(from: string, to: string): Promise<BlogAnalytics> {
  const d = await gql<{ blogAnalytics: BlogAnalytics }>(
    `query BlogAnalytics($f: String!, $t: String!) {
      blogAnalytics(from: $f, to: $t) {
        from to publishedPosts liveViews30m
        totals { ${TOT} } previous { ${TOT} }
        series { day views uniques }
        topPosts { postId title locale slug views uniques readRate avgReadSeconds }
        sources { ${DIM} } referrers { ${DIM} } searchEngines { ${DIM} } aiAssistants { ${DIM} }
        countries { ${DIM} } devices { ${DIM} } browsers { ${DIM} } locales { ${DIM} }
        depth { d25 d50 d75 d100 }
        ads { slotKey label impressions clicks ctr }
      }
    }`,
    { f: from, t: to },
    { auth: true },
  );
  return d.blogAnalytics;
}

/** Public URL of a post on yallahsell.com/blog (for "View" links). */
export function blogPublicUrl(locale: BlogLocale, slug: string): string {
  const base = (process.env.NEXT_PUBLIC_BLOG_URL ?? "http://localhost:3004/blog").replace(/\/$/, "");
  return `${base}${locale === "ar" ? "/ar" : ""}/${encodeURIComponent(slug)}`;
}

/**
 * `uploadMedia` returns an absolute URL on the API origin. The blog stores
 * uploads ORIGIN-LESS (`/uploads/…`) and resolves them against its own asset
 * origin, so a dev/staging/prod move never leaves dead image URLs behind.
 */
export function toUploadPath(url: string): string {
  const m = /\/uploads\/[^?#]+$/.exec(url);
  return m ? m[0] : url;
}
