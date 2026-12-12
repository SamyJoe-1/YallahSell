import { CacheService } from '../cache/cache.service';
export declare class AuthThrottleService {
    private readonly cache;
    private readonly logger;
    constructor(cache: CacheService);
    hit(bucket: string, id: string | null | undefined, limit: number, windowSec: number): Promise<void>;
    private failKey;
    tooManyFailures(bucket: string, id: string | null | undefined, limit: number): Promise<void>;
    recordFailure(bucket: string, id: string | null | undefined, windowSec: number): Promise<void>;
    clearFailures(bucket: string, id: string | null | undefined): Promise<void>;
}
