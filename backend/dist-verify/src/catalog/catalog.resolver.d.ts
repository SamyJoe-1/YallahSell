import { CatalogService } from './catalog.service';
import { CatalogSearchService } from './catalog.search.service';
import { CatalogProductService } from './catalog.product.service';
import { CatalogServiceRequestService } from './catalog.service-request.service';
import { ProductsArgs, SearchArgs, ServiceRequestInput } from './dto/catalog.inputs';
import { CategoryTileModel, CollectionTileModel, CountryTileModel, HomePageModel, Locale, ProductConnectionModel, ProductDetailModel, SearchSuggestionModel } from './catalog.models';
declare class BadgeFacetModel {
    badge: string;
    title: string;
}
declare class ServiceRequestResultModel {
    id: string;
    duplicate: boolean;
}
declare class SitemapEntryModel {
    id: number;
    slug: string;
    updatedAt: string;
}
declare class CatalogFacetsModel {
    categories: CategoryTileModel[];
    countries: CountryTileModel[];
    collections: CollectionTileModel[];
    badges: BadgeFacetModel[];
    minPrice: number;
    maxPrice: number;
}
export declare class CatalogResolver {
    private readonly catalog;
    private readonly search;
    private readonly product;
    private readonly serviceRequests;
    constructor(catalog: CatalogService, search: CatalogSearchService, product: CatalogProductService, serviceRequests: CatalogServiceRequestService);
    catalogHome(locale: Locale): Promise<HomePageModel>;
    catalogProducts(args: ProductsArgs): Promise<ProductConnectionModel>;
    catalogFacets(locale: Locale): Promise<CatalogFacetsModel>;
    catalogProduct(slug: string, locale: Locale): Promise<ProductDetailModel | null>;
    catalogPrivateProduct(token: string, slug: string, locale: Locale): Promise<ProductDetailModel | null>;
    submitServiceRequest(input: ServiceRequestInput, ctx: {
        req?: {
            user?: {
                sub?: string | number;
            };
        };
    }): Promise<ServiceRequestResultModel>;
    catalogSearchSuggest(args: SearchArgs): Promise<SearchSuggestionModel[]>;
    catalogSitemapSlugs(afterId: number, take: number): Promise<SitemapEntryModel[]>;
}
export {};
