import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
export declare const CLIENTS_NS = "clients";
export declare const ORDER_AGG: Prisma.Sql;
export declare const ORDER_AGG_LOCAL: Prisma.Sql;
export declare const ORDER_AGG_WHERE: Prisma.Sql;
export interface AggRow {
    client_id: bigint;
    merchant_id: bigint;
    total: bigint | number;
    confirmed: Prisma.Decimal | number | null;
    cancelled: Prisma.Decimal | number | null;
    delivered: Prisma.Decimal | number | null;
    returned: Prisma.Decimal | number | null;
    active: Prisma.Decimal | number | null;
    cod_usd: Prisma.Decimal | number | null;
    sales_usd: Prisma.Decimal | number | null;
    cod_local: Prisma.Decimal | number | null;
    sales_local: Prisma.Decimal | number | null;
    currency_code: string | null;
    main_rate: Prisma.Decimal | number | null;
    last_id: bigint;
}
interface Totals {
    total: number;
    confirmed: number;
    cancelled: number;
    delivered: number;
    returned: number;
    active: number;
    cod: Prisma.Decimal;
    sales: Prisma.Decimal;
    codLocal: Prisma.Decimal;
    salesLocal: Prisma.Decimal;
    currency: string | null;
    rate: Prisma.Decimal | null;
    lastOrderId: bigint | null;
    lastOrderAt: Date | null;
}
export declare function flagsOf(t: Pick<Totals, 'total' | 'cancelled' | 'active'>): {
    hasActive: 0 | 1;
    isJunk: 0 | 1;
};
export declare class ClientStatsService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private readonly logger;
    private pendingOrders;
    private pendingClients;
    private timer;
    private flushing;
    private reconcileTimer;
    private ready;
    private readyCheckedAt;
    constructor(db: CatalogPrismaService, cache: CacheService);
    onModuleInit(): void;
    onModuleDestroy(): Promise<void>;
    touchOrders(ids: ReadonlyArray<bigint | number | string>): void;
    touchClients(ids: ReadonlyArray<bigint | number | string | null | undefined>): void;
    private schedule;
    drain(): Promise<void>;
    private flush;
    syncMany(ids: bigint[]): Promise<number>;
    private syncChunk;
    private sync;
    isReady(): Promise<boolean>;
    ensureBackfill(): Promise<void>;
    reconcile(days: number | null): Promise<{
        scanned: number;
        fixed: number;
    }>;
}
export {};
