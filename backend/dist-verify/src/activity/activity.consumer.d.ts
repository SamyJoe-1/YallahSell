import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
export declare class ActivityConsumerService implements OnModuleInit, OnModuleDestroy {
    private readonly prisma;
    private readonly config;
    private readonly cache;
    private static readonly logger;
    private static readonly GROUP;
    private static readonly DEDUPE_TTL_SEC;
    private consumer;
    private sink;
    private written;
    private duplicates;
    constructor(prisma: PrismaService, config: ConfigService, cache: CacheService);
    onModuleInit(): Promise<void>;
    private dedupe;
    onModuleDestroy(): Promise<void>;
    stats(): {
        written: number;
        duplicates: number;
        running: boolean;
    };
}
