import { type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { NotificationsBus } from './notifications.bus';
import { type NotificationInput, type NotificationType, type StagedNotification } from './notifications.types';
type Tx = Pick<CatalogPrismaService, '$queryRaw' | '$queryRawUnsafe' | '$executeRaw' | '$executeRawUnsafe'>;
export interface FeedRow {
    id: string;
    type: NotificationType;
    title: string;
    body: string | null;
    data: Record<string, unknown> | null;
    entityType: string;
    entityId: string | null;
    itemCount: number;
    actorLabel: string | null;
    createdAt: Date;
    read: boolean;
}
export declare class NotificationsService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private readonly authz;
    private readonly bus;
    private static readonly logger;
    private static readonly UNREAD_CAP;
    private static readonly PREFS_TTL_SEC;
    private static readonly MAX_PAGE;
    private static readonly ADMIN_SCAN_CAP;
    constructor(db: CatalogPrismaService, cache: CacheService, authz: AuthzService, bus: NotificationsBus);
    stage(tx: Tx, input: NotificationInput): Promise<StagedNotification>;
    publish(staged: StagedNotification[]): void;
    emit(input: NotificationInput): Promise<void>;
    private resolveTargets;
    newDeviceLogin(userId: bigint, ip?: string, userAgent?: string): Promise<void>;
    private audienceKeys;
    prefs(userId: bigint): Promise<{
        muted: NotificationType[];
        readCursorAt: string | null;
        dismissedCursorAt: string | null;
    }>;
    feed(userId: bigint, opts: {
        limit?: number;
        cursor?: string | null;
        sections?: string[] | null;
    }): Promise<{
        items: FeedRow[];
        nextCursor: string | null;
    }>;
    page(userId: bigint, a: {
        page: number;
        perPage: number;
        sort?: string | null;
        dir: 'asc' | 'desc';
        section?: string | null;
        search?: string | null;
        read: 'all' | 'unread' | 'read';
        gte?: Date | null;
        lt?: Date | null;
    }): Promise<{
        rows: FeedRow[];
        total: number;
        scanCapped: boolean;
    }>;
    markManyRead(userId: bigint, eventIds: bigint[]): Promise<void>;
    dismissMany(userId: bigint, eventIds: bigint[]): Promise<void>;
    private candidateIds;
    unreadCount(userId: bigint): Promise<number>;
    unreadCounts(userId: bigint): Promise<{
        all: number;
        order: number;
        product: number;
        system: number;
    }>;
    markRead(userId: bigint, eventId: bigint): Promise<void>;
    markAllRead(userId: bigint): Promise<void>;
    dismiss(userId: bigint, eventId: bigint): Promise<void>;
    dismissAll(userId: bigint): Promise<void>;
    savePrefs(userId: bigint, muted: string[]): Promise<void>;
    eligibleTypes(userId: bigint): Promise<NotificationType[]>;
    sweep(chunk?: number): Promise<number>;
    private sweepInterval;
    private sweepKickoff;
    private sweeping;
    private static readonly SWEEP_EVERY_MS;
    private static readonly SWEEP_FIRST_MS;
    onModuleInit(): void;
    onModuleDestroy(): void;
    private runSweep;
}
export {};
