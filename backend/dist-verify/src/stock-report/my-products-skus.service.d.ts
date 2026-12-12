import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
export declare class MyProductsSkusService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private static readonly CURSOR_KEY;
    private static readonly LOCK_KEY;
    private static readonly LOCK_TTL_SEC;
    private static readonly CURSOR_TTL_SEC;
    private static readonly DAY_MS;
    private readonly logger;
    private timer?;
    constructor(db: CatalogPrismaService, cache: CacheService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    runSync(): Promise<{
        inserted: number;
        upperBound: string;
    } | null>;
}
