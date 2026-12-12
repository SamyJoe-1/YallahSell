import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { BlogPrismaService } from '../prisma/blog-prisma.service';
import { CacheService } from '../cache/cache.service';
import type { BlogAnalyticsModel } from './blog.models';
export type BeaconEvent = {
    t: 'pv';
    p: string | null;
    l: string;
    r?: string;
    u?: string;
    n: number;
} | {
    t: 'eng';
    p: string;
    l: string;
    s: number;
    d: number;
} | {
    t: 'adi' | 'adc';
    k: string;
    c: number;
} | {
    t: 'ab';
};
export interface BeaconMeta {
    ip: string | undefined;
    ua: string | undefined;
    country: string | undefined;
}
export declare class BlogAnalyticsService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private readonly logger;
    private static readonly FLUSH_MS;
    private post;
    private site;
    private dims;
    private ads;
    private timer?;
    private flushing;
    private readonly ownHost;
    private readonly salt;
    constructor(db: BlogPrismaService, cache: CacheService);
    onModuleInit(): void;
    onModuleDestroy(): Promise<void>;
    static parse(body: unknown): BeaconEvent[];
    ingest(events: BeaconEvent[], meta: BeaconMeta): Promise<void>;
    private siteAgg;
    private dim;
    private pageview;
    private engagement;
    flush(): Promise<void>;
    private merge;
    private static chunks;
    private writePost;
    private writeSite;
    private writeDims;
    private writeAds;
    report(fromIn: string, toIn: string): Promise<BlogAnalyticsModel>;
    static range(fromIn: string, toIn: string): {
        from: string;
        to: string;
        prevFrom: string;
        prevTo: string;
    };
    private liveViews;
    private totals;
    private dimTop;
    private buildReport;
}
