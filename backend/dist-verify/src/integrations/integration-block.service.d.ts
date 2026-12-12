import { OnApplicationBootstrap } from '@nestjs/common';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { WebhookShield } from './webhook.shield';
export type BlockReason = 'manual' | 'failures' | 'flood';
export declare class IntegrationBlockService implements OnApplicationBootstrap {
    private readonly db;
    private readonly cache;
    private readonly shield;
    private readonly activity;
    private static readonly logger;
    static readonly FAIL_LIMIT = 15;
    static readonly FAIL_WINDOW_MS: number;
    static readonly NS = "integrations";
    private static readonly BLOCK_TTL_SEC;
    constructor(db: CatalogPrismaService, cache: CacheService, shield: WebhookShield, activity: ActivityService);
    onApplicationBootstrap(): Promise<void>;
    disable(id: string, reason: BlockReason, actorId: bigint | null): Promise<boolean>;
    disableByHash(hash: string, reason: BlockReason): Promise<void>;
    enable(id: string, actorId: bigint): Promise<void>;
    checkFailures(integrationId: string): Promise<void>;
}
