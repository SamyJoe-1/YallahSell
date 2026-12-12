import type { AuthContextUser } from '../auth/auth.types';
import { BlogAdminService } from './blog.admin.service';
import { BlogAnalyticsService } from './blog.analytics.service';
import { BlogAdCreativeInput, BlogAdminCategoryModel, BlogAdminPostListModel, BlogAdminPostModel, BlogAdminSlotModel, BlogAdSlotInput, BlogAnalyticsModel, BlogCategoryInput, BlogPostSaveInput, BlogPostStatusEnum, BlogPostStatusInput } from './blog.models';
export declare class BlogAdminResolver {
    private readonly svc;
    private readonly analytics;
    constructor(svc: BlogAdminService, analytics: BlogAnalyticsService);
    blogAdminPosts(status: BlogPostStatusEnum | null, categoryId: number | null, q: string | null, cursor: string | null): Promise<BlogAdminPostListModel>;
    blogAdminPost(id: string): Promise<BlogAdminPostModel>;
    saveBlogPost(input: BlogPostSaveInput, me: AuthContextUser): Promise<BlogAdminPostModel>;
    setBlogPostStatus(input: BlogPostStatusInput): Promise<BlogAdminPostModel>;
    deleteBlogPost(id: string): Promise<boolean>;
    blogAdminCategories(): Promise<BlogAdminCategoryModel[]>;
    saveBlogCategory(input: BlogCategoryInput): Promise<BlogAdminCategoryModel>;
    deleteBlogCategory(id: number): Promise<boolean>;
    blogAdminAdSlots(): Promise<BlogAdminSlotModel[]>;
    saveBlogAdSlot(input: BlogAdSlotInput, me: AuthContextUser): Promise<BlogAdminSlotModel[]>;
    saveBlogAdCreative(input: BlogAdCreativeInput): Promise<BlogAdminSlotModel[]>;
    deleteBlogAdCreative(id: number): Promise<BlogAdminSlotModel[]>;
    blogAnalytics(from: string, to: string): Promise<BlogAnalyticsModel>;
}
