import { IntegrationBlockService } from './integration-block.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import type { PageInfoModel } from '../admin/admin.models';
import type { IntakeSource } from './adapters';
import { IntakeJobSourceGql, IntakeJobStatusGql } from './intake-queue.models';
export interface EnqueueInput {
    integrationId: string;
    source: Exclude<IntakeSource, 'partner_rest'>;
    eventId: string;
    rawPayload: string;
    headers?: Record<string, string> | null;
}
export interface ClaimedJob {
    id: bigint;
    integrationId: string;
    source: IntakeSource;
    rawPayload: string;
    headersJson: unknown;
    attempts: number;
    maxAttempts: number;
    lastError: string | null;
}
export declare class IntakeQueueService {
    private readonly db;
    private readonly cache;
    private readonly auth;
    private readonly block;
    private static readonly logger;
    static readonly RETRY_INTERVAL_MS: number;
    private static readonly MAX_LOG_ENTRIES;
    constructor(db: CatalogPrismaService, cache: CacheService, auth: PrismaService, block: IntegrationBlockService);
    enqueue(input: EnqueueInput): Promise<'queued' | 'duplicate'>;
    claimDue(limit: number): Promise<ClaimedJob[]>;
    markFailed(job: ClaimedJob, opts: {
        terminal: boolean;
        error: string;
    }): Promise<{
        dead: boolean;
        attempts: number;
        maxAttempts: number;
    }>;
    requeue(ids: bigint[]): Promise<number>;
    updatePayload(id: bigint, rawPayload: string): Promise<void>;
    remove(ids: bigint[]): Promise<number>;
    list(args: {
        page: number;
        perPage: number;
        status?: JobStatus;
        source?: string;
        integrationId?: string;
        userId?: string;
        search?: string;
        canViewPii?: boolean;
    }): Promise<{
        rows: JobRow[];
        pageInfo: PageInfoModel;
        pendingCount: number;
        retryingCount: number;
        deadCount: number;
    }>;
    getOne(id: bigint): Promise<{
        job: JobRow;
        rawPayload: string;
        attemptLog: Array<{
            attempt: number;
            at: string;
            error: string;
        }>;
        headers: Array<{
            name: string;
            value: string;
        }>;
    } | null>;
    private toRow;
}
type JobStatus = 'pending' | 'retrying' | 'dead' | 'done';
export interface JobRow {
    id: string;
    integrationId: string;
    integrationLabel: string | null;
    userId: string | null;
    userName: string | null;
    sourceUrl: string | null;
    source: IntakeJobSourceGql;
    status: IntakeJobStatusGql;
    eventId: string;
    attempts: number;
    maxAttempts: number;
    nextAttemptAt: string;
    lastError: string | null;
    orderId: string | null;
    createdAt: string;
    updatedAt: string;
}
export {};
