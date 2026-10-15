import { UseGuards } from '@nestjs/common';
import { Args, Int, Query, Resolver } from '@nestjs/graphql';
import { BlogPublicService } from './blog.public.service';
import { BlogLimit, BlogPublicGuard } from './blog.throttle';
import { AppException } from '../common/errors/app.exception';
import { isBlogLocale, type BlogLocale } from './blog.constants';
import {
  BlogAdConfigModel,
  BlogCategoryModel,
  BlogFeedModel,
  BlogPostCardModel,
  BlogPostResultModel,
  BlogSitemapPageModel,
} from './blog.models';

function loc(v: string): BlogLocale {
  if (!isBlogLocale(v)) throw AppException.validation('locale must be en or ar');
  return v;
}

/**
 * Public blog reads. Unauthenticated BY DESIGN — every payload is a Public*
 * model that carries nothing beyond what the rendered page shows.
 *
 * Limits are per IP per minute and apply only to non-internal callers (the
 * blog's own Next server is exempt, see BlogPublicGuard). Search is tighter
 * because it is the one query that is not a pure index range scan.
 */
@Resolver()
@UseGuards(BlogPublicGuard)
export class BlogPublicResolver {
  constructor(private readonly svc: BlogPublicService) {}

  @Query(() => [BlogCategoryModel])
  @BlogLimit('read', 120)
  blogCategories(@Args('locale') locale: string): Promise<BlogCategoryModel[]> {
    return this.svc.categories(loc(locale));
  }

  @Query(() => BlogFeedModel)
  @BlogLimit('read', 120)
  blogFeed(
    @Args('locale') locale: string,
    @Args('category', { type: () => String, nullable: true }) category: string | null,
    @Args('cursor', { type: () => String, nullable: true }) cursor: string | null,
  ): Promise<BlogFeedModel> {
    return this.svc.feed(loc(locale), category?.slice(0, 80) ?? null, cursor);
  }

  @Query(() => [BlogPostCardModel])
  @BlogLimit('read', 120)
  blogFeatured(@Args('locale') locale: string): Promise<BlogPostCardModel[]> {
    return this.svc.featured(loc(locale));
  }

  @Query(() => [BlogPostCardModel])
  @BlogLimit('read', 60)
  blogRecent(
    @Args('locale') locale: string,
    @Args('limit', { type: () => Int, defaultValue: 20 }) limit: number,
  ): Promise<BlogPostCardModel[]> {
    return this.svc.recent(loc(locale), limit);
  }

  @Query(() => BlogPostResultModel)
  @BlogLimit('read', 120)
  blogPost(
    @Args('locale') locale: string,
    @Args('slug') slug: string,
  ): Promise<BlogPostResultModel> {
    return this.svc.post(loc(locale), slug);
  }

  @Query(() => [BlogPostCardModel])
  @BlogLimit('search', 20)
  blogSearch(
    @Args('locale') locale: string,
    @Args('q') q: string,
  ): Promise<BlogPostCardModel[]> {
    return this.svc.search(loc(locale), q);
  }

  @Query(() => BlogSitemapPageModel)
  @BlogLimit('read', 30)
  blogSitemap(
    @Args('page', { type: () => Int, defaultValue: 0 }) page: number,
  ): Promise<BlogSitemapPageModel> {
    return this.svc.sitemap(page);
  }

  @Query(() => BlogAdConfigModel)
  @BlogLimit('read', 120)
  blogAdConfig(): Promise<BlogAdConfigModel> {
    return this.svc.adConfig();
  }
}
