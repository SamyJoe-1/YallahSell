import { CacheService } from '../cache/cache.service';
export declare class AdminCountService {
    private readonly cache;
    private readonly logger;
    private static readonly NS;
    private static readonly TTL_SEC;
    constructor(cache: CacheService);
    count(entity: string, filter: unknown, loader: () => Promise<number>): Promise<number>;
}
