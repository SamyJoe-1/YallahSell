import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsAccountService } from './qs-account.service';
import type { QsHistory, QsBulkQuantity, QsCreatePayload, QsCreated, QsLatestStatus, QsQuantity, QsResult, QsTrackRow } from './qs.types';
export declare class QsGateway {
    private readonly accounts;
    private readonly db;
    private readonly logger;
    constructor(accounts: QsAccountService, db: CatalogPrismaService);
    createOrder(accountId: number, p: QsCreatePayload, orderId: bigint | null): Promise<QsResult<QsCreated>>;
    latestStatus(accountId: number, awb: string): Promise<QsResult<QsLatestStatus>>;
    statusHistory(accountId: number, awb: string): Promise<QsResult<QsHistory>>;
    bulkTracking(accountId: number, awbs: string[]): Promise<QsResult<QsTrackRow[]>>;
    productQuantity(accountId: number, sku: string): Promise<QsResult<QsQuantity>>;
    bulkProductQuantity(accountId: number, skus: string[]): Promise<QsResult<QsBulkQuantity[]>>;
    updateProductName(accountId: number, sku: string, name: string): Promise<QsResult<{
        sku: string;
        name: string;
    }>>;
    private run;
    private log;
}
