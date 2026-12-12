export interface PrivateLinkClaims {
    merchantId: string;
    slug: string;
}
export declare function mintPrivateLinkToken(claims: PrivateLinkClaims): string | null;
export declare function verifyPrivateLinkToken(token: string, slug: string): PrivateLinkClaims | null;
