import type { QsHistory, QsBulkQuantity, QsCreatePayload, QsCreated, QsCredentials, QsLatestStatus, QsQuantity, QsResult, QsTrackRow } from './qs.types';
export declare class QsClient {
    private readonly creds;
    constructor(creds: QsCredentials);
    createOrder(payload: QsCreatePayload): Promise<QsResult<QsCreated>>;
    latestStatus(awb: string): Promise<QsResult<QsLatestStatus>>;
    statusHistory(awb: string): Promise<QsResult<QsHistory>>;
    bulkTracking(waybills: string[]): Promise<QsResult<QsTrackRow[]>>;
    productQuantity(sku: string): Promise<QsResult<QsQuantity>>;
    bulkProductQuantity(skus: string[]): Promise<QsResult<QsBulkQuantity[]>>;
    updateProductName(sku: string, name: string): Promise<QsResult<{
        sku: string;
        name: string;
    }>>;
    private call;
    private send;
}
