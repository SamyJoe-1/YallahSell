import { UseGuards } from '@nestjs/common';
import { Args, ID, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { BlogAdminService } from './blog.admin.service';
import { BlogAnalyticsService } from './blog.analytics.service';
import {
  BlogAdCreativeInput,
  BlogAdminCategoryModel,
  BlogAdminPostListModel,
  BlogAdminPostModel,
  BlogAdminSlotModel,
  BlogAdSlotInput,
  BlogAnalyticsModel,
  BlogCategoryInput,
  BlogPostSaveInput,
  BlogPostStatusEnum,
  BlogPostStatusInput,
} from './blog.models';

/**
 * Blog admin (the separate "Blog" dashboard). Permission group `blog`:
 *   blog.access              see the Blog entry / open the blog dashboard
 *   blog.posts.view          read posts in the admin
 *   blog.posts.manage        create / edit / delete
 *   blog.posts.publish       publish, schedule, unpublish (split from manage:
 *                            writers draft, editors decide what goes live)
 *   blog.categories.manage
 *   blog.ads.manage
 *   blog.analytics.view
 */
@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class BlogAdminResolver {
  constructor(
    private readonly svc: BlogAdminService,
    private readonly analytics: BlogAnalyticsService,
  ) {}

  @Query(() => BlogAdminPostListModel)
  @Permissions('blog.posts.view')
  blogAdminPosts(
    @Args('status', { type: () => BlogPostStatusEnum, nullable: true }) status: BlogPostStatusEnum | null,
    @Args('categoryId', { type: () => Int, nullable: true }) categoryId: number | null,
    @Args('q', { type: () => String, nullable: true }) q: string | null,
    @Args('cursor', { type: () => String, nullable: true }) cursor: string | null,
  ): Promise<BlogAdminPostListModel> {
    return this.svc.list({ status, categoryId, q, cursor });
  }

  @Query(() => BlogAdminPostModel)
  @Permissions('blog.posts.view')
  blogAdminPost(@Args('id', { type: () => ID }) id: string): Promise<BlogAdminPostModel> {
    if (!/^\d{1,19}$/.test(id)) throw new Error('Invalid id');
    return this.svc.detail(id);
  }

  @Mutation(() => BlogAdminPostModel)
  @Permissions('blog.posts.manage')
  saveBlogPost(
    @Args('input') input: BlogPostSaveInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BlogAdminPostModel> {
    return this.svc.save(input, me.id);
  }

  @Mutation(() => BlogAdminPostModel)
  @Permissions('blog.posts.publish')
  setBlogPostStatus(@Args('input') input: BlogPostStatusInput): Promise<BlogAdminPostModel> {
    return this.svc.setStatus(input);
  }

  @Mutation(() => Boolean)
  @Permissions('blog.posts.manage')
  deleteBlogPost(@Args('id', { type: () => ID }) id: string): Promise<boolean> {
    if (!/^\d{1,19}$/.test(id)) throw new Error('Invalid id');
    return this.svc.remove(id);
  }

  @Query(() => [BlogAdminCategoryModel])
  @Permissions('blog.posts.view')
  blogAdminCategories(): Promise<BlogAdminCategoryModel[]> {
    return this.svc.categories();
  }

  @Mutation(() => BlogAdminCategoryModel)
  @Permissions('blog.categories.manage')
  saveBlogCategory(@Args('input') input: BlogCategoryInput): Promise<BlogAdminCategoryModel> {
    return this.svc.saveCategory(input);
  }

  @Mutation(() => Boolean)
  @Permissions('blog.categories.manage')
  deleteBlogCategory(@Args('id', { type: () => Int }) id: number): Promise<boolean> {
    return this.svc.removeCategory(id);
  }

  @Query(() => [BlogAdminSlotModel])
  @Permissions('blog.ads.manage')
  blogAdminAdSlots(): Promise<BlogAdminSlotModel[]> {
    return this.svc.slots();
  }

  @Mutation(() => [BlogAdminSlotModel])
  @Permissions('blog.ads.manage')
  saveBlogAdSlot(
    @Args('input') input: BlogAdSlotInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<BlogAdminSlotModel[]> {
    return this.svc.saveSlot(input, me.id);
  }

  @Mutation(() => [BlogAdminSlotModel])
  @Permissions('blog.ads.manage')
  saveBlogAdCreative(@Args('input') input: BlogAdCreativeInput): Promise<BlogAdminSlotModel[]> {
    return this.svc.saveCreative(input);
  }

  @Mutation(() => [BlogAdminSlotModel])
  @Permissions('blog.ads.manage')
  deleteBlogAdCreative(@Args('id', { type: () => Int }) id: number): Promise<BlogAdminSlotModel[]> {
    return this.svc.removeCreative(id);
  }

  @Query(() => BlogAnalyticsModel)
  @Permissions('blog.analytics.view')
  blogAnalytics(
    @Args('from') from: string,
    @Args('to') to: string,
  ): Promise<BlogAnalyticsModel> {
    return this.analytics.report(from, to);
  }
}
