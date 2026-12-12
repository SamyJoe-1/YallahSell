import { Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { Locale, ProductDetailModel, SkuSelectionModel, VarietyGroupModel } from './catalog.models';
export declare class CatalogProductService {
    private readonly db;
    private readonly cache;
    private readonly logger;
    private static readonly NS;
    private static readonly DETAIL_TTL;
    private static readonly PRIVATE_TTL;
    private static readonly LOOKUP_TTL;
    constructor(db: CatalogPrismaService, cache: CacheService);
    private key;
    bySlug(slug: string, locale: Locale): Promise<ProductDetailModel | null>;
    byPrivateToken(token: string, slug: string, locale: Locale): Promise<ProductDetailModel | null>;
    private fees;
    private lanes;
    private build;
}
export declare function parseVarieties(raw: string | null, locale: Locale, logger: Logger): VarietyGroupModel[];
export declare function parseVarietyKey(varietyKey: string): SkuSelectionModel[];
export declare function parseSpecs(raw: string | null, locale: Locale, logger: Logger): SkuSelectionModel[];
export declare function parseImages(raw: string | null, thumbnail: string | null): string[];
