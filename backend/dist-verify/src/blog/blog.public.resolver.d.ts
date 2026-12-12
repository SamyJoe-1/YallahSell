import { BlogPublicService } from './blog.public.service';
import { BlogAdConfigModel, BlogCategoryModel, BlogFeedModel, BlogPostCardModel, BlogPostResultModel, BlogSitemapPageModel } from './blog.models';
export declare class BlogPublicResolver {
    private readonly svc;
    constructor(svc: BlogPublicService);
    blogCategories(locale: string): Promise<BlogCategoryModel[]>;
    blogFeed(locale: string, category: string | null, cursor: string | null): Promise<BlogFeedModel>;
    blogFeatured(locale: string): Promise<BlogPostCardModel[]>;
    blogRecent(locale: string, limit: number): Promise<BlogPostCardModel[]>;
    blogPost(locale: string, slug: string): Promise<BlogPostResultModel>;
    blogSearch(locale: string, q: string): Promise<BlogPostCardModel[]>;
    blogSitemap(page: number): Promise<BlogSitemapPageModel>;
    blogAdConfig(): Promise<BlogAdConfigModel>;
}
