import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from './blog/generated';
export declare class BlogPrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
    private static readonly logger;
    static resolveUrl(blogUrl: string | undefined, mainUrl: string): URL;
    constructor(config: ConfigService);
    onModuleInit(): Promise<void>;
    onModuleDestroy(): Promise<void>;
}
