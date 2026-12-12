import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
export declare class CacheService implements OnModuleInit, OnModuleDestroy {
    private readonly config;
    private readonly logger;
    private redis?;
    private up;
    private readonly inflight;
    private readonly verMemo;
    private static readonly VER_MEMO_MS;
    constructor(config: ConfigService);
    onModuleInit(): void;
    onModuleDestroy(): Promise<void>;
    get isUp(): boolean;
    getOrLoad<T>(key: string, ttlSec: number, loader: () => Promise<T>): Promise<T>;
    get<T>(key: string): Promise<T | null>;
    set(key: string, value: unknown, ttlSec: number): Promise<void>;
    setNx(key: string, value: string, ttlSec: number): Promise<boolean>;
    getDel(key: string): Promise<string | null>;
    mgetStrings(keys: string[]): Promise<Array<string | null>>;
    msetEx(entries: Array<[string, string]>, ttlSec: number): Promise<void>;
    del(...keys: string[]): Promise<void>;
    bumpVersion(ns: string): Promise<void>;
    private static readonly SCAN_COUNT;
    private static readonly UNLINK_BATCH;
    private static readonly MAX_SCAN_ITERATIONS;
    private scan;
    countMatching(pattern: string): Promise<{
        count: number;
        truncated: boolean;
    }>;
    delMatching(pattern: string, opts?: {
        keep?: (key: string) => boolean;
    }): Promise<{
        deleted: number;
        truncated: boolean;
    }>;
    inspect(keys: string[]): Promise<Array<{
        key: string;
        exists: boolean;
        ttl: number;
    }>>;
    stats(): Promise<{
        up: boolean;
        totalKeys: number;
        usedMemory: string;
    } | null>;
    hincrBatch(key: string, deltas: ReadonlyMap<string, number>, ttlSec: number): Promise<void>;
    incrWindow(key: string, ttlSec: number): Promise<number>;
    private static readonly LOCAL_MAX;
    private readonly localCounters;
    private localIncr;
    hgetall(key: string): Promise<Record<string, string> | null>;
    version(ns: string): Promise<number>;
}
