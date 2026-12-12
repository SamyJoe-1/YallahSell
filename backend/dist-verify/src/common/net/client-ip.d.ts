export declare function normaliseIp(raw: string | null | undefined): string | null;
export declare function isCloudflareIp(raw: string | null | undefined): boolean;
export declare function clientIp(req: {
    ip?: string;
    headers: Record<string, unknown>;
    socket?: {
        remoteAddress?: string;
    };
}): string | undefined;
export declare function clientCountry(req: {
    ip?: string;
    headers: Record<string, unknown>;
    socket?: {
        remoteAddress?: string;
    };
}): string | null;
