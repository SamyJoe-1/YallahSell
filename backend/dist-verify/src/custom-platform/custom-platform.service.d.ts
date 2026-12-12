import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Locale } from '../catalog/catalog.models';
import { CustomPlatformSource } from './custom-platform.source';
import { type CanonicalProduct, type FieldMapping } from './custom-platform.mapping';
export type FeedKind = 'products' | 'orders';
export type HttpMethod = 'POST' | 'PUT' | 'PATCH';
export interface HeaderPair {
    key: string;
    value: string;
}
export interface Platform {
    id: number;
    name: string;
    baseUrl: string;
    locale: Locale;
    marketerId: string | null;
    marketerName: string | null;
    headers: {
        key: string;
        masked: string;
    }[];
    productsEnabled: boolean;
    webhookEnabled: boolean;
    createdAt: Date;
}
export interface Feed {
    id: number;
    platformId: number;
    kind: FeedKind;
    method: HttpMethod;
    path: string;
    url: string;
    mapping: FieldMapping;
    enabled: boolean;
    tested: boolean;
    testedAt: Date | null;
    lastRunAt: Date | null;
    lastRunOk: boolean | null;
}
export interface Run {
    id: number;
    trigger: 'cron' | 'test';
    productCount: number;
    skuCount: number;
    payloadBytes: number;
    attempts: number;
    httpStatus: number | null;
    ok: boolean;
    durationMs: number;
    responseExcerpt: string | null;
    hasPayload: boolean;
    error: string | null;
    createdAt: Date;
}
export interface SendResult {
    ok: boolean;
    status: number | null;
    attempts: number;
    durationMs: number;
    excerpt: string | null;
    error: string | null;
}
export declare class CustomPlatformService {
    private readonly db;
    private readonly source;
    private readonly logger;
    private readonly pushing;
    static readonly TEST_TIMEOUT_MS = 30000;
    static readonly PUSH_TIMEOUT_MS = 180000;
    static readonly PAYLOAD_DIR: string;
    static readonly MAX_ATTEMPTS = 3;
    static readonly BATCH_SIZE = 50;
    static readonly BATCH_GAP_MS = 1000;
    constructor(db: CatalogPrismaService, source: CustomPlatformSource);
    private headersOf;
    private toPlatform;
    private platformRow;
    private merchantNames;
    list(): Promise<Platform[]>;
    get(id: number): Promise<Platform>;
    fingerprint(platformId: number, parts: unknown[]): Promise<string>;
    save(input: {
        id?: number;
        name: string;
        baseUrl: string;
        locale: Locale;
        marketerId: string;
        headers: HeaderPair[];
    }, actorId: bigint): Promise<Platform>;
    remove(id: number): Promise<void>;
    private hashOf;
    private feedRow;
    private mappingOf;
    private toFeed;
    feed(platformId: number, kind: FeedKind): Promise<Feed>;
    saveFeed(platformId: number, kind: FeedKind, input: {
        method: HttpMethod;
        path: string;
        mapping: unknown;
    }): Promise<Feed>;
    private reconcileEnabled;
    setEnabled(platformId: number, kind: FeedKind, enabled: boolean): Promise<Feed>;
    preview(platformId: number): Promise<{
        product: CanonicalProduct | null;
        body: unknown;
    }>;
    test(platformId: number): Promise<{
        run: Run;
        feed: Feed;
    }>;
    pushAll(feedId: number, manual?: boolean): Promise<Run | null>;
    isPushing(feedId: number): boolean;
    pushNow(platformId: number): Promise<void>;
    private doPush;
    private pushedHashes;
    private rememberPushed;
    sendOnce(platformId: number, method: HttpMethod, path: string, body: string): Promise<SendResult>;
    signingSecretFor(platformId: number | bigint): string;
    signingSecret(platformId: number): Promise<string>;
    private send;
    private logRun;
    private keepPayload;
    ownerOfFeed(feedId: number): Promise<bigint | null>;
    payloadOf(runId: number): Promise<{
        body: string;
        feedId: number;
        createdAt: Date;
        trigger: string;
    } | null>;
    runs(feedId: number, limit?: number): Promise<Run[]>;
}
