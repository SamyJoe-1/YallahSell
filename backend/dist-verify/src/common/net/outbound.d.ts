export declare class OutboundBlockedError extends Error {
}
export declare function isBlockedIp(ip: string): boolean;
export declare function assertPublicHttpsUrl(raw: string): URL;
export interface OutboundResponse {
    status: number;
    text: string;
    buffer: Buffer;
}
export declare function guardedLookup(hostname: string, options: unknown, cb: (err: Error | null, address?: string | Array<{
    address: string;
    family: number;
}>, family?: number) => void): void;
export declare function safeRequest(url: string, init: {
    method: string;
    headers: Record<string, string>;
    body: string;
    signal?: AbortSignal;
    maxBytes?: number;
}): Promise<OutboundResponse>;
export declare const SIGNATURE_HEADER = "X-Yallahsell-Signature";
export declare const TIMESTAMP_HEADER = "X-Yallahsell-Timestamp";
export declare function signBody(secret: string, timestamp: string, body: string): string;
export declare function verifySignature(secret: string, timestamp: string, body: string, signature: string, nowMs?: number, toleranceSec?: number): boolean;
