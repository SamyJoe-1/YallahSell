import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { WalletWriteService } from './wallet-write.service';
export declare class WalletPurgeService implements OnModuleInit, OnModuleDestroy {
    private readonly write;
    private readonly logger;
    private static readonly SWEEP_MS;
    private static readonly RETAIN_DAYS;
    private timer?;
    constructor(write: WalletWriteService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    sweep(reason: string): Promise<void>;
}
