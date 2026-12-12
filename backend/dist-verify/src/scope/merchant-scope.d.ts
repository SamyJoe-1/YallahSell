import { Prisma } from '@prisma/client';
export type MerchantScope = {
    kind: 'all';
} | {
    kind: 'agency';
    agencyId: bigint;
    ids: bigint[];
    ver: number;
} | {
    kind: 'self';
    id: bigint;
};
export interface AgencyScopeArg {
    ids: bigint[];
    token: string;
}
export interface ScopeKeys {
    all: string;
    agency: string;
    self?: string;
}
export declare function cacheToken(scope: MerchantScope): string;
export declare function narrow(scope: MerchantScope, requested?: readonly bigint[] | null): MerchantScope | 'empty';
export declare function inScope(scope: MerchantScope, merchantId: bigint | null | undefined): boolean;
export declare function assertMember(scope: MerchantScope, merchantId: bigint | null | undefined, what?: string): void;
export declare function prismaIn(scope: MerchantScope, field: string): Record<string, unknown>;
export declare function sqlIn(scope: MerchantScope, column: string): Prisma.Sql;
export declare function decideKind(perms: ReadonlySet<string>, keys: ScopeKeys, agencyActive: boolean): 'all' | 'agency' | 'self' | 'forbidden';
