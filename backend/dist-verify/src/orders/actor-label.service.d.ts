import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
export declare class ActorLabelService {
    private readonly db;
    private readonly cache;
    private static readonly TTL;
    constructor(db: CatalogPrismaService, cache: CacheService);
    private static key;
    labelFor(userId: bigint): Promise<string | null>;
    labelForMany(ids: Array<bigint | null | undefined>): Promise<Map<string, string | null>>;
    private static unameKey;
    private username;
    merchantRefFor(userId: bigint, canViewPii: boolean): Promise<string>;
    merchantRefForMany(ids: Array<bigint | null | undefined>, canViewPii: boolean): Promise<Map<string, string>>;
    invalidate(userId: bigint): Promise<void>;
}
