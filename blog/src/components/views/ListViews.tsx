import { notFound } from "next/navigation";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { getAdConfig, getCategories, getFeed, searchPosts } from "@/lib/api";
import { type Locale, categoryPath, isCursor, localePath, t } from "@/lib/i18n";
import { categoryJsonLd, ldJson, pageMeta } from "@/lib/seo";
import { Header } from "../shell/Header";
import { AdSlot } from "../ads/AdSlot";
import { PostCard } from "../posts/PostCard";
import { Feed } from "./Feed";

const other = (l: Locale): Locale => (l === "en" ? "ar" : "en");

// ── Category ──────────────────────────────────────────────────────────────
export async function categoryMetadata(locale: Locale, slug: string, cursor?: string): Promise<Metadata> {
  const cat = (await getCategories(locale)).find((c) => c.slug === decodeURIComponent(slug));
  if (!cat) return { title: t(locale).notFoundTitle, robots: { index: false } };
  const path = categoryPath(locale, cat.slug);
  return pageMeta({
    locale,
    title: cursor ? `${cat.name} — ${t(locale).olderPosts}` : cat.name,
    description: cat.description ?? `${cat.name} — ${t(locale).tagline}`,
    path: cursor ? `${path}/page/${cursor}` : path,
    alternates: { en: categoryPath("en", cat.slug), ar: categoryPath("ar", cat.slug) },
    // Deep pages are reachable and followed, but the category's first page
    // is the one that should rank.
    noindex: !!cursor,
  });
}

export async function CategoryView({ locale, slug, cursor }: { locale: Locale; slug: string; cursor?: string }) {
  const clean = decodeURIComponent(slug);
  if (cursor !== undefined && !isCursor(cursor)) notFound();
  const [categories, ads] = await Promise.all([getCategories(locale), getAdConfig()]);
  const cat = categories.find((c) => c.slug === clean);
  if (!cat) notFound();
  const feed = await getFeed(locale, cat.slug, cursor ?? null);
  if (cursor && feed.items.length === 0) notFound();
  const d = t(locale);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(categoryJsonLd(locale, cat, feed.items)) }} />
      <Header locale={locale} categories={categories} activeCategory={cat.slug} altHref={categoryPath(other(locale), cat.slug)} />
      <main id="main" className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--brand-text)]">{d.categories}</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-5xl">{cat.name}</h1>
        {cat.description && <p className="mt-3 max-w-2xl text-[var(--muted)]">{cat.description}</p>}
        <AdSlot slot="category_top" config={ads} locale={locale} className="my-8" />
        {feed.items.length ? (
          <Feed
            locale={locale}
            items={feed.items}
            nextCursor={feed.nextCursor}
            ads={ads}
            basePath={`/category/${encodeURIComponent(cat.slug)}`}
            firstPriority={cursor ? 0 : 3}
            sidebarSlot="home_sidebar"
          />
        ) : (
          <p className="py-20 text-center text-[var(--muted)]">{d.noResults}</p>
        )}
      </main>
    </>
  );
}

// ── Older posts (home pagination) ─────────────────────────────────────────
export function pagedMetadata(locale: Locale, cursor: string): Metadata {
  return pageMeta({
    locale,
    title: `${t(locale).olderPosts} — ${t(locale).brand}`,
    description: t(locale).tagline,
    path: localePath(locale, `/page/${cursor}`),
    alternates: {},
    noindex: true,
  });
}

export async function PagedView({ locale, cursor }: { locale: Locale; cursor: string }) {
  if (!isCursor(cursor)) notFound();
  const [feed, categories, ads] = await Promise.all([getFeed(locale, null, cursor), getCategories(locale), getAdConfig()]);
  if (!feed.items.length) notFound();
  const d = t(locale);
  return (
    <>
      <Header locale={locale} categories={categories} altHref={localePath(other(locale), "/")} />
      <main id="main" className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        <h1 className="mb-8 text-3xl font-bold">{d.olderPosts}</h1>
        <Feed locale={locale} items={feed.items} nextCursor={feed.nextCursor} ads={ads} basePath="/" sidebarSlot="home_sidebar" />
      </main>
    </>
  );
}

// ── Search (dynamic, noindex) ─────────────────────────────────────────────
export function searchMetadata(locale: Locale): Metadata {
  return pageMeta({
    locale,
    title: t(locale).search,
    description: t(locale).tagline,
    path: localePath(locale, "/search"),
    alternates: { en: "/search", ar: "/ar/search" },
    noindex: true,
  });
}

export async function SearchView({ locale, q }: { locale: Locale; q: string }) {
  const query = q.trim().slice(0, 80);
  const h = await headers();
  const ip = h.get("cf-connecting-ip") ?? h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  const [results, categories] = await Promise.all([
    query.length >= 2 ? searchPosts(locale, query, ip).catch(() => []) : Promise.resolve([]),
    getCategories(locale),
  ]);
  const d = t(locale);
  return (
    <>
      <Header locale={locale} categories={categories} altHref={localePath(other(locale), "/search")} />
      <main id="main" className="mx-auto max-w-7xl px-4 pt-10 sm:px-6">
        <form action={`/blog${localePath(locale, "/search")}`} role="search" className="max-w-xl">
          <label htmlFor="sq" className="sr-only">{d.search}</label>
          <input
            id="sq"
            name="q"
            type="search"
            defaultValue={query}
            maxLength={80}
            placeholder={d.searchPlaceholder}
            className="h-14 w-full rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 text-lg outline-none focus:border-[var(--brand)]"
          />
        </form>
        {query && <h1 className="mt-10 text-2xl font-bold">{d.searchResults(query)}</h1>}
        {query && results.length === 0 && <p className="mt-6 text-[var(--muted)]">{d.noResults}</p>}
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((p) => (
            <PostCard key={p.id} post={p} locale={locale} />
          ))}
        </div>
      </main>
    </>
  );
}
