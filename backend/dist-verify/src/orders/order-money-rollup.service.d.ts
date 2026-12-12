import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ClientStatsService } from '../clients/client-stats.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { type RollupGroup } from './order-money-summary';
type Dec = Prisma.Decimal;
interface OrderRow {
    id: bigint;
    created_at: Date;
    merchant_id: bigint;
    agent_id: bigint | null;
    country_id: number;
    type: string;
    status: string;
    currency_code: string;
    exchange_rate: Dec;
    grand_total: Dec;
    primary_cost_total: Dec;
    lift_cost_total: Dec;
    free_gift_cost: Dec;
    delivery_fee: Dec;
    callcenter_fee: Dec;
    rto_fee: Dec;
    fees_total: Dec | null;
    fee_payer_id?: bigint | null;
    finance_managed: number | boolean;
    payment: string;
    deleted_at: Date | null;
}
interface Snap {
    day: string;
    merchantId: bigint;
    agentId: bigint;
    countryId: number;
    type: string;
    status: string;
    currencyCode: string;
    exchangeRate: Dec;
    grand: Dec;
    margin: Dec;
    retFees: Dec;
}
interface Bucket {
    key: string;
    day: string;
    merchantId: bigint;
    agentId: bigint;
    countryId: number;
    type: string;
    status: string;
    currencyCode: string;
    exchangeRate: Dec;
    orders: number;
    grand: Dec;
    margin: Dec;
    retFees: Dec;
}
export declare function localDay(d: Date): string;
export declare function isLocalMidnight(d: Date): boolean;
export declare function snapOf(o: OrderRow): Snap | null;
export declare function diffSnaps(oldBy: Map<string, Snap>, newBy: Map<string, Snap | null>): {
    deltas: Bucket[];
    changed: string[];
};
export interface RollupScope {
    viewerId?: bigint | null;
    merchantId?: bigint | null;
    merchantIds?: bigint[] | null;
    merchantIn?: bigint[] | null;
    merchantNotIn?: bigint[] | null;
    agentId?: bigint | null;
    unassigned?: boolean;
    countryId?: number | null;
    type?: string | null;
    fromDay?: string | null;
    toDay?: string | null;
}
export declare class OrderMoneyRollupService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private readonly clientStats?;
    private readonly logger;
    private pending;
    private timer;
    private flushing;
    private reconcileTimer;
    constructor(db: CatalogPrismaService, cache: CacheService, clientStats?: ClientStatsService | undefined);
    onModuleInit(): void;
    onModuleDestroy(): Promise<void>;
    touch(ids: ReadonlyArray<bigint | number | string>): void;
    drain(): Promise<void>;
    private flush;
    syncMany(ids: bigint[]): Promise<number>;
    private syncChunk;
    private sync;
    private ready;
    private readyCheckedAt;
    isReady(): Promise<boolean>;
    private markReady;
    ensureBackfill(): Promise<void>;
    reconcile(days: number | null): Promise<{
        scanned: number;
        fixed: number;
    }>;
    groups(scope: RollupScope): Promise<RollupGroup[]>;
}
export {};
