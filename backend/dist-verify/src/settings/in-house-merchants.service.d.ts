import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
export declare const IN_HOUSE_MERCHANTS_SETTING = "yallahsell_merchant_ids";
export declare const IN_HOUSE_MERCHANTS_CACHE_KEY = "cfg:yallahsell-merchants";
export declare class InHouseMerchantsService {
    private readonly prisma;
    private readonly cache;
    private readonly logger;
    constructor(prisma: PrismaService, cache: CacheService);
    ids(): Promise<bigint[]>;
    includes(userId: bigint): Promise<boolean>;
    set(text: string, updatedById: bigint): Promise<bigint[]>;
    static parse(text: string): bigint[];
    private static fromJson;
}
