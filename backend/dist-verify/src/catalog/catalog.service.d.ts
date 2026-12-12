import { OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { CatalogSearchService } from './catalog.search.service';
import { CatalogSectionsService } from './catalog.sections.service';
import { ProductsArgs } from './dto/catalog.inputs';
import { HomePageModel, Locale, ProductConnectionModel } from './catalog.models';
export declare const CARD_SELECT: {
    id: true;
    slug: true;
    sortOrder: true;
    createdAt: true;
    titleAr: true;
    titleEn: true;
    titleRu: true;
    thumbnail: true;
    badge: true;
    badgeColor: true;
    price: true;
    compareAtPrice: true;
    showPrice: true;
    isDropshipping: true;
    offers: {
        where: {
            active: true;
            deletedAt: null;
        };
        orderBy: ({
            sortOrder: "asc";
            countryId?: undefined;
        } | {
            countryId: "asc";
            sortOrder?: undefined;
        })[];
        take: number;
        select: {
            country: {
                select: {
                    code: true;
                    nameAr: true;
                    nameEn: true;
                    nameRu: true;
                    currencyCode: true;
                    currencySymbol: true;
                };
            };
        };
    };
    category: {
        select: {
            slug: true;
            nameAr: true;
            nameEn: true;
            nameRu: true;
        };
    };
};
export declare class CatalogService implements OnModuleInit, OnModuleDestroy {
    private readonly db;
    private readonly cache;
    private readonly sections;
    private readonly search;
    private readonly logger;
    private static readonly NS;
    private static readonly HOME_TTL;
    private static readonly LIST_TTL;
    private static readonly COUNT_TTL;
    private static readonly FACETS_TTL;
    private static readonly WATCH_MS;
    private static readonly LOCALES;
    private warmTimer?;
    private warmedVersion;
    private warming;
    constructor(db: CatalogPrismaService, cache: CacheService, sections: CatalogSectionsService, search: CatalogSearchService);
    onModuleInit(): void;
    private warmIfStale;
    onModuleDestroy(): void;
    private warmAll;
    private key;
    invalidateAll(): Promise<void>;
    rewarm(): Promise<void>;
    homePage(locale: Locale): Promise<HomePageModel>;
    private buildHomePage;
    private rail;
    products(args: ProductsArgs): Promise<ProductConnectionModel>;
    private loadProducts;
    private countFor;
    private buildWhere;
    private buildOrderBy;
    private cursorValue;
    private buildCursorWhere;
    private argsFingerprint;
    private whereFingerprint;
    facets(locale: Locale): Promise<{
        categories: import("./catalog.models").CategoryTileModel[];
        countries: import("./catalog.models").CountryTileModel[];
        collections: import("./catalog.models").CollectionTileModel[];
        badges: {
            badge: string;
            title: string;
        }[];
        minPrice: number;
        maxPrice: number;
    }>;
    slugsForSitemap(afterId?: number, take?: number): Promise<{
        id: number;
        updatedAt: Date;
        slug: string;
    }[]>;
}
