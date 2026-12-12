import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { type ActivityInput } from './activity.types';
export declare class ActivityService implements OnModuleInit, OnModuleDestroy {
    private readonly prisma;
    private readonly config;
    private readonly cache;
    private static readonly logger;
    private static readonly MAX_BUFFER;
    private static readonly BATCH_SIZE;
    private static readonly FLUSH_MS;
    private buffer;
    private timer;
    private flushing;
    private dropped;
    private lastDropWarn;
    private sinks;
    private direct;
    constructor(prisma: PrismaService, config: ConfigService, cache: CacheService);
    onModuleInit(): Promise<void>;
    onModuleDestroy(): Promise<void>;
    record(input: ActivityInput, ctx?: {
        ip?: string;
        requestId?: string;
    }): void;
    private drop;
    private flush;
    flushNow(): Promise<void>;
    recordCritical(input: ActivityInput, ctx?: {
        ip?: string;
        requestId?: string;
    }): Promise<void>;
    stats(): {
        buffered: number;
        dropped: number;
        sinks: string[];
    };
}
