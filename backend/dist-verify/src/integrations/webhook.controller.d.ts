import { WebhookShield } from './webhook.shield';
import type { Request } from 'express';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { IntegrationVerifyService } from './integration-verify.service';
import { IntakeQueueService } from './intake-queue.service';
import { IntakeQueueConsumer } from './intake-queue.consumer';
export declare class WebhookController {
    private readonly db;
    private readonly cache;
    private readonly verify;
    private readonly queue;
    private readonly consumer;
    private readonly shield;
    private static readonly logger;
    private static readonly RATE_LIMIT;
    private static readonly RATE_WINDOW_SEC;
    private static readonly REPLAY_TTL_SEC;
    static readonly NOT_AUTHENTICATED = "Not accepted: this webhook URL is not an active YallahSell integration, or the signature is invalid. Reinstall the app.";
    constructor(db: CatalogPrismaService, cache: CacheService, verify: IntegrationVerifyService, queue: IntakeQueueService, consumer: IntakeQueueConsumer, shield: WebhookShield);
    receiveSallaApp(req: Request): Promise<{
        status: string;
        message?: string;
    }>;
    private sallaSecretMatches;
    receive(type: string, id: string, token: string | undefined, req: Request, event?: string): Promise<{
        status: string;
        message?: string;
    }>;
    private underLimit;
    private verifyShopifyHmac;
    private verifyCustomSignature;
    private verifySallaAuth;
    private claimLightfunnelsAccount;
    private lightfunnelsHmacOk;
    private eventId;
    private shopDomainHeader;
    private safeHeaders;
    private reject;
}
