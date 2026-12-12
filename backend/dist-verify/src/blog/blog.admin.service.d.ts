import { BlogPrismaService } from '../prisma/blog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { BlogPublisherService } from './blog.publisher.service';
import { BlogAdCreativeInput, BlogAdminCategoryModel, BlogAdminPostListModel, BlogAdminPostModel, BlogAdminSlotModel, BlogAdSlotInput, BlogCategoryInput, BlogPostSaveInput, BlogPostStatusEnum, BlogPostStatusInput } from './blog.models';
export declare class BlogAdminService {
    private readonly db;
    private readonly main;
    private readonly cache;
    private readonly publisher;
    constructor(db: BlogPrismaService, main: PrismaService, cache: CacheService, publisher: BlogPublisherService);
    private invalidate;
    list(args: {
        status?: BlogPostStatusEnum | null;
        categoryId?: number | null;
        q?: string | null;
        cursor?: string | null;
    }): Promise<BlogAdminPostListModel>;
    detail(id: string): Promise<BlogAdminPostModel>;
    save(input: BlogPostSaveInput, userId: bigint): Promise<BlogAdminPostModel>;
    private claimSlug;
    private mapUniqueViolation;
    private authorName;
    setStatus(input: BlogPostStatusInput): Promise<BlogAdminPostModel>;
    remove(id: string): Promise<boolean>;
    private recountCategories;
    publishDue(): Promise<number>;
    categories(): Promise<BlogAdminCategoryModel[]>;
    saveCategory(input: BlogCategoryInput): Promise<BlogAdminCategoryModel>;
    removeCategory(id: number): Promise<boolean>;
    slots(): Promise<BlogAdminSlotModel[]>;
    saveSlot(input: BlogAdSlotInput, userId: bigint): Promise<BlogAdminSlotModel[]>;
    saveCreative(input: BlogAdCreativeInput): Promise<BlogAdminSlotModel[]>;
    removeCreative(id: number): Promise<BlogAdminSlotModel[]>;
}
