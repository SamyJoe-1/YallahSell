import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
export declare class AuthzService {
    private readonly prisma;
    private readonly cache;
    private static readonly NS;
    private static readonly PERMS_TTL_SEC;
    constructor(prisma: PrismaService, cache: CacheService);
    private permsKey;
    getEffectivePermissions(userId: bigint): Promise<Set<string>>;
    private loadEffectivePermissions;
    hasAny(userId: bigint, candidates: string[]): Promise<boolean>;
    hasAll(userId: bigint, required: string[]): Promise<boolean>;
    invalidateUserPerms(userId: bigint): Promise<void>;
    invalidateAllPerms(): Promise<void>;
}
