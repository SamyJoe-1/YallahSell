import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AdminCountService } from './admin.count.service';
import { AdminReadCacheService } from './admin.read-cache.service';
import type { AdminListArgs } from './admin.args';
import type { AdminBannerPageModel, AdminBannerRowModel, AdminCategoryPageModel, AdminCategoryRowModel, AdminCollectionPageModel, AdminCollectionRowModel } from './admin.models';
export declare class AdminContentService {
    private readonly db;
    private readonly counts;
    private readonly reads;
    constructor(db: CatalogPrismaService, counts: AdminCountService, reads: AdminReadCacheService);
    private static readonly CONTENT_SORTS;
    categories(args: AdminListArgs & {
        active?: boolean;
    }): Promise<AdminCategoryPageModel>;
    private loadCategories;
    category(id: number): Promise<AdminCategoryRowModel>;
    collections(args: AdminListArgs & {
        active?: boolean;
    }): Promise<AdminCollectionPageModel>;
    private loadCollections;
    collection(id: number): Promise<AdminCollectionRowModel>;
    banners(args: AdminListArgs & {
        active?: boolean;
    }): Promise<AdminBannerPageModel>;
    private loadBanners;
    banner(id: number): Promise<AdminBannerRowModel>;
}
