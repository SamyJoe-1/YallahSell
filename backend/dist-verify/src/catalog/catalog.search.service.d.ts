import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { Locale, SearchSuggestionModel } from './catalog.models';
export declare class CatalogSearchService {
    private readonly db;
    private readonly cache;
    private readonly logger;
    private static readonly TTL;
    private static readonly CANDIDATES;
    private static readonly MATCH_CAP;
    constructor(db: CatalogPrismaService, cache: CacheService);
    suggest(qRaw: string, locale: Locale, limit: number): Promise<SearchSuggestionModel[]>;
    private run;
    matchIds(qRaw: string): Promise<number[]>;
    private skuProductIds;
    private normalize;
    private booleanExpression;
    private rank;
}
