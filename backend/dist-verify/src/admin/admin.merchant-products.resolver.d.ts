import type { AuthContextUser } from '../auth/auth.types';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { SoftDeleteService } from '../soft-delete/soft-delete.service';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import { CatalogService } from '../catalog/catalog.service';
import { CatalogSearchService } from '../catalog/catalog.search.service';
import { Locale, ProductCardModel } from '../catalog/catalog.models';
export declare class MarketplacePickRowModel {
    card: ProductCardModel;
    saved: boolean;
}
export declare class MarketplacePickPageModel {
    rows: MarketplacePickRowModel[];
    total: number;
}
export declare class MarketplacePickArgs {
    merchantId?: string;
    search?: string;
    category?: string;
    country?: string;
    locale: Locale;
    page: number;
    perPage: number;
}
export declare class PickerCategoryModel {
    slug: string;
    name: string;
}
export declare class PickerCountryModel {
    code: string;
    name: string;
    flagSvg?: string;
}
export declare class MarketplacePickFiltersModel {
    categories: PickerCategoryModel[];
    countries: PickerCountryModel[];
}
export declare class SaveMyProductsInput {
    merchantId?: string;
    ids: number[];
}
export declare class MerchantProductsResolver {
    private readonly db;
    private readonly cache;
    private readonly archive;
    private readonly catalog;
    private readonly search;
    private readonly scope;
    constructor(db: CatalogPrismaService, cache: CacheService, archive: SoftDeleteService, catalog: CatalogService, search: CatalogSearchService, scope: MerchantScopeService);
    private target;
    private static pickable;
    merchantPickerFilters(locale: Locale): Promise<MarketplacePickFiltersModel>;
    merchantMarketplaceProducts(input: MarketplacePickArgs, me: AuthContextUser): Promise<MarketplacePickPageModel>;
    merchantSaveProducts(input: SaveMyProductsInput, me: AuthContextUser): Promise<number>;
    merchantDeleteMyProduct(productId: number, merchantId: string | undefined, me: AuthContextUser): Promise<boolean>;
}
