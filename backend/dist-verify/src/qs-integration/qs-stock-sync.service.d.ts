import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AdminProductService } from '../admin/admin.product.service';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { QsAccountRouter } from './qs-account-router.service';
export type StockSyncStatus = 'will_update' | 'will_allocate' | 'updated' | 'unallocated' | 'unchanged' | 'not_found' | 'no_account' | 'qs_error' | 'conflict' | 'skipped';
export interface StockSyncOutcome {
    skuListId: string;
    skuId: string;
    productId: string;
    skuCode: string;
    productTitle: string;
    countryCode: string;
    accountId: number | null;
    before: number | null;
    qsQuantity: number | null;
    after: number | null;
    owners: number;
    unallocated: number | null;
    status: StockSyncStatus;
    message: string;
}
export declare class QsStockSyncService {
    private readonly db;
    private readonly router;
    private readonly products;
    private readonly activity;
    private readonly cache;
    private readonly logger;
    static readonly BATCH_MAX = 100;
    private static readonly PLAN_TTL_SEC;
    constructor(db: CatalogPrismaService, router: QsAccountRouter, products: AdminProductService, activity: ActivityService, cache: CacheService);
    private static planKey;
    plan(): Promise<{
        skuListIds: string[];
        scanId: string;
    }>;
    listIdForSku(skuId: string): Promise<string>;
    scan(skuListIds: string[], scanId: string, chunk: number, actorId: bigint): Promise<StockSyncOutcome[]>;
    applyScan(scanId: string, chunk: number, actorId: bigint): Promise<StockSyncOutcome[]>;
    syncOne(skuListId: string, actorId: bigint): Promise<StockSyncOutcome[]>;
    private evaluate;
    private writeLinks;
    private applyItem;
}
