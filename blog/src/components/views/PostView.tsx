import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { getAdConfig, getCategories, getPost } from "@/lib/api";
import { type Locale, categoryPath, formatDate, localePath, postPath, t } from "@/lib/i18n";
import { abs, altPaths, ldJson, pageMeta, postJsonLd } from "@/lib/seo";
import { splitAtSlots } from "@/lib/ads";
import { Header } from "../shell/Header";
import { AdSlot } from "../ads/AdSlot";
import { PostCard } from "../posts/PostCard";
import { Cover } from "../posts/Cover";
import { ShareBar } from "../islands/ShareBar";

export async function postMetadata(locale: Locale, slug: string): Promise<Metadata> {
  const { post } = await getPost(locale, decodeURIComponent(slug));
  if (!post) return { title: t(locale).notFoundTitle, robots: { index: false } };
  return pageMeta({
    locale,
    title: post.metaTitle || post.title,
    description: post.metaDescription || post.excerpt,
    path: postPath(locale, post.slug),
    alternates: altPaths(post),
    // Per-post 1200×630 card from [slug]/og.png/route.tsx.
    image: `${abs(postPath(locale, post.slug))}/og.png`,
    type: "article",
    article: {
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt,
      section: post.categoryName,
      authors: [post.authorName],
    },
  });
}

export async function PostView({ locale, slug }: { locale: Locale; slug: string }) {
  const clean = decodeURIComponent(slug);
  const { post, redirectSlug } = await getPost(locale, clean);
  // Old slug → one-hop 308 (permanent) to the current URL (seo-launch #10).
  if (!post && redirectSlug) permanentRedirect(postPath(locale, redirectSlug));
  if (!post) notFound();

  const d = t(locale);
  const [categories, ads] = await Promise.all([getCategories(locale), getAdConfig()]);
  const other: Locale = locale === "en" ? "ar" : "en";
  const alt = post.alternates.find((a) => a.locale === other);
  const url = abs(postPath(locale, post.slug));
  const parts = splitAtSlots(post.contentHtml);
  const updated = post.updatedAt.slice(0, 10) !== post.publishedAt.slice(0, 10);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ldJson(postJsonLd(locale, post)) }} />
      <div className="read-progress" aria-hidden />
      <Header
        locale={locale}
        categories={categories}
        activeCategory={post.categorySlug}
        altHref={alt ? postPath(other, alt.slug) : null}
      />
      <main id="main" className="mx-auto max-w-7xl px-4 pt-8 sm:px-6">
        <nav aria-label="Breadcrumb" className="text-sm text-[var(--muted)]">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li><Link href={localePath(locale, "/")} className="hover:text-[var(--brand)]">{d.home}</Link></li>
            {post.categorySlug && post.categoryName && (
              <>
                <li aria-hidden>/</li>
                <li><Link href={categoryPath(locale, post.categorySlug)} className="hover:text-[var(--brand)]">{post.categoryName}</Link></li>
              </>
            )}
            <li aria-hidden>/</li>
            <li aria-current="page" className="line-clamp-1 max-w-[50ch] text-[var(--ink)]">{post.title}</li>
          </ol>
        </nav>

        <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
          <article data-post-id={post.id} className="min-w-0">
            <header>
              <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-5xl">{post.title}</h1>
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--muted)]">
                <span>{d.by} <span className="font-semibold text-[var(--ink)]">{post.authorName}</span></span>
                <span aria-hidden>·</span>
                <span>{d.published} <time dateTime={post.publishedAt}>{formatDate(locale, post.publishedAt)}</time></span>
                {updated && (
                  <>
                    <span aria-hidden>·</span>
                    <span>{d.updated} <time dateTime={post.updatedAt}>{formatDate(locale, post.updatedAt)}</time></span>
                  </>
                )}
                <span aria-hidden>·</span>
                <span>{d.minRead(post.readingMinutes)}</span>
              </div>
            </header>

            {/* GEO: a quotable, self-contained answer up top (speakable). */}
            <p className="post-summary mt-6 rounded-2xl border-s-4 border-[var(--color-accent-400)] bg-[var(--surface)] p-5 text-lg leading-relaxed">
              <span className="sr-only">{d.summary}: </span>
              {post.excerpt}
            </p>

            <figure className="mt-8">
              <Cover url={post.coverUrl} alt={post.coverAlt ?? post.title} label={post.categoryName} priority hover={false} rounded="rounded-3xl" sizes="(min-width:1280px) 880px, (min-width:1024px) 70vw, 100vw" />
            </figure>

            <AdSlot slot="post_top" config={ads} locale={locale} className="my-8" />

            <div className="prose mt-8 max-w-[72ch]">
              {parts.map((p, i) =>
                "slot" in p ? (
                  <AdSlot key={`s${i}`} slot={p.slot} config={ads} locale={locale} className="my-10" />
                ) : (
                  <div key={`h${i}`} className="prose-part" dangerouslySetInnerHTML={{ __html: p.html }} />
                ),
              )}
            </div>

            <AdSlot slot="post_bottom" config={ads} locale={locale} className="my-10" />

            <div className="mt-10 border-t border-[var(--line)] pt-6">
              <ShareBar url={url} title={post.title} labels={{ share: d.share, copy: d.copyLink, copied: d.copied }} />
            </div>
          </article>

          <aside className="hidden lg:block">
            <div className="sticky top-24 space-y-8">
              {post.toc.length > 1 && (
                <nav aria-labelledby="toc-h" className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
                  <p id="toc-h" className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">{d.contents}</p>
                  <ol className="mt-3 space-y-2 text-sm">
                    {post.toc.map((h) => (
                      <li key={h.id} className={h.level === 3 ? "ps-4" : ""}>
                        <a href={`#${h.id}`} className="text-[var(--muted)] transition hover:text-[var(--brand)]">{h.text}</a>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}
              <AdSlot slot="post_sidebar" config={ads} locale={locale} />
            </div>
          </aside>
        </div>

        {post.related.length > 0 && (
          <section aria-labelledby="related" className="mt-20">
            <h2 id="related" className="mb-6 text-2xl font-bold">{d.related}</h2>
            <div className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
              {post.related.map((r) => (
                <PostCard key={r.id} post={r} locale={locale} />
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  );
}
