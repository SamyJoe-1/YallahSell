export type QsFailureKind = 'auth' | 'business' | 'network' | 'protocol';
export type QsResult<T> = {
    ok: true;
    data: T;
    raw: unknown;
} | {
    ok: false;
    kind: QsFailureKind;
    code: string | null;
    message: string;
    extra: Record<string, unknown>;
    raw: unknown;
};
export interface QsCredentials {
    baseUrl: string;
    accountNumber: string;
    accessToken: string;
    timeoutMs: number;
}
export interface QsCreateItem {
    sku: string;
    pieces: number;
    weight: number;
    price: number;
    product_image_url: string;
}
export interface QsCreatePayload {
    reference: string;
    name: string;
    mobile: string;
    email: string;
    city: string;
    area: string;
    latitude: string;
    longitude: string;
    short_address: string;
    address: string;
    payment_type: 'COD' | 'CREDIT';
    cod_amount: number;
    items: QsCreateItem[];
}
export interface QsCreated {
    reference: string;
    awb: string;
    createDate: string | null;
}
export interface QsLatestStatus {
    awb: string;
    code: string;
    substatus: string;
    updatedOn: string | null;
}
export interface QsHistoryEvent {
    status: string;
    at: string;
    reason: string | null;
    proofUrl: string | null;
}
export interface QsHistory {
    awb: string;
    currentCode: string;
    currentSubstatus: string;
    updatedAt: string | null;
    events: QsHistoryEvent[];
}
export interface QsTrackRow extends QsLatestStatus {
    reference: string | null;
}
export interface QsQuantity {
    sku: string;
    name: string | null;
    available: number;
}
export type QsBulkQuantity = {
    sku: string;
    found: true;
    name: string | null;
    available: number;
} | {
    sku: string;
    found: false;
    message: string;
};
export type ShipmentState = 'pushing' | 'pushed' | 'out_of_stock' | 'failed' | 'delivered' | 'returned' | 'cancelled';
export type QsTargetStatus = 'dip' | 'delivered' | 'returned';
export interface StatusMapOverride {
    delivered?: string[];
    returned?: string[];
    cancelled?: string[];
}
