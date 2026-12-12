import { OrderMoneyRollupService } from '../orders/order-money-rollup.service';
import { ClientStatsService } from '../clients/client-stats.service';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AdminReadCacheService } from '../admin/admin.read-cache.service';
import { ActivityService } from '../activity/activity.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { type EntityKey } from './cascade-plan';
export interface StepCount {
    table: string;
    label: string;
    count: number;
}
export interface ArchiveBatchPage {
    rows: Array<{
        id: string;
        rootType: string;
        rootId: string;
        rootLabel: string | null;
        steps: StepCount[];
        totalRows: number;
        actorName: string | null;
        createdAt: string;
        restoredAt: string | null;
        purgedAt: string | null;
        purgedRows: number;
    }>;
    pageInfo: {
        page: number;
        perPage: number;
        total: number;
        totalPages: number;
        from: number;
        to: number;
        clamped: boolean;
    };
}
export interface DeletePreview {
    entity: EntityKey;
    id: string;
    label: string | null;
    steps: StepCount[];
    total: number;
    blocked: string | null;
}
export interface ArchiveResult {
    batchId: string;
    total: number;
    steps: StepCount[];
}
export interface RestoreResult {
    batchId: string;
    total: number;
    steps: StepCount[];
    drift: string[];
}
export interface PurgeBlocker {
    message: string;
    table: string;
    column: string;
    count: number;
}
export interface PurgePreview {
    batchId: string;
    rootLabel: string | null;
    rootType: string;
    steps: StepCount[];
    total: number;
    collateral: StepCount[];
    blockers: PurgeBlocker[];
}
export interface PurgeResult {
    batchId: string;
    total: number;
    steps: StepCount[];
}
export interface BulkOpResult {
    batchId: string;
    ok: boolean;
    total: number;
    drift: string[];
    error: string | null;
}
export interface BulkOpSummary {
    results: BulkOpResult[];
    ok: number;
    failed: number;
    totalRows: number;
}
export declare class SoftDeleteService {
    private readonly auth;
    private readonly catalog;
    private readonly cache;
    private readonly activity;
    private readonly reads;
    private readonly storefront;
    private readonly orderMoney;
    private readonly clientStats;
    private static readonly logger;
    constructor(auth: PrismaService, catalog: CatalogPrismaService, cache: CacheService, activity: ActivityService, reads: AdminReadCacheService, storefront: StorefrontPublisherService, orderMoney: OrderMoneyRollupService, clientStats: ClientStatsService);
    private bind;
    private client;
    private plan;
    preview(entity: EntityKey, id: string): Promise<DeletePreview>;
    private blockedReason;
    private stampRoot;
    archive(entity: EntityKey, id: string, actorId: bigint | null): Promise<ArchiveResult>;
    archiveMany(entity: EntityKey, ids: string[], actorId: bigint | null): Promise<{
        batchIds: string[];
        total: number;
    }>;
    restore(batchId: string, actorId: bigint | null): Promise<RestoreResult>;
    private unstampAll;
    private restoreBlocker;
    private fkCache;
    private foreignKeys;
    private purgeTables;
    purgePreview(batchId: string): Promise<PurgePreview>;
    private labelFor;
    purge(batchId: string, actorId: bigint | null): Promise<PurgeResult>;
    private static readonly BULK_CAP;
    restoreMany(batchIds: string[], actorId: bigint | null): Promise<BulkOpSummary>;
    purgeMany(batchIds: string[], actorId: bigint | null): Promise<BulkOpSummary>;
    private runBulk;
    listBatches(args: {
        page?: number;
        perPage?: number;
        search?: string;
        entity?: string;
        restored?: boolean;
        state?: string;
    }, canViewPii?: boolean): Promise<ArchiveBatchPage>;
    private loadBatches;
    private parseSummary;
    private invalidateGeo;
    private syncIntegrationDoor;
    private invalidate;
}
