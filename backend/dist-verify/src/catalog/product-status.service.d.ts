import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AuthzService } from '../authz/authz.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { type ProductStatus, type Transition } from './product-status';
export declare class ProductStatusService {
    private readonly db;
    private readonly authz;
    private readonly cache;
    private readonly activity;
    private readonly storefront;
    private static readonly logger;
    constructor(db: CatalogPrismaService, authz: AuthzService, cache: CacheService, activity: ActivityService, storefront: StorefrontPublisherService);
    transitionsFor(productId: number, userId: bigint): Promise<{
        status: ProductStatus;
        label: string;
        transitions: Transition[];
    }>;
    transition(productId: number, to: string, userId: bigint, note?: string): Promise<ProductStatus>;
    publishDirect(productId: number, actorId: bigint): Promise<ProductStatus>;
    setAvailability(productId: number, available: boolean, actorId: bigint): Promise<boolean>;
}
