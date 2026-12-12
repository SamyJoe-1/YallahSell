import { OrderMoneyRollupService } from './order-money-rollup.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { GeoService } from '../geo/geo.service';
import { ActivityService } from '../activity/activity.service';
import { SignalsService } from '../signals/signals.service';
import { OrderCreateService } from './order-create.service';
import { type IntakeSource } from '../integrations/adapters';
export declare class IntakeTerminal extends Error {
}
export declare class IntakeRetryable extends Error {
}
export interface IntakeJob {
    id: bigint;
    integrationId: string;
    source: IntakeSource;
    rawPayload: string;
    headersJson: unknown;
}
export declare class OrderIngestService {
    private readonly db;
    private readonly creates;
    private readonly geo;
    private readonly cache;
    private readonly activity;
    private readonly signals;
    private readonly rollup;
    private static readonly logger;
    private static readonly TX_TIMEOUT_MS;
    private static readonly TX_MAX_WAIT_MS;
    constructor(db: CatalogPrismaService, creates: OrderCreateService, geo: GeoService, cache: CacheService, activity: ActivityService, signals: SignalsService, rollup: OrderMoneyRollupService);
    run(job: IntakeJob, opts?: {
        dryRun?: boolean;
    }): Promise<{
        orderId: string;
    }>;
    private static assertRequired;
    private adapt;
    private headers;
}
