import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { AppSetting } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { type SettingKey } from './settings.keys';
export declare class SettingsService implements OnModuleInit, OnModuleDestroy {
    private readonly prisma;
    private readonly logger;
    private pollTimer?;
    private static readonly POLL_MS;
    constructor(prisma: PrismaService);
    onModuleInit(): Promise<void>;
    onModuleDestroy(): void;
    private ensureDefaults;
    reload(): Promise<void>;
    list(): Promise<AppSetting[]>;
    update(key: SettingKey, value: boolean, updatedById: bigint): Promise<AppSetting>;
}
