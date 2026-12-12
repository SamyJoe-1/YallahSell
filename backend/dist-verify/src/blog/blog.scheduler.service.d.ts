import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { BlogAdminService } from './blog.admin.service';
export declare class BlogSchedulerService implements OnModuleInit, OnModuleDestroy {
    private readonly cache;
    private readonly admin;
    private readonly logger;
    private timer?;
    constructor(cache: CacheService, admin: BlogAdminService);
    onModuleInit(): void;
    onModuleDestroy(): void;
    tick(): Promise<void>;
}
