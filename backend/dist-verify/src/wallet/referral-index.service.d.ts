import { CacheService } from '../cache/cache.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
export declare const REFERRAL_INDEX_KEY = "aff:referrals";
export declare class ReferralIndexService {
    private readonly cache;
    private readonly db;
    private local;
    constructor(cache: CacheService, db: CatalogPrismaService);
    referrerOf(merchantId: bigint): Promise<bigint | null>;
    invalidate(): Promise<void>;
    private load;
}
