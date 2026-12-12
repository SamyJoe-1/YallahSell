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
exports.BlogAdminService = void 0;
const common_1 = require("@nestjs/common");
const blog_prisma_service_1 = require("../prisma/blog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const generated_1 = require("../prisma/blog/generated");
const blog_constants_1 = require("./blog.constants");
const blog_content_1 = require("./blog.content");
const blog_slug_1 = require("./blog.slug");
const blog_cursor_1 = require("./blog.cursor");
const blog_publisher_service_1 = require("./blog.publisher.service");
const blog_models_1 = require("./blog.models");
let BlogAdminService = class BlogAdminService {
    db;
    main;
    cache;
    publisher;
    constructor(db, main, cache, publisher) {
        this.db = db;
        this.main = main;
        this.cache = cache;
        this.publisher = publisher;
    }
    async invalidate(tags) {
        await this.cache.bumpVersion(blog_constants_1.BLOG_NS);
        this.publisher.publish(['blog', ...tags]);
    }
    async list(args) {
        const take = 25;
        const cur = (0, blog_cursor_1.decodeCursor)(args.cursor);
        const q = args.q?.trim().slice(0, 100);
        const where = {
            deletedAt: null,
            ...(args.status ? { status: args.status } : {}),
            ...(args.categoryId ? { categoryId: args.categoryId } : {}),
            ...(q ? { translations: { some: { title: { contains: q } } } } : {}),
        };
        const [rows, total] = await Promise.all([
            this.db.blogPost.findMany({
                where: {
                    ...where,
                    ...(cur
                        ? { OR: [{ updatedAt: { lt: cur.at } }, { updatedAt: cur.at, id: { lt: cur.id } }] }
                        : {}),
                },
                orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
                take: take + 1,
                include: {
                    category: { select: { nameEn: true } },
                    translations: { select: { locale: true, title: true, slug: true } },
                },
            }),
            this.db.blogPost.count({ where }),
        ]);
        const page = rows.slice(0, take);
        const last = page[page.length - 1];
        return {
            total,
            nextCursor: rows.length > take && last ? (0, blog_cursor_1.encodeCursor)(last.updatedAt, last.id) : null,
            items: page.map((p) => {
                const en = p.translations.find((t) => t.locale === 'en');
                const ar = p.translations.find((t) => t.locale === 'ar');
                return {
                    id: p.id.toString(),
                    status: p.status,
                    featured: p.featured,
                    categoryName: p.category?.nameEn ?? null,
                    titleEn: en?.title ?? null,
                    titleAr: ar?.title ?? null,
                    slugEn: en?.slug ?? null,
                    slugAr: ar?.slug ?? null,
                    coverUrl: p.coverUrl,
                    authorName: p.authorName,
                    publishedAt: p.publishedAt,
                    updatedAt: p.updatedAt,
                    viewsTotal: Number(p.viewsTotal),
                };
            }),
        };
    }
    async detail(id) {
        const p = await this.db.blogPost.findFirst({
            where: { id: BigInt(id), deletedAt: null },
            include: { translations: true },
        });
        if (!p)
            throw app_exception_1.AppException.notFound('Post not found');
        return {
            id: p.id.toString(),
            status: p.status,
            featured: p.featured,
            categoryId: p.categoryId,
            coverUrl: p.coverUrl,
            coverWidth: p.coverWidth,
            coverHeight: p.coverHeight,
            publishedAt: p.publishedAt,
            version: p.version,
            authorName: p.authorName,
            translations: p.translations.map((t) => ({
                locale: t.locale,
                slug: t.slug,
                title: t.title,
                excerpt: t.excerpt,
                metaTitle: t.metaTitle,
                metaDescription: t.metaDescription,
                coverAlt: t.coverAlt,
                contentJson: t.contentJson,
            })),
        };
    }
    async save(input, userId) {
        const locales = new Set();
        const prepared = input.translations.map((t) => {
            if (!(0, blog_constants_1.isBlogLocale)(t.locale))
                throw app_exception_1.AppException.validation('Unknown locale');
            if (locales.has(t.locale))
                throw app_exception_1.AppException.validation(`Duplicate ${t.locale} translation`);
            locales.add(t.locale);
            const { slug, error } = (0, blog_slug_1.validateSlug)(t.slug);
            if (error)
                throw app_exception_1.AppException.validation(error, { field: `slug.${t.locale}` });
            let doc;
            try {
                doc = JSON.parse(t.contentJson);
            }
            catch {
                throw app_exception_1.AppException.validation('Content is not valid editor JSON', { field: `content.${t.locale}` });
            }
            if (doc?.type !== 'doc')
                throw app_exception_1.AppException.validation('Content must be a document');
            const r = (0, blog_content_1.renderContent)(doc);
            return {
                locale: t.locale,
                slug,
                title: t.title.trim(),
                excerpt: t.excerpt.trim(),
                metaTitle: t.metaTitle?.trim() || null,
                metaDescription: t.metaDescription?.trim() || null,
                coverAlt: t.coverAlt?.trim() || null,
                contentJson: t.contentJson,
                contentHtml: r.html,
                faqJson: r.faq.length ? JSON.stringify(r.faq) : null,
                tocJson: r.toc.length ? JSON.stringify(r.toc) : null,
                wordCount: r.wordCount,
                readingMinutes: r.readingMinutes,
            };
        });
        if (input.categoryId) {
            const cat = await this.db.blogCategory.findFirst({
                where: { id: input.categoryId, deletedAt: null },
                select: { id: true },
            });
            if (!cat)
                throw app_exception_1.AppException.validation('Category does not exist', { field: 'categoryId' });
        }
        const idemKey = !input.id && input.idempotencyKey
            ? `blog:idem:${userId}:${input.idempotencyKey}`
            : null;
        if (idemKey) {
            const prior = await this.cache.get(idemKey);
            if (prior)
                return this.detail(prior);
        }
        let postId;
        try {
            postId = await this.db.$transaction(async (tx) => {
                if (!input.id) {
                    const author = await this.authorName(userId);
                    const created = await tx.blogPost.create({
                        data: {
                            categoryId: input.categoryId ?? null,
                            featured: input.featured,
                            coverUrl: input.coverUrl ?? null,
                            coverWidth: input.coverWidth ?? null,
                            coverHeight: input.coverHeight ?? null,
                            authorUserId: userId,
                            authorName: author,
                            createdBy: userId,
                            updatedBy: userId,
                        },
                    });
                    for (const t of prepared) {
                        await this.claimSlug(tx, t.locale, t.slug, created.id);
                        await tx.blogPostTranslation.create({
                            data: { ...t, postId: created.id, status: 'draft', categoryId: input.categoryId ?? null },
                        });
                    }
                    return created.id;
                }
                const id = BigInt(input.id);
                if (!input.version)
                    throw app_exception_1.AppException.validation('version is required to update');
                const current = await tx.blogPost.findFirst({
                    where: { id, deletedAt: null },
                    include: { translations: { select: { locale: true, slug: true } } },
                });
                if (!current)
                    throw app_exception_1.AppException.notFound('Post not found');
                const bumped = await tx.blogPost.updateMany({
                    where: { id, version: input.version },
                    data: {
                        categoryId: input.categoryId ?? null,
                        featured: input.featured,
                        coverUrl: input.coverUrl ?? null,
                        coverWidth: input.coverWidth ?? null,
                        coverHeight: input.coverHeight ?? null,
                        updatedBy: userId,
                        version: { increment: 1 },
                    },
                });
                if (bumped.count === 0) {
                    throw app_exception_1.AppException.conflict('This post was changed by someone else since you opened it. Reload to see their version.', { code: 'STALE_VERSION' });
                }
                for (const t of prepared) {
                    const prev = current.translations.find((x) => x.locale === t.locale);
                    if (prev && prev.slug !== t.slug) {
                        await tx.blogSlugRedirect.upsert({
                            where: { locale_oldSlug: { locale: t.locale, oldSlug: prev.slug } },
                            create: { locale: t.locale, oldSlug: prev.slug, postId: id },
                            update: { postId: id },
                        });
                    }
                    await this.claimSlug(tx, t.locale, t.slug, id);
                    await tx.blogPostTranslation.upsert({
                        where: { postId_locale: { postId: id, locale: t.locale } },
                        create: {
                            ...t,
                            postId: id,
                            status: current.status,
                            publishedAt: current.publishedAt,
                            categoryId: input.categoryId ?? null,
                        },
                        update: { ...t, categoryId: input.categoryId ?? null },
                    });
                }
                const keep = prepared.map((t) => t.locale);
                await tx.blogPostTranslation.deleteMany({ where: { postId: id, locale: { notIn: keep } } });
                await this.recountCategories(tx, [current.categoryId, input.categoryId ?? null]);
                return id;
            });
        }
        catch (e) {
            throw this.mapUniqueViolation(e);
        }
        if (idemKey)
            await this.cache.set(idemKey, postId.toString(), 86400);
        await this.invalidate([`blog-post-${postId}`]);
        return this.detail(postId.toString());
    }
    async claimSlug(tx, locale, slug, postId) {
        await tx.blogSlugRedirect.deleteMany({
            where: { locale, oldSlug: slug, postId: { not: postId } },
        });
        await tx.blogSlugRedirect.deleteMany({ where: { locale, oldSlug: slug, postId } });
    }
    mapUniqueViolation(e) {
        if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
            return app_exception_1.AppException.conflict('That slug is already used by another post in this language.', {
                field: 'slug',
            });
        }
        return e;
    }
    async authorName(userId) {
        const u = await this.main.user.findUnique({
            where: { id: userId },
            select: { firstName: true, lastName: true, username: true },
        });
        const name = u ? `${u.firstName} ${u.lastName}`.trim() || u.username : 'YallahSell';
        return name.slice(0, 150);
    }
    async setStatus(input) {
        const id = BigInt(input.id);
        const now = new Date();
        let publishedAt;
        if (input.status === blog_models_1.BlogPostStatusEnum.scheduled) {
            if (!input.publishedAt || input.publishedAt.getTime() <= now.getTime() + 30_000) {
                throw app_exception_1.AppException.validation('Pick a publish time in the future to schedule', {
                    field: 'publishedAt',
                });
            }
            publishedAt = input.publishedAt;
        }
        else if (input.status === blog_models_1.BlogPostStatusEnum.published) {
            publishedAt =
                input.publishedAt && input.publishedAt.getTime() <= now.getTime() ? input.publishedAt : undefined;
        }
        await this.db.$transaction(async (tx) => {
            const current = await tx.blogPost.findFirst({
                where: { id, deletedAt: null },
                include: { translations: { select: { title: true, excerpt: true } } },
            });
            if (!current)
                throw app_exception_1.AppException.notFound('Post not found');
            if ((input.status === 'published' || input.status === 'scheduled') &&
                current.translations.length === 0) {
                throw app_exception_1.AppException.validation('Add at least one language before publishing');
            }
            const nextPublishedAt = publishedAt !== undefined
                ? publishedAt
                : input.status === 'published'
                    ? (current.publishedAt && current.publishedAt <= now ? current.publishedAt : now)
                    : current.publishedAt;
            const res = await tx.blogPost.updateMany({
                where: { id, version: input.version },
                data: { status: input.status, publishedAt: nextPublishedAt, version: { increment: 1 } },
            });
            if (res.count === 0) {
                throw app_exception_1.AppException.conflict('This post was changed by someone else. Reload and try again.', {
                    code: 'STALE_VERSION',
                });
            }
            await tx.blogPostTranslation.updateMany({
                where: { postId: id },
                data: { status: input.status, publishedAt: nextPublishedAt },
            });
            await this.recountCategories(tx, [current.categoryId]);
        });
        await this.invalidate([`blog-post-${id}`]);
        return this.detail(input.id);
    }
    async remove(id) {
        const pid = BigInt(id);
        await this.db.$transaction(async (tx) => {
            const p = await tx.blogPost.findFirst({ where: { id: pid, deletedAt: null } });
            if (!p)
                throw app_exception_1.AppException.notFound('Post not found');
            await tx.blogPost.update({
                where: { id: pid },
                data: { deletedAt: new Date(), status: 'archived', version: { increment: 1 } },
            });
            await tx.blogPostTranslation.updateMany({ where: { postId: pid }, data: { status: 'archived' } });
            await this.recountCategories(tx, [p.categoryId]);
        });
        await this.invalidate([`blog-post-${pid}`]);
        return true;
    }
    async recountCategories(tx, ids) {
        const uniq = [...new Set(ids.filter((x) => typeof x === 'number'))];
        for (const cid of uniq) {
            await tx.$executeRaw `
        UPDATE blog_categories SET posts_count = (
          SELECT COUNT(*) FROM blog_posts
          WHERE category_id = ${cid} AND status = 'published' AND deleted_at IS NULL
        ) WHERE id = ${cid}`;
        }
    }
    async publishDue() {
        const now = new Date();
        const due = await this.db.blogPost.findMany({
            where: { status: 'scheduled', publishedAt: { lte: now }, deletedAt: null },
            select: { id: true, categoryId: true },
            take: 500,
        });
        if (!due.length)
            return 0;
        const ids = due.map((d) => d.id);
        await this.db.$transaction(async (tx) => {
            await tx.blogPost.updateMany({
                where: { id: { in: ids }, status: 'scheduled' },
                data: { status: 'published', version: { increment: 1 } },
            });
            await tx.blogPostTranslation.updateMany({
                where: { postId: { in: ids }, status: 'scheduled' },
                data: { status: 'published' },
            });
            await this.recountCategories(tx, due.map((d) => d.categoryId));
        });
        await this.invalidate(ids.map((i) => `blog-post-${i}`));
        return ids.length;
    }
    async categories() {
        const rows = await this.db.blogCategory.findMany({
            where: { deletedAt: null },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        });
        return rows.map((c) => ({
            id: c.id,
            slug: c.slug,
            nameEn: c.nameEn,
            nameAr: c.nameAr,
            descriptionEn: c.descriptionEn,
            descriptionAr: c.descriptionAr,
            sortOrder: c.sortOrder,
            postsCount: c.postsCount,
        }));
    }
    async saveCategory(input) {
        const { slug, error } = (0, blog_slug_1.validateSlug)(input.slug);
        if (error)
            throw app_exception_1.AppException.validation(error, { field: 'slug' });
        const data = {
            slug,
            nameEn: input.nameEn.trim(),
            nameAr: input.nameAr.trim(),
            descriptionEn: input.descriptionEn?.trim() || null,
            descriptionAr: input.descriptionAr?.trim() || null,
            sortOrder: input.sortOrder,
        };
        let row;
        try {
            row = input.id
                ? await this.db.blogCategory.update({ where: { id: input.id }, data })
                : await this.db.blogCategory.create({ data });
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                throw app_exception_1.AppException.conflict('A category with that slug already exists.', { field: 'slug' });
            }
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
                throw app_exception_1.AppException.notFound('Category not found');
            }
            throw e;
        }
        await this.invalidate(['blog-categories']);
        return { ...data, id: row.id, postsCount: row.postsCount };
    }
    async removeCategory(id) {
        await this.db.$transaction(async (tx) => {
            const res = await tx.blogCategory.updateMany({
                where: { id, deletedAt: null },
                data: { deletedAt: new Date(), slug: `deleted-${id}-${Date.now()}` },
            });
            if (res.count === 0)
                throw app_exception_1.AppException.notFound('Category not found');
            await tx.blogPost.updateMany({ where: { categoryId: id }, data: { categoryId: null } });
            await tx.blogPostTranslation.updateMany({ where: { categoryId: id }, data: { categoryId: null } });
        });
        await this.invalidate(['blog-categories']);
        return true;
    }
    async slots() {
        const rows = await this.db.blogAdSlot.findMany({
            include: { creatives: { where: { deletedAt: null }, orderBy: { id: 'asc' } } },
        });
        const order = new Map(blog_constants_1.BLOG_AD_SLOT_KEYS.map((k, i) => [k, i]));
        return rows
            .sort((a, b) => (order.get(a.slotKey) ?? 99) - (order.get(b.slotKey) ?? 99))
            .map((s) => ({
            key: s.slotKey,
            provider: s.provider,
            adsenseSlotId: s.adsenseSlotId,
            creatives: s.creatives.map((c) => ({
                id: c.id,
                slotKey: s.slotKey,
                name: c.name,
                imageUrl: c.imageUrl,
                mobileImageUrl: c.mobileImageUrl,
                linkUrl: c.linkUrl,
                alt: c.alt,
                weight: c.weight,
                startsAt: c.startsAt,
                endsAt: c.endsAt,
                active: c.active,
            })),
        }));
    }
    async saveSlot(input, userId) {
        if (input.provider === blog_models_1.BlogAdProviderEnum.adsense && !input.adsenseSlotId) {
            throw app_exception_1.AppException.validation('AdSense needs the ad unit (slot) id', { field: 'adsenseSlotId' });
        }
        await this.db.blogAdSlot.upsert({
            where: { slotKey: input.slotKey },
            create: {
                slotKey: input.slotKey,
                provider: input.provider,
                adsenseSlotId: input.adsenseSlotId ?? null,
                updatedBy: userId,
            },
            update: { provider: input.provider, adsenseSlotId: input.adsenseSlotId ?? null, updatedBy: userId },
        });
        await this.invalidate(['blog-ads']);
        return this.slots();
    }
    async saveCreative(input) {
        if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) {
            throw app_exception_1.AppException.validation('End must be after start', { field: 'endsAt' });
        }
        const slot = await this.db.blogAdSlot.findUnique({ where: { slotKey: input.slotKey } });
        if (!slot)
            throw app_exception_1.AppException.notFound('Ad slot not found');
        const data = {
            slotId: slot.id,
            name: input.name.trim(),
            imageUrl: input.imageUrl,
            mobileImageUrl: input.mobileImageUrl ?? null,
            linkUrl: input.linkUrl,
            alt: input.alt.trim(),
            weight: input.weight,
            startsAt: input.startsAt ?? null,
            endsAt: input.endsAt ?? null,
            active: input.active,
        };
        if (input.id) {
            const res = await this.db.blogAdCreative.updateMany({
                where: { id: input.id, deletedAt: null },
                data,
            });
            if (res.count === 0)
                throw app_exception_1.AppException.notFound('Creative not found');
        }
        else {
            await this.db.blogAdCreative.create({ data });
        }
        await this.invalidate(['blog-ads']);
        return this.slots();
    }
    async removeCreative(id) {
        await this.db.blogAdCreative.updateMany({ where: { id }, data: { deletedAt: new Date() } });
        await this.invalidate(['blog-ads']);
        return this.slots();
    }
};
exports.BlogAdminService = BlogAdminService;
exports.BlogAdminService = BlogAdminService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [blog_prisma_service_1.BlogPrismaService,
        prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        blog_publisher_service_1.BlogPublisherService])
], BlogAdminService);
//# sourceMappingURL=blog.admin.service.js.map