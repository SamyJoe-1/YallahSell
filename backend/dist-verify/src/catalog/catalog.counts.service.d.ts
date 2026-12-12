import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
export declare class CatalogCountsService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private readonly logger;
    private static readonly REFRESH_MS;
    private timer?;
    constructor(db: CatalogPrismaService, cache: CacheService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    refresh(reason: string): Promise<void>;
}
