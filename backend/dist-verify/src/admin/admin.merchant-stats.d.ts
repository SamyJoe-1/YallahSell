import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
export interface MerchantStats {
    merchantId: string;
    orders48h: number;
    orders30d: number;
    confirmDenom: number;
    confirmed: number;
    cancelled: number;
    shipDenom: number;
    delivered: number;
    returned: number;
}
export declare class AdminMerchantStatsService {
    private readonly db;
    private readonly cache;
    constructor(db: CatalogPrismaService, cache: CacheService);
    stats(ids: string[]): Promise<MerchantStats[]>;
    private load;
}
