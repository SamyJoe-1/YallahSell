import { OnModuleDestroy } from '@nestjs/common';
export declare class BlogPublisherService implements OnModuleDestroy {
    private readonly logger;
    private static readonly DEBOUNCE_MS;
    private readonly pending;
    private timer?;
    private warned;
    private get url();
    publish(tags: readonly string[]): void;
    onModuleDestroy(): void;
}
