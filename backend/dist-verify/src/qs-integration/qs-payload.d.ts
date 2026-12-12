import type { QsCreatePayload } from './qs.types';
export interface QsOrderInput {
    id: bigint;
    idPrefix?: string | null;
    idSuffix?: string | null;
    epoch: number;
    clientName: string;
    clientPhone: string;
    clientPhoneE164: string;
    clientEmail: string | null;
    city: string | null;
    area: string | null;
    address: string | null;
    nationalAddress: string | null;
    lat: number | null;
    lng: number | null;
    codAmount: number;
    items: Array<{
        sku: string;
        qty: number;
        price: number;
        imageUrl: string | null;
    }>;
}
export declare const qsWireReference: (orderId: bigint, idPrefix?: string | null, idSuffix?: string | null) => string;
export declare const qsReference: (orderId: bigint, epoch: number) => string;
export declare function toLocalMobile(e164: string, raw: string): string;
export type BuildResult = {
    ok: true;
    payload: QsCreatePayload;
} | {
    ok: false;
    problems: string[];
};
export declare function buildQsPayload(o: QsOrderInput): BuildResult;
export declare const coord: (n: number | null) => string;
