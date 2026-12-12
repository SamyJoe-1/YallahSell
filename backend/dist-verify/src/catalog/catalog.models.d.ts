export declare enum Locale {
    ar = "ar",
    en = "en",
    ru = "ru"
}
export declare enum BadgeColor {
    accent = "accent",
    brand = "brand",
    danger = "danger"
}
export declare class MoneyModel {
    amount: string;
    currencyCode: string;
    currencySymbol?: string;
}
export declare class ProductCardModel {
    id: string;
    slug: string;
    title: string;
    thumbnail?: string;
    badge?: string;
    badgeColor?: BadgeColor;
    price?: MoneyModel;
    compareAtPrice?: MoneyModel;
    discountPercent?: number;
    countryCode?: string;
    countryName?: string;
    categorySlug?: string;
    categoryName?: string;
}
export declare class CategoryTileModel {
    id: string;
    slug: string;
    name: string;
    image?: string;
    icon?: string;
    productsCount: number;
    productsCountRounded: number;
}
export declare class CountryTileModel {
    id: string;
    code: string;
    name: string;
    image?: string;
    flagSvg?: string;
    productsCount: number;
    productsCountRounded: number;
}
export declare class CollectionTileModel {
    id: string;
    slug: string;
    name: string;
    image?: string;
    productsCount: number;
    productsCountRounded: number;
}
export declare class BannerModel {
    id: string;
    alt?: string;
    image?: string;
    imageMobile?: string;
    href?: string;
    isExternal: boolean;
}
export declare class ProductRailModel {
    key: string;
    badge: string;
    title: string;
    items: ProductCardModel[];
    totalCount: number;
}
export declare class HomePageModel {
    banners: BannerModel[];
    rails: ProductRailModel[];
    categories: CategoryTileModel[];
    countries: CountryTileModel[];
    collections: CollectionTileModel[];
}
export declare class PageInfoModel {
    endCursor?: string;
    hasNextPage: boolean;
}
export declare class ProductConnectionModel {
    items: ProductCardModel[];
    pageInfo: PageInfoModel;
    totalCount: number;
    totalCountRounded: number;
}
export declare enum VarietyKind {
    swatch = "swatch",
    chip = "chip",
    image = "image"
}
export declare class VarietyValueModel {
    value: string;
    label: string;
    hex?: string;
    hex2?: string;
    image?: string;
}
export declare class VarietyGroupModel {
    key: string;
    label: string;
    kind: VarietyKind;
    values: VarietyValueModel[];
}
export declare class SkuSelectionModel {
    key: string;
    value: string;
}
export declare class OfferLogisticsModel {
    shipsFromCode: string;
    shipsFromName: string;
    dispatchDays?: string;
    deliveryDays?: string;
    domestic: boolean;
}
export declare class SkuCrossSellModel {
    code: string;
    unitPrice: MoneyModel;
}
export declare class ProductSkuModel {
    id: string;
    code: string;
    varietyKey: string;
    selection: SkuSelectionModel[];
    traderPrice: MoneyModel;
    costToDoor: MoneyModel;
    suggestedMin: MoneyModel;
    suggestedMax: MoneyModel;
    stock: number;
    inStock: boolean;
    onRequest: boolean;
    showPrice: boolean;
    logistics: OfferLogisticsModel;
    upSellPrice?: MoneyModel;
    crossSells?: SkuCrossSellModel[];
}
export declare class CountryOfferModel {
    countryCode: string;
    countryName: string;
    flagSvg?: string;
    currencyCode: string;
    currencySymbol?: string;
    usdRate?: string;
    fulfillmentFee: MoneyModel;
    logistics: OfferLogisticsModel;
    availableUnits: number;
    skus: ProductSkuModel[];
}
export declare class ProductDetailModel {
    id: string;
    slug: string;
    title: string;
    description?: string;
    thumbnail?: string;
    images: string[];
    video?: string;
    badge?: string;
    badgeColor?: BadgeColor;
    categorySlug?: string;
    categoryName?: string;
    isDropshipping: boolean;
    varieties: VarietyGroupModel[];
    specs: SkuSelectionModel[];
    offers: CountryOfferModel[];
    privateView?: boolean;
}
export declare class SearchSuggestionModel {
    id: string;
    slug: string;
    title: string;
    thumbnail?: string;
    categoryName?: string;
}
