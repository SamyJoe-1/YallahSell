import { OnModuleInit } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import type { LogStatsModel, LogSectionModel } from './log.models';
export declare class LogService implements OnModuleInit {
    private readonly cache;
    private static readonly COUNTS_TTL_SEC;
    constructor(cache: CacheService);
    onModuleInit(): void;
    listSections(): Promise<LogSectionModel[]>;
    stats(day: string): Promise<LogStatsModel>;
    private levelCounts;
    clear(opts: {
        section?: string;
        day?: string;
        resetStats?: boolean;
    }): Promise<number>;
    listDays(section?: string): Promise<string[]>;
    listHours(day: string, section?: string): Promise<string[]>;
    statsKeyFor(day: string): string;
}
