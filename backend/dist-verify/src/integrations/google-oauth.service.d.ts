import { ConfigService } from '@nestjs/config';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
export declare function scopeHasWrite(scopes: string | null | undefined): boolean;
export interface GoogleAccountView {
    id: string;
    email: string;
    lastUsedAt: string | null;
    canWrite: boolean;
}
export interface GoogleAccountMeta {
    id: bigint;
    email: string;
    scopes: string;
    canWrite: boolean;
}
export declare class GoogleOAuthService {
    private readonly config;
    private readonly db;
    private readonly cache;
    private static readonly logger;
    private static readonly PROBE_ROWS;
    constructor(config: ConfigService, db: CatalogPrismaService, cache: CacheService);
    get configured(): boolean;
    private client;
    authorizeUrl(userId: bigint, returnTo?: string | null): string;
    handleCallback(code: string, state: string): Promise<{
        email: string;
        accountId: string;
        returnTo: string | null;
    }>;
    listAccounts(userId: bigint): Promise<GoogleAccountView[]>;
    accountMeta(accountId: bigint): Promise<GoogleAccountMeta | null>;
    disconnect(userId: bigint, accountId: bigint): Promise<boolean>;
    accessTokenFor(accountId: bigint): Promise<string>;
    readSheetHeaders(accountId: bigint, spreadsheetId: string, sheetName: string | null): Promise<{
        headers: string[];
        dataRows: number;
    }>;
    extractSpreadsheetId(raw: string): string | null;
    private stateKey;
    private signState;
    private verifyState;
    private emailFromIdToken;
}
