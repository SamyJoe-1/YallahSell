import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
export declare class IntakePurgeService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly logger;
    private static readonly SWEEP_MS;
    private static readonly RETAIN_MS;
    private timer?;
    constructor(db: CatalogPrismaService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    sweep(reason: string): Promise<void>;
}
