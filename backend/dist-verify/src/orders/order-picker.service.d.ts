import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { SellPriceService } from '../pricing/sell-price.service';
export type PickerKind = 'primary' | 'up_sell' | 'cross_sell' | 'free_gift';
export interface PickerQuery {
    orderId: bigint;
    kind: PickerKind;
    sourceSkuId?: bigint | null;
    search?: string | null;
    categoryId?: number | null;
    limit?: number;
}
export interface PickerOption {
    skuId: string;
    productId: number;
    code: string;
    titleEn: string;
    titleAr: string;
    variety: string | null;
    thumbnail: string | null;
    categoryId: number | null;
    offerPrice: string | null;
    primaryAutoPrice: string | null;
    primaryMinPrice: string | null;
    stock: number;
}
export interface PickerResult {
    items: PickerOption[];
    categories: Array<{
        id: number;
        nameEn: string;
        nameAr: string;
    }>;
    hasMore: boolean;
}
export declare class OrderPickerService {
    private readonly db;
    private readonly cache;
    private readonly sellPrices;
    private static readonly TTL;
    private static readonly DEFAULT_LIMIT;
    private static readonly MAX_LIMIT;
    constructor(db: CatalogPrismaService, cache: CacheService, sellPrices: SellPriceService);
    private static varietyLabel;
    private eligibleProductIds;
    private giftPoolProductIds;
    search(q: PickerQuery): Promise<PickerResult>;
    private run;
    private categories;
}
