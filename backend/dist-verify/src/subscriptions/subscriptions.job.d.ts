import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { SubscriptionsService } from './subscriptions.service';
export declare class SubscriptionsJob implements OnModuleInit, OnModuleDestroy {
    private readonly subs;
    private readonly cache;
    private readonly log;
    private timer?;
    private first?;
    private static readonly SLOT;
    private static readonly SLOT_TTL_S;
    private static readonly TICK_MS;
    constructor(subs: SubscriptionsService, cache: CacheService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    tick(): Promise<void>;
}
