import { buildSafe, getAdConfig, getCategories, getFeatured, getFeed } from "@/lib/api";
import Link from "next/link";
import { type Locale, categoryPath, localePath, t } from "@/lib/i18n";
import { blogJsonLd, ldJson } from "@/lib/seo";
import { Header } from "../shell/Header";
import { HeroBackdrop } from "../hero/HeroBackdrop";
import { CompactPost, FeaturedPost } from "../posts/PostCard";
import { AdSlot } from "../ads/AdSlot";
import { Feed } from "./Feed";

/**
 * Home = posts, immediately. No hero banner, no FAQ, no marketing blocks:
 * a slim masthead (the h1 for SEO), then the lead story above the fold, then
 * the grid. The three.js field lives BEHIND the masthead as decoration only.
 */
export async function HomeView({ locale }: { locale: Locale }) {
  const d = t(locale);
  const [feed, featured, categories, ads] = await Promise.all([
    buildSafe(getFeed(locale, null, null), { items: [], nextCursor: null }),
    buildSafe(getFeatured(locale), []),
    buildSafe(getCategories(locale), []),
    getAdConfig(),
  ]);
  const lead = featured[0] ?? feed.items[0];
  // Side list: the other featured posts first, then the newest — 4 stories.
  const pool = [...featured, ...feed.items].filter((p, i, all) => p.id !== lead?.id && all.findIndex((x) => x.id === p.id) === i);
  const side = pool.slice(0, 4);
  const shown = new Set([lead?.id, ...side.map((s) => s.id)]);
  const grid = feed.items.filter((p) => !shown.has(p.id));

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(blogJsonLd(locale, feed.items)) }} />
      <Header locale={locale} categories={categories} altHref={localePath(locale === "en" ? "ar" : "en", "/")} />
      <main id="main">
        <section className="relative isolate overflow-hidden border-b border-[var(--line)]">
          <HeroBackdrop />
          <div className="mx-auto max-w-7xl px-4 pb-8 pt-10 sm:px-6 sm:pb-10 sm:pt-14">
            <h1 className="max-w-3xl text-[1.75rem] font-extrabold leading-[1.15] tracking-tight text-[var(--ink)] sm:text-4xl lg:text-5xl">
              {d.tagline}
            </h1>
            <ul className="mt-6 flex flex-wrap gap-2" aria-label={d.categories}>
              {categories.map((c) => (
                <li key={c.id}>
                  <Link
                    href={categoryPath(locale, c.slug)}
                    className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-sm font-semibold transition hover:border-[var(--brand)] hover:text-[var(--brand)]"
                  >
                    {c.name}
                    <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-xs font-medium tabular-nums text-[var(--muted)]">{c.postsCount}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
          {lead ? (
            <div className="grid gap-10 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
              <FeaturedPost post={lead} locale={locale} />
              {side.length > 0 && (
                <aside aria-labelledby="top-stories">
                  <h2 id="top-stories" className="mb-5 border-b-2 border-[var(--ink)] pb-2 text-sm font-bold uppercase tracking-[0.15em]">
                    {d.featured}
                  </h2>
                  <div className="divide-y divide-[var(--line)]">
                    {side.map((p) => (
                      <div key={p.id} className="py-4 first:pt-0">
                        <CompactPost post={p} locale={locale} />
                      </div>
                    ))}
                  </div>
                </aside>
              )}
            </div>
          ) : (
            <p className="py-24 text-center text-[var(--muted)]">{d.noResults}</p>
          )}

          <AdSlot slot="home_top" config={ads} locale={locale} className="my-12" />

          {grid.length > 0 && (
            <section aria-labelledby="latest" className="mt-12">
              <h2 id="latest" className="mb-8 border-b-2 border-[var(--ink)] pb-2 text-sm font-bold uppercase tracking-[0.15em]">{d.latest}</h2>
              <Feed
                locale={locale}
                items={grid}
                nextCursor={feed.nextCursor}
                ads={ads}
                basePath="/"
                sidebarSlot="home_sidebar"
              />
            </section>
          )}
        </div>
      </main>
    </>
  );
}
