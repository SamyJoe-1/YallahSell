import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { GoogleOAuthService } from './google-oauth.service';
import { IntakeQueueService } from './intake-queue.service';
import { type MappingDocument } from './integration-keys';
import { GoogleSheetsWriterService, headerSignature } from './google-sheets-writer.service';
export interface SheetFetchSummary {
    ok: boolean;
    message: string;
    reason: string;
    scanned: number;
    enqueued: number;
    duplicates: number;
    skipped: Array<{
        row: number;
        reason: string;
    }>;
    cursorBefore: number;
    cursorAfter: number;
    at: string;
    revoked?: boolean;
    reVerified?: boolean;
}
export declare class GoogleSheetPollerService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private readonly oauth;
    private readonly writer;
    private readonly queue;
    private static readonly logger;
    private static readonly SCHEDULED_MINUTES;
    private static readonly TARGET_SECOND;
    private static readonly RATE_LIMIT_BACKOFF_MS;
    private static readonly WINDOW;
    private static readonly MAX_FAILED_RECHECK;
    private static readonly MAX_SKIP_SAMPLES;
    private static readonly LAST_DATA_COL;
    private timer?;
    private backoffTimer?;
    private polling;
    constructor(db: CatalogPrismaService, cache: CacheService, oauth: GoogleOAuthService, writer: GoogleSheetsWriterService, queue: IntakeQueueService);
    private sheetId;
    onModuleInit(): void;
    private scheduleNextPoll;
    private calculateNextPollTime;
    onModuleDestroy(): void;
    poll(reason: string): Promise<void>;
    pollIntegration(integrationId: string, reason: string): Promise<SheetFetchSummary>;
    private pollOne;
    stampOutcome(sheetRowId: number, entries: Array<{
        rows: number[];
        ref: string | null;
        outcome: 'success' | 'failed' | 'retrying';
        log?: string;
        orderId?: string;
    }>): Promise<boolean>;
    refreshPayload(headers: unknown): Promise<{
        ok: true;
        body: string;
    } | {
        ok: false;
        terminal: boolean;
        reason: string;
    }>;
    clearFailedRows(integrationId: string): Promise<{
        cleared: number;
        message: string;
    }>;
    private static readonly RESET_PROBE_ROWS;
    private static readonly RESET_SAMPLE_CELLS;
    resetInfo(integrationId: string): Promise<{
        cursor: number;
        sheetLastRow: number | null;
        lastRowCapped: boolean;
        sample: Array<{
            header: string;
            value: string;
        }>;
        note: string | null;
    }>;
    resetCursor(integrationId: string, row: number, cleanup: boolean): Promise<{
        ok: boolean;
        message: string;
        cursor: number;
    }>;
    private readonly rowSelect;
    private persist;
    private critical;
    private rateLimited;
    private fromHttp;
}
export declare function unmappedColumns(mapping: MappingDocument | null | undefined, headers: string[]): string[];
export { headerSignature };
