export declare const ACCESS_LINK_TTL_SEC = 300;
export declare function newAccessToken(): string;
export declare function hashAccessToken(raw: string): string;
export declare function accessLinkRedisKey(rawToken: string): string;
export declare function buildAccessLinkUrl(base: string, rawToken: string): string;
export interface AccessLinkTicket {
    linkId: string;
    targetUserId: string;
    createdBy: string;
}
