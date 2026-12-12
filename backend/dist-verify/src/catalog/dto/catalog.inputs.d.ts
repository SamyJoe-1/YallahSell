import { Locale } from '../catalog.models';
export declare enum ProductSort {
    DEFAULT = "DEFAULT",
    NEWEST = "NEWEST",
    PRICE_ASC = "PRICE_ASC",
    PRICE_DESC = "PRICE_DESC"
}
export declare enum FulfillmentType {
    IN_HOUSE = "IN_HOUSE",
    SERVICES = "SERVICES"
}
export declare class ProductsArgs {
    locale: Locale;
    categories?: string[];
    countries?: string[];
    collections?: string[];
    badges?: string[];
    minPrice?: number;
    maxPrice?: number;
    availableOnly?: boolean;
    fulfillmentTypes?: FulfillmentType[];
    q?: string;
    sort: ProductSort;
    after?: string;
    page?: number;
    limit: number;
}
export declare class SearchArgs {
    locale: Locale;
    q: string;
    limit: number;
}
export declare class ServiceRequestInput {
    name: string;
    phone: string;
    email?: string;
    wantsLogistics: boolean;
    wantsCallcenter: boolean;
    note?: string;
    productSlug?: string;
    countryCode?: string;
    locale: Locale;
}
