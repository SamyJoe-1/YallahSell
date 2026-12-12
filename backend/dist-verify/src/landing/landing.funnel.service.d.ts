import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { LandingGuardService } from './landing.guard.service';
import type { LandingLeadInput } from './landing.models';
export declare class LandingFunnelService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private readonly guard;
    private static readonly logger;
    private static readonly FLUSH_MS;
    private static readonly WINDOW_SEC;
    private static readonly MAX_VIEWS_PER_IP;
    private static readonly MAX_LEADS_PER_IP;
    private views;
    private timer?;
    private flushing;
    constructor(db: CatalogPrismaService, cache: CacheService, guard: LandingGuardService);
    onModuleInit(): void;
    onModuleDestroy(): Promise<void>;
    view(pageId: string, ip: string | undefined, ua: string | undefined): Promise<boolean>;
    flush(): Promise<void>;
    orderPlaced(page: {
        id: string;
        merchantId: bigint;
    }, sessionKey: string, orderId: bigint, total: Prisma.Decimal): Promise<void>;
    captureLead(input: LandingLeadInput, ip: string | undefined): Promise<boolean>;
}
