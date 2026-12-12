export interface StoreRoot {
    protocol: string;
    host: string;
    port: string;
}
export declare function storeRoot(): StoreRoot | null;
export declare function storeCnameTarget(): string | null;
export declare function domainsEnabled(): boolean;
export declare function subdomainUrl(slug: string): string | null;
export declare function customDomainUrl(host: string): string;
export declare function storeHomeUrl(slug: string, domain?: {
    hostname: string;
    status: string;
} | null): string;
export declare function slugFromSubdomain(host: string): string | null;
export declare function normaliseHost(raw: string | null | undefined): string | null;
export declare class HostError extends Error {
}
export declare function assertCustomHost(raw: string): string;
export declare const OWNERSHIP_LABEL = "_yallahsell-verify";
export declare function ownershipTxtName(host: string): string;
export declare function ownershipToken(storeId: bigint, host: string): string;
export declare function looksLikeApex(host: string): boolean;
export declare function cnameName(host: string): string;
