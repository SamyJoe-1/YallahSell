import type { Request } from 'express';
import { CacheService } from '../cache/cache.service';
import { QsWebhookService } from './qs-webhook.service';
export declare class QsWebhookController {
    private readonly webhooks;
    private readonly cache;
    private static readonly logger;
    private static readonly LIMIT_PER_MIN;
    constructor(webhooks: QsWebhookService, cache: CacheService);
    receive(token: string | undefined, req: Request): Promise<{
        status: string;
    }>;
}
