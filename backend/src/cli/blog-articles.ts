/**
 * Replaces the 8 DEMO blog articles with real ones, in English and Arabic.
 *
 *   docker compose exec backend npm run blog:articles -- --dry-run
 *   docker compose exec backend npm run blog:articles
 *
 * Updates each post in place through BlogAdminService, so the URL, cover,
 * publish date and views stay, and both cache tiers are cleared.
 *
 * Only touches text that is still the demo text. An article that was edited in
 * /blog-admin, or already replaced by this script, is left alone, so running it
 * twice is safe.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { BlogPrismaService } from '../prisma/blog-prisma.service';
import { BlogAdminService } from '../blog/blog.admin.service';
import { BlogPublisherService } from '../blog/blog.publisher.service';
import { BlogPostStatusEnum } from '../blog/blog.models';
import { slugify } from '../blog/blog.slug';
import { POST_LINKS, toDoc, type Article } from './blog-articles/article';
import { ARTICLES_1 } from './blog-articles/articles-1';
import { ARTICLES_2 } from './blog-articles/articles-2';

const ARTICLES: Article[] = [...ARTICLES_1, ...ARTICLES_2];
/** First sentence of the demo body, per language (scripts/blog-seed-demo.mjs). */
const DEMO_TEXT = {
  en: 'Most sellers underestimate how much of their margin is decided after the order is placed.',
  ar: 'يقلل معظم البائعين من حجم الهامش الذي يتحدد بعد تقديم الطلب.',
} as const;
const BLOG_URL = 'https://yallahsell.com/blog';

const sleep = (ms: number): Promise<void> =>
  new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const db = app.get(BlogPrismaService);
    const admin = app.get(BlogAdminService);

    const posts = await db.blogPost.findMany({
      where: {
        deletedAt: null,
        translations: {
          some: { locale: 'en', slug: { in: ARTICLES.map((a) => a.slug) } },
        },
      },
      include: { translations: true },
    });
    const find = (slug: string) =>
      posts.find((p) =>
        p.translations.some((t) => t.locale === 'en' && t.slug === slug),
      );
    const arSlug = (a: Article): string =>
      find(a.slug)?.translations.find((t) => t.locale === 'ar')?.slug ??
      slugify(a.ar.title);

    const link =
      (locale: 'en' | 'ar') =>
      (href: string): string => {
        if (!href.startsWith('post:')) return href;
        const target = ARTICLES.find(
          (a) => a.slug === POST_LINKS[href.slice(5)],
        );
        if (!target) throw new Error(`Unknown article link: ${href}`);
        return locale === 'en'
          ? `${BLOG_URL}/${target.slug}`
          : `${BLOG_URL}/ar/${encodeURIComponent(arSlug(target))}`;
      };

    let replaced = 0;
    for (const a of ARTICLES) {
      const post = find(a.slug);
      if (!post) {
        console.log(
          `skip     ${a.slug}: not found (deleted, or its URL was changed)`,
        );
        continue;
      }
      const edited = post.translations.some(
        (t) => !t.contentJson.includes(DEMO_TEXT[t.locale as 'en' | 'ar']),
      );
      if (edited) {
        console.log(`skip     ${a.slug}: no longer the demo text`);
        continue;
      }
      replaced++;
      if (dryRun) {
        console.log(`replace  ${a.slug} (dry run, nothing written)`);
        continue;
      }
      const saved = await admin.save(
        {
          id: post.id.toString(),
          version: post.version,
          categoryId: post.categoryId,
          featured: post.featured,
          coverUrl: post.coverUrl,
          coverWidth: post.coverWidth,
          coverHeight: post.coverHeight,
          translations: (['en', 'ar'] as const).map((locale) => ({
            locale,
            slug: locale === 'en' ? a.slug : arSlug(a),
            title: a[locale].title,
            excerpt: a[locale].excerpt,
            metaDescription: a[locale].excerpt,
            coverAlt: a[locale].title,
            contentJson: JSON.stringify(toDoc(a[locale].body, link(locale))),
          })),
        },
        post.authorUserId,
      );
      if (saved.status !== BlogPostStatusEnum.published) {
        await admin.setStatus({
          id: saved.id,
          version: saved.version,
          status: BlogPostStatusEnum.published,
        });
      }
      console.log(`replaced ${a.slug}`);
    }
    console.log(
      `${dryRun ? 'Would replace' : 'Replaced'} ${replaced} of ${ARTICLES.length} articles.`,
    );
    if (replaced && !dryRun) {
      // The running backend is another process and may keep serving the old
      // cache version for 5s (CacheService.VER_MEMO_MS), longer than save()'s own
      // blog refresh waits. Refresh once more after that, or a visitor in the gap
      // could pin a demo page for an hour. Then let the debounced request finish.
      await sleep(6000);
      app.get(BlogPublisherService).publish(['blog']);
      await sleep(7000);
    }
  } finally {
    await app.close();
  }
}

main()
  .then(() => process.exit(0))
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
