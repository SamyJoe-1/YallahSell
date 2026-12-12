import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { StoreBillingService } from './store-billing.service';
export declare class StoreBillingJob implements OnModuleInit, OnModuleDestroy {
    private readonly billing;
    private readonly log;
    private timer?;
    private first?;
    constructor(billing: StoreBillingService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    tick(): Promise<void>;
}
