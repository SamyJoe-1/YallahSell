import { CacheService } from '../cache/cache.service';
export declare class AdminReadCacheService {
    private readonly cache;
    private readonly logger;
    private static readonly NS;
    private static readonly TTL_SEC;
    constructor(cache: CacheService);
    read<T>(entity: string, variant: unknown, capabilities: readonly string[], loader: () => Promise<T>): Promise<T>;
}
