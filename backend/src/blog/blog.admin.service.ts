import { Injectable } from '@nestjs/common';
import { BlogPrismaService } from '../prisma/blog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { Prisma } from '../prisma/blog/generated';
import { BLOG_AD_SLOT_KEYS, BLOG_NS, isBlogLocale } from './blog.constants';
import { renderContent, type PMNode } from './blog.content';
import { validateSlug } from './blog.slug';
import { decodeCursor, encodeCursor } from './blog.cursor';
import { BlogPublisherService } from './blog.publisher.service';
import {
  BlogAdCreativeInput,
  BlogAdminCategoryModel,
  BlogAdminPostListModel,
  BlogAdminPostModel,
  BlogAdminSlotModel,
  BlogAdProviderEnum,
  BlogAdSlotInput,
  BlogCategoryInput,
  BlogPostSaveInput,
  BlogPostStatusEnum,
  BlogPostStatusInput,
} from './blog.models';

type Tx = Prisma.TransactionClient;

/**
 * Blog admin writes.
 *
 * Every mutation:
 *   1. runs in ONE transaction (post + translations + redirects + category
 *      counts move together or not at all, §5),
 *   2. is optimistic-locked on `blog_posts.version` — two editors on the same
 *      post get a CONFLICT, never a silent overwrite,
 *   3. then invalidates BOTH cache tiers: `bumpVersion('blog')` (Redis) and
 *      `publisher.publish(tags)` (the Next ISR cache).
 *
 * Admin READS are deliberately uncached: a handful of editors, and an editor
 * must see what they just saved (the identity-tier 24h TTL would be wrong
 * here, and the list is one indexed query).
 */
@Injectable()
export class BlogAdminService {
  constructor(
    private readonly db: BlogPrismaService,
    private readonly main: PrismaService,
    private readonly cache: CacheService,
    private readonly publisher: BlogPublisherService,
  ) {}

  private async invalidate(tags: string[]): Promise<void> {
    await this.cache.bumpVersion(BLOG_NS);
    this.publisher.publish(['blog', ...tags]);
  }

  // ── posts: list / detail ────────────────────────────────────────────────
  async list(args: {
    status?: BlogPostStatusEnum | null;
    categoryId?: number | null;
    q?: string | null;
    cursor?: string | null;
  }): Promise<BlogAdminPostListModel> {
    const take = 25;
    const cur = decodeCursor(args.cursor);
    const q = args.q?.trim().slice(0, 100);
    const where: Prisma.BlogPostWhereInput = {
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
      nextCursor: rows.length > take && last ? encodeCursor(last.updatedAt, last.id) : null,
      items: page.map((p) => {
        const en = p.translations.find((t) => t.locale === 'en');
        const ar = p.translations.find((t) => t.locale === 'ar');
        return {
          id: p.id.toString(),
          status: p.status as BlogPostStatusEnum,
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

  async detail(id: string): Promise<BlogAdminPostModel> {
    const p = await this.db.blogPost.findFirst({
      where: { id: BigInt(id), deletedAt: null },
      include: { translations: true },
    });
    if (!p) throw AppException.notFound('Post not found');
    return {
      id: p.id.toString(),
      status: p.status as BlogPostStatusEnum,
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

  // ── posts: save ─────────────────────────────────────────────────────────
  async save(input: BlogPostSaveInput, userId: bigint): Promise<BlogAdminPostModel> {
    const locales = new Set<string>();
    const prepared = input.translations.map((t) => {
      if (!isBlogLocale(t.locale)) throw AppException.validation('Unknown locale');
      if (locales.has(t.locale)) throw AppException.validation(`Duplicate ${t.locale} translation`);
      locales.add(t.locale);
      const { slug, error } = validateSlug(t.slug);
      if (error) throw AppException.validation(error, { field: `slug.${t.locale}` });
      let doc: PMNode;
      try {
        doc = JSON.parse(t.contentJson) as PMNode;
      } catch {
        throw AppException.validation('Content is not valid editor JSON', { field: `content.${t.locale}` });
      }
      if (doc?.type !== 'doc') throw AppException.validation('Content must be a document');
      const r = renderContent(doc);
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
      if (!cat) throw AppException.validation('Category does not exist', { field: 'categoryId' });
    }

    // Idempotent create: a retried request (double-click, network retry)
    // returns the post the first attempt made instead of creating a second.
    const idemKey = !input.id && input.idempotencyKey
      ? `blog:idem:${userId}:${input.idempotencyKey}`
      : null;
    if (idemKey) {
      const prior = await this.cache.get<string>(idemKey);
      if (prior) return this.detail(prior);
    }

    let postId: bigint;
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
        if (!input.version) throw AppException.validation('version is required to update');
        const current = await tx.blogPost.findFirst({
          where: { id, deletedAt: null },
          include: { translations: { select: { locale: true, slug: true } } },
        });
        if (!current) throw AppException.notFound('Post not found');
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
          throw AppException.conflict(
            'This post was changed by someone else since you opened it. Reload to see their version.',
            { code: 'STALE_VERSION' },
          );
        }
        for (const t of prepared) {
          const prev = current.translations.find((x) => x.locale === t.locale);
          if (prev && prev.slug !== t.slug) {
            // The old URL keeps working forever as a 301.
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
        // A locale removed from the form is removed from the post.
        const keep = prepared.map((t) => t.locale);
        await tx.blogPostTranslation.deleteMany({ where: { postId: id, locale: { notIn: keep } } });
        await this.recountCategories(tx, [current.categoryId, input.categoryId ?? null]);
        return id;
      });
    } catch (e) {
      throw this.mapUniqueViolation(e);
    }

    if (idemKey) await this.cache.set(idemKey, postId.toString(), 86400);
    await this.invalidate([`blog-post-${postId}`]);
    return this.detail(postId.toString());
  }

  /** A slug that used to redirect elsewhere may be reused — drop that redirect. */
  private async claimSlug(tx: Tx, locale: string, slug: string, postId: bigint): Promise<void> {
    await tx.blogSlugRedirect.deleteMany({
      where: { locale, oldSlug: slug, postId: { not: postId } },
    });
    await tx.blogSlugRedirect.deleteMany({ where: { locale, oldSlug: slug, postId } });
  }

  private mapUniqueViolation(e: unknown): unknown {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return AppException.conflict('That slug is already used by another post in this language.', {
        field: 'slug',
      });
    }
    return e;
  }

  private async authorName(userId: bigint): Promise<string> {
    const u = await this.main.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true, username: true },
    });
    const name = u ? `${u.firstName} ${u.lastName}`.trim() || u.username : 'YallahSell';
    return name.slice(0, 150);
  }

  // ── posts: status / delete ──────────────────────────────────────────────
  async setStatus(input: BlogPostStatusInput): Promise<BlogAdminPostModel> {
    const id = BigInt(input.id);
    const now = new Date();
    let publishedAt: Date | null | undefined;
    if (input.status === BlogPostStatusEnum.scheduled) {
      if (!input.publishedAt || input.publishedAt.getTime() <= now.getTime() + 30_000) {
        throw AppException.validation('Pick a publish time in the future to schedule', {
          field: 'publishedAt',
        });
      }
      publishedAt = input.publishedAt;
    } else if (input.status === BlogPostStatusEnum.published) {
      // Back-dating is allowed (migrating old articles); future-dating is not —
      // that is what `scheduled` is for.
      publishedAt =
        input.publishedAt && input.publishedAt.getTime() <= now.getTime() ? input.publishedAt : undefined;
    }

    await this.db.$transaction(async (tx) => {
      const current = await tx.blogPost.findFirst({
        where: { id, deletedAt: null },
        include: { translations: { select: { title: true, excerpt: true } } },
      });
      if (!current) throw AppException.notFound('Post not found');
      if (
        (input.status === 'published' || input.status === 'scheduled') &&
        current.translations.length === 0
      ) {
        throw AppException.validation('Add at least one language before publishing');
      }
      const nextPublishedAt =
        publishedAt !== undefined
          ? publishedAt
          : input.status === 'published'
            ? (current.publishedAt && current.publishedAt <= now ? current.publishedAt : now)
            : current.publishedAt;
      const res = await tx.blogPost.updateMany({
        where: { id, version: input.version },
        data: { status: input.status, publishedAt: nextPublishedAt, version: { increment: 1 } },
      });
      if (res.count === 0) {
        throw AppException.conflict('This post was changed by someone else. Reload and try again.', {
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

  /** Soft delete. The row stays for restore; every public read excludes it. */
  async remove(id: string): Promise<boolean> {
    const pid = BigInt(id);
    await this.db.$transaction(async (tx) => {
      const p = await tx.blogPost.findFirst({ where: { id: pid, deletedAt: null } });
      if (!p) throw AppException.notFound('Post not found');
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

  /** posts_count is recomputed (not ±1) so it can never drift. Indexed by the FK. */
  private async recountCategories(tx: Tx, ids: Array<number | null | undefined>): Promise<void> {
    const uniq = [...new Set(ids.filter((x): x is number => typeof x === 'number'))];
    for (const cid of uniq) {
      await tx.$executeRaw`
        UPDATE blog_categories SET posts_count = (
          SELECT COUNT(*) FROM blog_posts
          WHERE category_id = ${cid} AND status = 'published' AND deleted_at IS NULL
        ) WHERE id = ${cid}`;
    }
  }

  /** Called by the scheduler — publishes every due scheduled post. */
  async publishDue(): Promise<number> {
    const now = new Date();
    const due = await this.db.blogPost.findMany({
      where: { status: 'scheduled', publishedAt: { lte: now }, deletedAt: null },
      select: { id: true, categoryId: true },
      take: 500,
    });
    if (!due.length) return 0;
    const ids = due.map((d) => d.id);
    await this.db.$transaction(async (tx) => {
      // Conditional on still being scheduled — an editor unscheduling in the
      // same second wins, and two scheduler ticks can never double-apply.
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

  // ── categories ──────────────────────────────────────────────────────────
  async categories(): Promise<BlogAdminCategoryModel[]> {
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

  async saveCategory(input: BlogCategoryInput): Promise<BlogAdminCategoryModel> {
    const { slug, error } = validateSlug(input.slug);
    if (error) throw AppException.validation(error, { field: 'slug' });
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
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw AppException.conflict('A category with that slug already exists.', { field: 'slug' });
      }
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
        throw AppException.notFound('Category not found');
      }
      throw e;
    }
    await this.invalidate(['blog-categories']);
    return { ...data, id: row.id, postsCount: row.postsCount };
  }

  /** Soft delete; its posts become uncategorized in the same transaction. */
  async removeCategory(id: number): Promise<boolean> {
    await this.db.$transaction(async (tx) => {
      const res = await tx.blogCategory.updateMany({
        where: { id, deletedAt: null },
        data: { deletedAt: new Date(), slug: `deleted-${id}-${Date.now()}` },
      });
      if (res.count === 0) throw AppException.notFound('Category not found');
      await tx.blogPost.updateMany({ where: { categoryId: id }, data: { categoryId: null } });
      await tx.blogPostTranslation.updateMany({ where: { categoryId: id }, data: { categoryId: null } });
    });
    await this.invalidate(['blog-categories']);
    return true;
  }

  // ── ads ─────────────────────────────────────────────────────────────────
  async slots(): Promise<BlogAdminSlotModel[]> {
    const rows = await this.db.blogAdSlot.findMany({
      include: { creatives: { where: { deletedAt: null }, orderBy: { id: 'asc' } } },
    });
    const order = new Map<string, number>(BLOG_AD_SLOT_KEYS.map((k, i) => [k, i]));
    return rows
      .sort((a, b) => (order.get(a.slotKey) ?? 99) - (order.get(b.slotKey) ?? 99))
      .map((s) => ({
        key: s.slotKey,
        provider: s.provider as BlogAdProviderEnum,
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

  async saveSlot(input: BlogAdSlotInput, userId: bigint): Promise<BlogAdminSlotModel[]> {
    if (input.provider === BlogAdProviderEnum.adsense && !input.adsenseSlotId) {
      throw AppException.validation('AdSense needs the ad unit (slot) id', { field: 'adsenseSlotId' });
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

  async saveCreative(input: BlogAdCreativeInput): Promise<BlogAdminSlotModel[]> {
    if (input.startsAt && input.endsAt && input.endsAt <= input.startsAt) {
      throw AppException.validation('End must be after start', { field: 'endsAt' });
    }
    const slot = await this.db.blogAdSlot.findUnique({ where: { slotKey: input.slotKey } });
    if (!slot) throw AppException.notFound('Ad slot not found');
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
      if (res.count === 0) throw AppException.notFound('Creative not found');
    } else {
      await this.db.blogAdCreative.create({ data });
    }
    await this.invalidate(['blog-ads']);
    return this.slots();
  }

  async removeCreative(id: number): Promise<BlogAdminSlotModel[]> {
    await this.db.blogAdCreative.updateMany({ where: { id }, data: { deletedAt: new Date() } });
    await this.invalidate(['blog-ads']);
    return this.slots();
  }
}
