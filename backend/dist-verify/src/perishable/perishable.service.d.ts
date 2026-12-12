import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { ActivityService } from '../activity/activity.service';
type Tx = Prisma.TransactionClient;
export declare const PERISHABLE_EXPIRY_RULE = "perishable.expiry_required";
export declare const PERISHABLE_DATE_REQUIRED = "This product is perishable \u2014 set the expiry date of the added units.";
export interface BatchView {
    id: string;
    skuId: string;
    skuCode: string;
    qty: number;
    remaining: number;
    expiresAt: string;
    source: 'manual' | 'split';
    closedAt: string | null;
    closedReason: 'expired' | null;
    expiredQty: number | null;
}
export declare const EXPIRED_VISIBLE_MS: number;
export interface PerishableStatus {
    productId: number;
    perishable: boolean;
    nextExpiryAt: Date | null;
    lastExpiredAt: Date | null;
    skus: {
        skuId: string;
        expiredStock: number;
    }[];
}
export interface SplitPart {
    qty: number;
    expiresAt: Date;
}
export declare class PerishableService {
    private readonly db;
    private readonly cache;
    private readonly storefront;
    private readonly activity;
    private readonly log;
    constructor(db: CatalogPrismaService, cache: CacheService, storefront: StorefrontPublisherService, activity: ActivityService);
    private key;
    invalidate(productId: number): Promise<void>;
    private static validDate;
    assertAndRecordIncrease(tx: Tx, args: {
        productId: number;
        skuId: bigint;
        delta: number;
        expiresAt?: Date | null;
        actorId: bigint | null;
    }): Promise<void>;
    private lockSku;
    private closeOpen;
    reset(productId: number, skuId: bigint, actorId: bigint | null): Promise<void>;
    split(productId: number, skuId: bigint, parts: readonly SplitPart[], actorId: bigint | null): Promise<void>;
    batchesFor(productId: number, now?: Date): Promise<BatchView[]>;
    statusFor(productIds: readonly number[], now?: Date): Promise<PerishableStatus[]>;
    private loadBatches;
    setPerishable(productIds: readonly number[], on: boolean, actorId?: bigint | null): Promise<void>;
    setExpiredStock(skuId: bigint, value: number, expectedValue: number, actorId: bigint | null): Promise<{
        skuId: string;
        expiredStock: number;
    }>;
}
export {};
