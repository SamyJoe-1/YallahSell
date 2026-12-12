import { BlogPrismaService } from '../prisma/blog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { BlogLocale } from './blog.constants';
import type { BlogAdConfigModel, BlogCategoryModel, BlogFeedModel, BlogPostCardModel, BlogPostResultModel, BlogSitemapPageModel } from './blog.models';
export declare class BlogPublicService {
    private readonly db;
    private readonly cache;
    constructor(db: BlogPrismaService, cache: CacheService);
    private key;
    categories(locale: BlogLocale): Promise<BlogCategoryModel[]>;
    feed(locale: BlogLocale, categorySlug: string | null, cursor: string | null): Promise<BlogFeedModel>;
    featured(locale: BlogLocale): Promise<BlogPostCardModel[]>;
    recent(locale: BlogLocale, limit: number): Promise<BlogPostCardModel[]>;
    post(locale: BlogLocale, slug: string): Promise<BlogPostResultModel>;
    search(locale: BlogLocale, q: string): Promise<BlogPostCardModel[]>;
    sitemap(page: number): Promise<BlogSitemapPageModel>;
    adConfig(): Promise<BlogAdConfigModel>;
    private toCards;
}
