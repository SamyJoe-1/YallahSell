import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsClient } from './qs-client';
import type { QsCredentials } from './qs.types';
export interface QsAccount {
    id: number;
    countryCode: string;
    label: string | null;
    priority: number;
    enabled: boolean;
    baseUrl: string;
    accountNumber: string;
    hasAccessToken: boolean;
    timeoutMs: number;
    lastTestAt: Date | null;
    lastTestOk: boolean | null;
    lastTestMessage: string | null;
}
export interface QsAccountInput {
    id?: number;
    countryCode: string;
    label?: string | null;
    priority?: number;
    enabled?: boolean;
    baseUrl?: string;
    accountNumber?: string;
    accessToken?: string;
    timeoutMs?: number;
}
export declare class QsAccountService {
    private readonly db;
    constructor(db: CatalogPrismaService);
    private toAccount;
    list(): Promise<QsAccount[]>;
    private row;
    get(id: number): Promise<QsAccount>;
    usableByCountry(): Promise<Map<string, number[]>>;
    credentials(id: number): Promise<QsCredentials>;
    client(id: number): Promise<QsClient>;
    upsert(i: QsAccountInput, actorId: bigint): Promise<QsAccount>;
    remove(id: number): Promise<void>;
    test(id: number): Promise<{
        ok: boolean;
        message: string;
    }>;
}
