import type { AuthContextUser } from '../auth/auth.types';
import { QsStockSyncService } from './qs-stock-sync.service';
export declare class QsStockSyncPlanModel {
    skuListIds: string[];
    scanId: string;
    batchSize: number;
}
export declare class QsStockSyncOutcomeModel {
    skuListId: string;
    skuId: string;
    productId: string;
    skuCode: string;
    productTitle: string;
    countryCode: string;
    accountId: number | null;
    before: number | null;
    qsQuantity: number | null;
    after: number | null;
    owners: number;
    unallocated: number | null;
    status: string;
    message: string;
}
export declare class QsStockSyncResolver {
    private readonly sync;
    constructor(sync: QsStockSyncService);
    qsStockSyncPlan(): Promise<QsStockSyncPlanModel>;
    qsStockScan(me: AuthContextUser, scanId: string, chunk: number, skuListIds: string[]): Promise<QsStockSyncOutcomeModel[]>;
    qsStockApply(me: AuthContextUser, scanId: string, chunk: number): Promise<QsStockSyncOutcomeModel[]>;
    qsStockSyncRow(me: AuthContextUser, skuId: string): Promise<QsStockSyncOutcomeModel[]>;
}
