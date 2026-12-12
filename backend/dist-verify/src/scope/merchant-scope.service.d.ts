import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthzService } from '../authz/authz.service';
import { AgencyScopeArg, MerchantScope, ScopeKeys } from './merchant-scope';
import type { AuthContextUser } from '../auth/auth.types';
export declare const AGENCY_MAX_MEMBERS = 2000;
interface AgencyMembers {
    active: boolean;
    ids: string[];
}
export declare class MerchantScopeService {
    private readonly prisma;
    private readonly cache;
    private readonly authz;
    private readonly log;
    static readonly NS = "agency";
    private static readonly TTL_SEC;
    constructor(prisma: PrismaService, cache: CacheService, authz: AuthzService);
    version(): Promise<number>;
    bump(): Promise<void>;
    members(agencyId: bigint): Promise<AgencyMembers & {
        ver: number;
    }>;
    private loadMembers;
    scopeReportFilter<F extends {
        merchantId?: string | null;
        agencyId?: string | null;
        agencyScope?: AgencyScopeArg;
    }>(me: AuthContextUser, filter: F): Promise<F>;
    idsOfAgency(agencyId: bigint): Promise<{
        ids: bigint[];
        token: string;
    }>;
    resolve(userId: bigint, keys: ScopeKeys, perms?: ReadonlySet<string>): Promise<MerchantScope>;
}
export {};
