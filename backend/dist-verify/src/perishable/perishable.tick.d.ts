import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { ActivityService } from '../activity/activity.service';
import { StockBandService } from '../notifications/stock-band.service';
import { PerishableService } from './perishable.service';
type Tx = Prisma.TransactionClient;
interface Expired {
    batchId: bigint;
    n: number;
}
export interface SkuTickResult {
    productId: number;
    skuId: bigint;
    code: string;
    stockBefore: number;
    batchesChanged: boolean;
    expired: Expired[];
}
export declare class PerishableTickService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private readonly storefront;
    private readonly activity;
    private readonly stockBands;
    private readonly perishable;
    private readonly logger;
    static readonly TICK_MS = 60000;
    static readonly LOCK_KEY = "perishable:tick:lock";
    static readonly LOCK_TTL_S = 55;
    static readonly PAGE = 500;
    private timer?;
    private running;
    constructor(db: CatalogPrismaService, cache: CacheService, storefront: StorefrontPublisherService, activity: ActivityService, stockBands: StockBandService, perishable: PerishableService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    tick(now?: Date): Promise<boolean>;
    private sweep;
    private sweepPages;
    processSku(tx: Tx, skuId: bigint, cut: Date): Promise<SkuTickResult | null>;
    private afterCommit;
}
export {};
