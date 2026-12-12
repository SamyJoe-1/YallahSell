import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CustomPlatformService } from './custom-platform.service';
export declare function cairoNow(d?: Date): {
    day: string;
    hour: number;
};
export declare class CustomPlatformCron implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly platforms;
    private readonly logger;
    private static readonly TICK_MS;
    private timer?;
    private running;
    constructor(db: CatalogPrismaService, platforms: CustomPlatformService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    private tick;
}
