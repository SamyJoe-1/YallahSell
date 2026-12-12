import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
export declare const DEFAULT_HOURLY_LIMIT = 20;
export declare const hourBucket: (now?: number) => number;
export declare const rlKey: (keyId: bigint | string, hour?: number) => string;
export declare const blkKey: (keyId: bigint | string) => string;
export declare const ipBanKey: (ip: string) => string;
export declare const ipFailKey: (ip: string) => string;
export interface KeyRow {
    id: string;
    merchantId: string;
    merchantName: string;
    keyLast4: string;
    enabled: boolean;
    canMarketplace: boolean;
    canBulkOrders: boolean;
    hourlyLimit: number;
    usedThisHour: number;
    blocked: boolean;
    lastUsedAt: string | null;
    createdAt: string;
    rotatedAt: string | null;
}
export interface VerifiedKey {
    keyId: string;
    merchantId: string;
    enabled: boolean;
    canMarketplace: boolean;
    canBulkOrders: boolean;
    hourlyLimit: number;
}
export interface LogRow {
    id: string;
    endpoint: string;
    status: number;
    latencyMs: number;
    ip: string;
    query: string | null;
    createdAt: string;
}
export interface LogEntryIn {
    keyId: string;
    endpoint: string;
    status: number;
    latencyMs: number;
    ip: string;
    query?: string | null;
}
export declare class ApiAccessService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private readonly config;
    private readonly logger;
    private timer?;
    constructor(db: CatalogPrismaService, cache: CacheService, config: ConfigService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    private secret;
    list(a: {
        page: number;
        perPage: number;
        search?: string;
        sort?: string;
        dir: 'asc' | 'desc';
        enabled?: boolean | null;
        marketplace?: boolean | null;
    }): Promise<{
        rows: KeyRow[];
        pageInfo: Omit<import("../admin/admin.models").PageInfoModel, never>;
    }>;
    generate(merchantId: bigint, actorId: bigint): Promise<{
        id: string;
        key: string;
    }>;
    regenerate(id: bigint, actorId: bigint): Promise<{
        id: string;
        key: string;
    }>;
    setEnabled(id: bigint, enabled: boolean): Promise<void>;
    setMarketplace(id: bigint, allowed: boolean): Promise<void>;
    setBulkOrders(id: bigint, allowed: boolean): Promise<void>;
    setLimit(id: bigint, limit: number): Promise<void>;
    remove(id: bigint, actorId: bigint): Promise<void>;
    unblock(id: bigint): Promise<void>;
    unblockIp(ip: string): Promise<void>;
    private mustUpdate;
    logs(keyId: bigint, page: number, perPage: number, status?: number | null): Promise<{
        rows: LogRow[];
        pageInfo: Omit<import("../admin/admin.models").PageInfoModel, never>;
    }>;
    verify(hash: string): Promise<VerifiedKey | null>;
    writeLogs(entries: LogEntryIn[]): Promise<number>;
    private prune;
}
