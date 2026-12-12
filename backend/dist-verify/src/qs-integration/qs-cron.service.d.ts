import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsSettingsService } from './qs-settings.service';
import { QsShipmentService } from './qs-shipment.service';
import { QsAttemptService } from './qs-attempt.service';
import { QsTrackingService } from './qs-tracking.service';
export interface CronReport {
    ran: boolean;
    summary: string;
}
export declare class QsCronService implements OnModuleInit, OnModuleDestroy {
    private readonly settings;
    private readonly shipments;
    private readonly cache;
    private readonly db;
    private readonly attempts;
    private readonly tracking;
    private readonly logger;
    private static readonly TICK_MS;
    private static readonly LOCK_KEY;
    private static readonly LOCK_TTL_S;
    private timer?;
    private running;
    constructor(settings: QsSettingsService, shipments: QsShipmentService, cache: CacheService, db: CatalogPrismaService, attempts: QsAttemptService, tracking: QsTrackingService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    private tick;
    runCycle(reason: string): Promise<CronReport>;
}
