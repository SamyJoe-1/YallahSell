import { Injectable } from '@nestjs/common';
import { BlogPrismaService } from '../prisma/blog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { Prisma } from '../prisma/blog/generated';
import {
  BLOG_NS,
  BlogLocale,
  FEED_PAGE_SIZE,
  TTL,
} from './blog.constants';
import { decodeCursor, encodeCursor } from './blog.cursor';
import type {
  BlogAdConfigModel,
  BlogAdSlotPublicModel,
  BlogCategoryModel,
  BlogFeedModel,
  BlogPostCardModel,
  BlogPostModel,
  BlogPostResultModel,
  BlogSitemapPageModel,
} from './blog.models';
import { BlogAdProviderEnum } from './blog.models';

const SITEMAP_PAGE = 40_000; // < 50k/file limit, with headroom for alternates

/** A durable creative row as cached — the time window is applied per request. */
interface CachedCreative {
  id: number;
  imageUrl: string;
  mobileImageUrl: string | null;
  linkUrl: string;
  alt: string;
  weight: number;
  startsAt: string | null;
  endsAt: string | null;
}
interface CachedSlot extends Omit<BlogAdSlotPublicModel, 'creatives'> {
  creatives: CachedCreative[];
}

const CARD_SELECT = {
  postId: true,
  locale: true,
  slug: true,
  title: true,
  excerpt: true,
  coverAlt: true,
  readingMinutes: true,
  publishedAt: true,
  updatedAt: true,
  post: {
    select: {
      coverUrl: true,
      coverWidth: true,
      coverHeight: true,
      authorName: true,
      featured: true,
      updatedAt: true,
      category: { select: { slug: true, nameEn: true, nameAr: true } },
    },
  },
} satisfies Prisma.BlogPostTranslationSelect;

type CardRow = Prisma.BlogPostTranslationGetPayload<{ select: typeof CARD_SELECT }>;

/**
 * Public (unauthenticated) blog reads.
 *
 * CACHE POLICY (§5.1 — every method states it):
 *   key      blog:v{ver(blog)}:<kind>:<args>
 *   TTL      categories/ad config 30d, post 7d, lists/search/sitemap 6h
 *   fresh    BlogAdminService bumps `blog` on EVERY write (and the scheduler
 *            when it publishes) — so TTL never decides freshness.
 *   clock    ad creative windows (starts/ends) are evaluated OUTSIDE the cache.
 *
 * QUERY SHAPE: every feed is ONE range scan on ix_blog_tr_feed /
 * ix_blog_tr_cat_feed (status, published_at and category_id are denormalized
 * onto translations), with a keyset cursor — never OFFSET.
 */
@Injectable()
export class BlogPublicService {
  constructor(
    private readonly db: BlogPrismaService,
    private readonly cache: CacheService,
  ) {}

  private async key(...parts: Array<string | number>): Promise<string> {
    const v = await this.cache.version(BLOG_NS);
    return `blog:v${v}:${parts.join(':')}`;
  }

  // ── categories ──────────────────────────────────────────────────────────
  async categories(locale: BlogLocale): Promise<BlogCategoryModel[]> {
    return this.cache.getOrLoad(await this.key('cats', locale), TTL.reference, async () => {
      const rows = await this.db.blogCategory.findMany({
        where: { deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      });
      return rows.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: locale === 'ar' ? c.nameAr : c.nameEn,
        description: (locale === 'ar' ? c.descriptionAr : c.descriptionEn) ?? null,
        postsCount: c.postsCount,
      }));
    });
  }

  // ── feeds ───────────────────────────────────────────────────────────────
  async feed(
    locale: BlogLocale,
    categorySlug: string | null,
    cursor: string | null,
  ): Promise<BlogFeedModel> {
    const cur = decodeCursor(cursor);
    const cacheKey = await this.key(
      'feed',
      locale,
      categorySlug ?? '-',
      cur ? `${cur.at.getTime()}.${cur.id}` : '0',
    );
    return this.cache.getOrLoad(cacheKey, TTL.list, async () => {
      let categoryId: number | undefined;
      if (categorySlug) {
        const cat = (await this.categories(locale)).find((c) => c.slug === categorySlug);
        if (!cat) return { items: [], nextCursor: null };
        categoryId = cat.id;
      }
      const rows = await this.db.blogPostTranslation.findMany({
        where: {
          locale,
          status: 'published',
          ...(categoryId ? { categoryId } : {}),
          ...(cur
            ? {
                OR: [
                  { publishedAt: { lt: cur.at } },
                  { publishedAt: cur.at, postId: { lt: cur.id } },
                ],
              }
            : {}),
        },
        orderBy: [{ publishedAt: 'desc' }, { postId: 'desc' }],
        take: FEED_PAGE_SIZE + 1,
        select: CARD_SELECT,
      });
      const more = rows.length > FEED_PAGE_SIZE;
      const page = rows.slice(0, FEED_PAGE_SIZE);
      const items = await this.toCards(page, locale);
      const last = page[page.length - 1];
      return {
        items,
        nextCursor: more && last?.publishedAt ? encodeCursor(last.publishedAt, last.postId) : null,
      };
    });
  }

  /** Featured strip on the home page (≤ 4). */
  async featured(locale: BlogLocale): Promise<BlogPostCardModel[]> {
    return this.cache.getOrLoad(await this.key('featured', locale), TTL.list, async () => {
      // Featured posts are few; this filters a small published set by PK join.
      const rows = await this.db.blogPostTranslation.findMany({
        where: { locale, status: 'published', post: { featured: true, deletedAt: null } },
        orderBy: [{ publishedAt: 'desc' }, { postId: 'desc' }],
        take: 4,
        select: CARD_SELECT,
      });
      return this.toCards(rows, locale);
    });
  }

  /** Latest N for RSS / llms.txt (N ≤ 50). */
  async recent(locale: BlogLocale, limit: number): Promise<BlogPostCardModel[]> {
    const n = Math.min(Math.max(limit, 1), 50);
    return this.cache.getOrLoad(await this.key('recent', locale, n), TTL.list, async () => {
      const rows = await this.db.blogPostTranslation.findMany({
        where: { locale, status: 'published' },
        orderBy: [{ publishedAt: 'desc' }, { postId: 'desc' }],
        take: n,
        select: CARD_SELECT,
      });
      return this.toCards(rows, locale);
    });
  }

  // ── one post ────────────────────────────────────────────────────────────
  async post(locale: BlogLocale, slug: string): Promise<BlogPostResultModel> {
    const clean = slug.slice(0, 160);
    return this.cache.getOrLoad(await this.key('post', locale, clean), TTL.document, async () => {
      const tr = await this.db.blogPostTranslation.findUnique({
        where: { locale_slug: { locale, slug: clean } },
        select: {
          ...CARD_SELECT,
          status: true,
          categoryId: true,
          contentHtml: true,
          metaTitle: true,
          metaDescription: true,
          faqJson: true,
          tocJson: true,
          wordCount: true,
        },
      });
      if (!tr || tr.status !== 'published') {
        // Old slug? → its post's CURRENT slug in this locale, served as a 301.
        const r = await this.db.blogSlugRedirect.findUnique({
          where: { locale_oldSlug: { locale, oldSlug: clean } },
          select: { post: { select: { translations: { where: { locale, status: 'published' }, select: { slug: true } } } } },
        });
        const to = r?.post.translations[0]?.slug ?? null;
        return { post: null, redirectSlug: to && to !== clean ? to : null };
      }
      const [card] = await this.toCards([tr], locale);
      const related = tr.categoryId
        ? await this.db.blogPostTranslation.findMany({
            where: {
              locale,
              status: 'published',
              categoryId: tr.categoryId,
              postId: { not: tr.postId },
            },
            orderBy: [{ publishedAt: 'desc' }, { postId: 'desc' }],
            take: 4,
            select: CARD_SELECT,
          })
        : [];
      const post: BlogPostModel = {
        ...card,
        contentHtml: tr.contentHtml,
        metaTitle: tr.metaTitle,
        metaDescription: tr.metaDescription,
        toc: tr.tocJson ? (JSON.parse(tr.tocJson) as BlogPostModel['toc']) : [],
        faq: tr.faqJson ? (JSON.parse(tr.faqJson) as BlogPostModel['faq']) : [],
        wordCount: tr.wordCount,
        related: await this.toCards(related, locale),
      };
      return { post, redirectSlug: null };
    });
  }

  // ── search ──────────────────────────────────────────────────────────────
  /**
   * FULLTEXT over (title, excerpt) — an index lookup, not a LIKE scan.
   *
   * PREFIX, ALL-WORDS semantics: every typed word must match as a word PREFIX
   * (`+upsell*` finds "Upsells and cross-sells"), because this feeds a live
   * search pop-up where the last word is always half-typed. Natural-language
   * mode matches whole words only, which made every partial word return
   * nothing. Words under 3 characters are dropped (InnoDB's minimum token size
   * is 3; a shorter prefix can never match), so a lone "ab" returns [].
   *
   * Operators are stripped from the input first — a stray `"`, `*` or `-` must
   * never become boolean syntax. Cached 6h per normalized query (key `search2`:
   * the semantics changed, so old `search` entries must not be served).
   */
  async search(locale: BlogLocale, q: string): Promise<BlogPostCardModel[]> {
    const norm = q.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 80);
    const words = norm
      .replace(/[+\-<>()~*"@]/g, ' ')
      .split(' ')
      .filter((w) => w.length >= 3)
      .slice(0, 6);
    if (!words.length) return [];
    const boolean = words.map((w) => `+${w}*`).join(' ');
    return this.cache.getOrLoad(await this.key('search2', locale, words.join(' ')), TTL.list, async () => {
      const hits = await this.db.$queryRaw<Array<{ id: bigint }>>`
        SELECT id FROM blog_post_translations
        WHERE locale = ${locale} AND status = 'published'
          AND MATCH(title, excerpt) AGAINST (${boolean} IN BOOLEAN MODE)
        LIMIT 24`;
      if (!hits.length) return [];
      const rows = await this.db.blogPostTranslation.findMany({
        where: { id: { in: hits.map((h) => h.id) } },
        select: { ...CARD_SELECT, id: true },
      });
      // Newest first — boolean mode has no relevance order worth keeping.
      rows.sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
      return this.toCards(rows, locale);
    });
  }

  // ── sitemap ─────────────────────────────────────────────────────────────
  async sitemap(page: number): Promise<BlogSitemapPageModel> {
    const p = Math.max(0, Math.min(page, 10_000));
    return this.cache.getOrLoad(await this.key('sitemap', p), TTL.list, async () => {
      const total = await this.db.blogPost.count({
        where: { status: 'published', deletedAt: null },
      });
      const posts = await this.db.blogPost.findMany({
        where: { status: 'published', deletedAt: null },
        orderBy: { id: 'asc' },
        skip: p * SITEMAP_PAGE, // cold path (crawler, cached 6h) — OFFSET is fine here
        take: SITEMAP_PAGE,
        select: {
          updatedAt: true,
          translations: {
            where: { status: 'published' },
            select: { locale: true, slug: true, updatedAt: true },
          },
        },
      });
      const entries = posts.flatMap((post) =>
        post.translations.map((t) => ({
          locale: t.locale,
          slug: t.slug,
          updatedAt: (t.updatedAt > post.updatedAt ? t.updatedAt : post.updatedAt).toISOString() as unknown as Date,
          alternates: post.translations.map((a) => ({ locale: a.locale, slug: a.slug })),
        })),
      );
      return { entries, pages: Math.max(1, Math.ceil(total / SITEMAP_PAGE)) };
    });
  }

  // ── ads ─────────────────────────────────────────────────────────────────
  async adConfig(): Promise<BlogAdConfigModel> {
    const slots = await this.cache.getOrLoad<CachedSlot[]>(
      await this.key('ads'),
      TTL.reference,
      async () => {
        const rows = await this.db.blogAdSlot.findMany({
          include: {
            creatives: {
              where: { deletedAt: null, active: true },
              orderBy: { id: 'asc' },
            },
          },
        });
        return rows.map((s) => ({
          key: s.slotKey,
          provider: s.provider as BlogAdProviderEnum,
          adsenseSlotId: s.adsenseSlotId,
          creatives: s.creatives.map((c) => ({
            id: c.id,
            imageUrl: c.imageUrl,
            mobileImageUrl: c.mobileImageUrl,
            linkUrl: c.linkUrl,
            alt: c.alt,
            weight: c.weight,
            startsAt: c.startsAt?.toISOString() ?? null,
            endsAt: c.endsAt?.toISOString() ?? null,
          })),
        }));
      },
    );
    // Clock-derived: evaluated per request, never cached.
    const now = Date.now();
    return {
      adsenseClient: process.env.BLOG_ADSENSE_CLIENT || null,
      slots: slots.map((s) => ({
        ...s,
        creatives: s.creatives
          .filter(
            (c) =>
              (!c.startsAt || Date.parse(c.startsAt) <= now) &&
              (!c.endsAt || Date.parse(c.endsAt) > now),
          )
          .map(({ startsAt: _s, endsAt: _e, ...rest }) => rest),
      })),
    };
  }

  // ── mapping ─────────────────────────────────────────────────────────────
  /** Rows → cards, with ONE extra query for every alternate-language slug. */
  private async toCards(rows: CardRow[], locale: BlogLocale): Promise<BlogPostCardModel[]> {
    if (!rows.length) return [];
    const alts = await this.db.blogPostTranslation.findMany({
      where: { postId: { in: rows.map((r) => r.postId) }, status: 'published' },
      select: { postId: true, locale: true, slug: true },
    });
    const byPost = new Map<string, Array<{ locale: string; slug: string }>>();
    for (const a of alts) {
      const k = a.postId.toString();
      byPost.set(k, [...(byPost.get(k) ?? []), { locale: a.locale, slug: a.slug }]);
    }
    return rows.map((r) => ({
      id: r.postId.toString(),
      locale: r.locale,
      slug: r.slug,
      title: r.title,
      excerpt: r.excerpt,
      coverUrl: r.post.coverUrl,
      coverWidth: r.post.coverWidth,
      coverHeight: r.post.coverHeight,
      coverAlt: r.coverAlt,
      categorySlug: r.post.category?.slug ?? null,
      categoryName: r.post.category
        ? locale === 'ar'
          ? r.post.category.nameAr
          : r.post.category.nameEn
        : null,
      authorName: r.post.authorName,
      publishedAt: r.publishedAt as Date,
      updatedAt: r.updatedAt > r.post.updatedAt ? r.updatedAt : r.post.updatedAt,
      readingMinutes: r.readingMinutes,
      featured: r.post.featured,
      alternates: byPost.get(r.postId.toString()) ?? [],
    }));
  }
}
