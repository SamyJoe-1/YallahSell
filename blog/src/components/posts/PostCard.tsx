import Link from "next/link";
import type { Card } from "@/lib/api";
import { type Locale, categoryPath, formatDate, postPath, t } from "@/lib/i18n";
import { Cover } from "./Cover";

/** Category · date · read time — the same meta line everywhere. */
function Meta({ post, locale }: { post: Card; locale: Locale }) {
  const d = t(locale);
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[var(--muted)]">
      {post.categorySlug && post.categoryName && (
        <Link
          href={categoryPath(locale, post.categorySlug)}
          className="relative z-10 font-semibold uppercase tracking-wide text-[var(--brand-text)] hover:underline"
        >
          {post.categoryName}
        </Link>
      )}
      {post.categoryName && <span aria-hidden>·</span>}
      <time dateTime={post.publishedAt}>{formatDate(locale, post.publishedAt)}</time>
      <span aria-hidden>·</span>
      <span>{d.minRead(post.readingMinutes)}</span>
    </div>
  );
}

/** Standard grid card: cover on top, text below. No box, no border — whitespace does the work. */
export function PostCard({ post, locale, priority = false }: { post: Card; locale: Locale; priority?: boolean }) {
  return (
    <article className="card-lift reveal group relative flex flex-col">
      <Cover
        url={post.coverUrl}
        alt={post.coverAlt ?? ""}
        label={post.categoryName}
        priority={priority}
        sizes="(min-width:1280px) 384px, (min-width:768px) 45vw, 100vw"
      />
      <div className="mt-4 flex flex-1 flex-col">
        <Meta post={post} locale={locale} />
        <h3 className="mt-2 text-lg font-bold leading-snug tracking-tight">
          {/* Stretched link: the whole card is one real <a>. */}
          <Link href={postPath(locale, post.slug)} className="after:absolute after:inset-0 group-hover:text-[var(--brand)]">
            {post.title}
          </Link>
        </h3>
        <p className="mt-2 line-clamp-2 text-[15px] leading-relaxed text-[var(--muted)]">{post.excerpt}</p>
      </div>
    </article>
  );
}

/** Lead story: same 16:9 cover, just bigger, with a larger headline. LCP. */
export function FeaturedPost({ post, locale }: { post: Card; locale: Locale }) {
  return (
    <article className="card-lift group relative">
      <Cover
        url={post.coverUrl}
        alt={post.coverAlt ?? ""}
        label={post.categoryName}
        priority
        rounded="rounded-3xl"
        sizes="(min-width:1280px) 760px, (min-width:1024px) 60vw, 100vw"
      />
      <div className="mt-5">
        <Meta post={post} locale={locale} />
        <h2 className="mt-3 text-2xl font-bold leading-tight tracking-tight sm:text-[2.1rem]">
          <Link href={postPath(locale, post.slug)} className="after:absolute after:inset-0 group-hover:text-[var(--brand)]">
            {post.title}
          </Link>
        </h2>
        <p className="mt-3 line-clamp-3 text-base leading-relaxed text-[var(--muted)] sm:text-lg">{post.excerpt}</p>
        <p className="mt-4 text-sm text-[var(--muted)]">
          {t(locale).by} <span className="font-semibold text-[var(--ink)]">{post.authorName}</span>
        </p>
      </div>
    </article>
  );
}

/** Compact row for the lead's side list: small 16:9 cover beside the headline. */
export function CompactPost({ post, locale }: { post: Card; locale: Locale }) {
  return (
    <article className="group relative grid grid-cols-[140px_1fr] items-start gap-4 sm:grid-cols-[168px_1fr]">
      <Cover url={post.coverUrl} alt={post.coverAlt ?? ""} label={post.categoryName} rounded="rounded-xl" sizes="168px" />
      <div className="min-w-0">
        <Meta post={post} locale={locale} />
        <h3 className="mt-1.5 line-clamp-3 font-bold leading-snug">
          <Link href={postPath(locale, post.slug)} className="after:absolute after:inset-0 group-hover:text-[var(--brand)]">
            {post.title}
          </Link>
        </h3>
      </div>
    </article>
  );
}
