import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from './catalog/generated';
export declare class CatalogPrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
    private static readonly logger;
    constructor(config: ConfigService);
    onModuleInit(): Promise<void>;
    onModuleDestroy(): Promise<void>;
}
