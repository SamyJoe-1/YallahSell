import { OnModuleDestroy } from '@nestjs/common';
import { NextRevalidateService } from './next-revalidate.service';
export declare class StorefrontPublisherService implements OnModuleDestroy {
    private readonly next;
    private readonly logger;
    private static readonly DEBOUNCE_MS;
    private pending;
    private timer?;
    constructor(next: NextRevalidateService);
    onModuleDestroy(): void;
    publish(tags: readonly string[]): void;
}
