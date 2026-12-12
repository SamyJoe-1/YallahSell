import { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CacheService } from '../cache/cache.service';
export declare const BLOG_LIMIT_KEY = "blog_rate_limit";
export declare const BlogLimit: (bucket: string, perMinute: number) => import("@nestjs/common").CustomDecorator<string>;
export declare function isInternalCaller(headers: Record<string, unknown>): boolean;
export declare class BlogThrottleService {
    private readonly cache;
    private readonly logger;
    constructor(cache: CacheService);
    allow(bucket: string, ip: string | undefined, perMinute: number): Promise<boolean>;
}
export declare class BlogPublicGuard implements CanActivate {
    private readonly reflector;
    private readonly throttle;
    constructor(reflector: Reflector, throttle: BlogThrottleService);
    canActivate(context: ExecutionContext): Promise<boolean>;
}
