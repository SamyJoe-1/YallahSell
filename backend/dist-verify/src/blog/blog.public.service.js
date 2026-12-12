"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlogPublicService = void 0;
const common_1 = require("@nestjs/common");
const blog_prisma_service_1 = require("../prisma/blog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const blog_constants_1 = require("./blog.constants");
const blog_cursor_1 = require("./blog.cursor");
const SITEMAP_PAGE = 40_000;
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
};
let BlogPublicService = class BlogPublicService {
    db;
    cache;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    async key(...parts) {
        const v = await this.cache.version(blog_constants_1.BLOG_NS);
        return `blog:v${v}:${parts.join(':')}`;
    }
    async categories(locale) {
        return this.cache.getOrLoad(await this.key('cats', locale), blog_constants_1.TTL.reference, async () => {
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
    async feed(locale, categorySlug, cursor) {
        const cur = (0, blog_cursor_1.decodeCursor)(cursor);
        const cacheKey = await this.key('feed', locale, categorySlug ?? '-', cur ? `${cur.at.getTime()}.${cur.id}` : '0');
        return this.cache.getOrLoad(cacheKey, blog_constants_1.TTL.list, async () => {
            let categoryId;
            if (categorySlug) {
                const cat = (await this.categories(locale)).find((c) => c.slug === categorySlug);
                if (!cat)
                    return { items: [], nextCursor: null };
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
                take: blog_constants_1.FEED_PAGE_SIZE + 1,
                select: CARD_SELECT,
            });
            const more = rows.length > blog_constants_1.FEED_PAGE_SIZE;
            const page = rows.slice(0, blog_constants_1.FEED_PAGE_SIZE);
            const items = await this.toCards(page, locale);
            const last = page[page.length - 1];
            return {
                items,
                nextCursor: more && last?.publishedAt ? (0, blog_cursor_1.encodeCursor)(last.publishedAt, last.postId) : null,
            };
        });
    }
    async featured(locale) {
        return this.cache.getOrLoad(await this.key('featured', locale), blog_constants_1.TTL.list, async () => {
            const rows = await this.db.blogPostTranslation.findMany({
                where: { locale, status: 'published', post: { featured: true, deletedAt: null } },
                orderBy: [{ publishedAt: 'desc' }, { postId: 'desc' }],
                take: 4,
                select: CARD_SELECT,
            });
            return this.toCards(rows, locale);
        });
    }
    async recent(locale, limit) {
        const n = Math.min(Math.max(limit, 1), 50);
        return this.cache.getOrLoad(await this.key('recent', locale, n), blog_constants_1.TTL.list, async () => {
            const rows = await this.db.blogPostTranslation.findMany({
                where: { locale, status: 'published' },
                orderBy: [{ publishedAt: 'desc' }, { postId: 'desc' }],
                take: n,
                select: CARD_SELECT,
            });
            return this.toCards(rows, locale);
        });
    }
    async post(locale, slug) {
        const clean = slug.slice(0, 160);
        return this.cache.getOrLoad(await this.key('post', locale, clean), blog_constants_1.TTL.document, async () => {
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
            const post = {
                ...card,
                contentHtml: tr.contentHtml,
                metaTitle: tr.metaTitle,
                metaDescription: tr.metaDescription,
                toc: tr.tocJson ? JSON.parse(tr.tocJson) : [],
                faq: tr.faqJson ? JSON.parse(tr.faqJson) : [],
                wordCount: tr.wordCount,
                related: await this.toCards(related, locale),
            };
            return { post, redirectSlug: null };
        });
    }
    async search(locale, q) {
        const norm = q.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 80);
        const words = norm
            .replace(/[+\-<>()~*"@]/g, ' ')
            .split(' ')
            .filter((w) => w.length >= 3)
            .slice(0, 6);
        if (!words.length)
            return [];
        const boolean = words.map((w) => `+${w}*`).join(' ');
        return this.cache.getOrLoad(await this.key('search2', locale, words.join(' ')), blog_constants_1.TTL.list, async () => {
            const hits = await this.db.$queryRaw `
        SELECT id FROM blog_post_translations
        WHERE locale = ${locale} AND status = 'published'
          AND MATCH(title, excerpt) AGAINST (${boolean} IN BOOLEAN MODE)
        LIMIT 24`;
            if (!hits.length)
                return [];
            const rows = await this.db.blogPostTranslation.findMany({
                where: { id: { in: hits.map((h) => h.id) } },
                select: { ...CARD_SELECT, id: true },
            });
            rows.sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
            return this.toCards(rows, locale);
        });
    }
    async sitemap(page) {
        const p = Math.max(0, Math.min(page, 10_000));
        return this.cache.getOrLoad(await this.key('sitemap', p), blog_constants_1.TTL.list, async () => {
            const total = await this.db.blogPost.count({
                where: { status: 'published', deletedAt: null },
            });
            const posts = await this.db.blogPost.findMany({
                where: { status: 'published', deletedAt: null },
                orderBy: { id: 'asc' },
                skip: p * SITEMAP_PAGE,
                take: SITEMAP_PAGE,
                select: {
                    updatedAt: true,
                    translations: {
                        where: { status: 'published' },
                        select: { locale: true, slug: true, updatedAt: true },
                    },
                },
            });
            const entries = posts.flatMap((post) => post.translations.map((t) => ({
                locale: t.locale,
                slug: t.slug,
                updatedAt: (t.updatedAt > post.updatedAt ? t.updatedAt : post.updatedAt).toISOString(),
                alternates: post.translations.map((a) => ({ locale: a.locale, slug: a.slug })),
            })));
            return { entries, pages: Math.max(1, Math.ceil(total / SITEMAP_PAGE)) };
        });
    }
    async adConfig() {
        const slots = await this.cache.getOrLoad(await this.key('ads'), blog_constants_1.TTL.reference, async () => {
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
                provider: s.provider,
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
        });
        const now = Date.now();
        return {
            adsenseClient: process.env.BLOG_ADSENSE_CLIENT || null,
            slots: slots.map((s) => ({
                ...s,
                creatives: s.creatives
                    .filter((c) => (!c.startsAt || Date.parse(c.startsAt) <= now) &&
                    (!c.endsAt || Date.parse(c.endsAt) > now))
                    .map(({ startsAt: _s, endsAt: _e, ...rest }) => rest),
            })),
        };
    }
    async toCards(rows, locale) {
        if (!rows.length)
            return [];
        const alts = await this.db.blogPostTranslation.findMany({
            where: { postId: { in: rows.map((r) => r.postId) }, status: 'published' },
            select: { postId: true, locale: true, slug: true },
        });
        const byPost = new Map();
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
            publishedAt: r.publishedAt,
            updatedAt: r.updatedAt > r.post.updatedAt ? r.updatedAt : r.post.updatedAt,
            readingMinutes: r.readingMinutes,
            featured: r.post.featured,
            alternates: byPost.get(r.postId.toString()) ?? [],
        }));
    }
};
exports.BlogPublicService = BlogPublicService;
exports.BlogPublicService = BlogPublicService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [blog_prisma_service_1.BlogPrismaService,
        cache_service_1.CacheService])
], BlogPublicService);
//# sourceMappingURL=blog.public.service.js.map