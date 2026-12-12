import { MoneyModel } from '../catalog/catalog.models';
import { PageInfoModel } from '../admin/admin.models';
import { LandingImageModel, LandingLocaleGql, LandingPixelInput, LandingPixelModel, LandingStatusGql } from './landing.models';
export declare class StoreProductModel {
    slug: string;
    title: string;
    badge?: string | null;
    image?: LandingImageModel | null;
    price: MoneyModel;
    compareAtPrice?: MoneyModel | null;
    inStock: boolean;
    countryCode: string;
    offerQty?: number | null;
    offerTotal?: MoneyModel | null;
    freeShipping: boolean;
    pageId: string;
    hoverImage?: LandingImageModel | null;
    categoryId?: number | null;
    skuCount: number;
    defaultSkuCode?: string | null;
    ordersCount: number;
    createdAt: string;
    offers: StoreOfferModel[];
}
export declare class StoreOfferModel {
    qty: number;
    total: string;
    label?: string | null;
}
export declare class StoreCategoryModel {
    id: number;
    slug: string;
    name: string;
    originalName: string;
    customName?: string | null;
    image?: string | null;
    count: number;
    visible: boolean;
}
export declare enum StoreSectionType {
    best_sellers = "best_sellers",
    new_arrivals = "new_arrivals",
    categories = "categories",
    category_row = "category_row",
    banner = "banner",
    double_banner = "double_banner",
    features = "features",
    testimonials = "testimonials",
    slider = "slider",
    triple_banner = "triple_banner",
    brands = "brands",
    image_tiles = "image_tiles",
    story = "story",
    rich_text = "rich_text",
    faq = "faq",
    countdown = "countdown",
    product_tabs = "product_tabs"
}
export declare class StoreSlideModel {
    image: string;
    eyebrow?: string | null;
    title?: string | null;
    subtitle?: string | null;
    cta?: string | null;
    href?: string | null;
}
export declare class StoreFeatureModel {
    icon: string;
    title: string;
    sub: string;
}
export declare class StoreSectionModel {
    type: StoreSectionType;
    title?: string | null;
    subtitle?: string | null;
    categoryId?: number | null;
    limit?: number | null;
    banners?: StoreSlideModel[] | null;
    text?: string | null;
    faq?: StoreFaqModel[] | null;
    endsAt?: string | null;
    cta?: string | null;
    href?: string | null;
}
export declare class StoreFaqModel {
    q: string;
    a: string;
}
export declare class StoreTestimonialModel {
    name: string;
    text: string;
    rating: number;
}
export declare class StoreSocialsModel {
    instagram?: string | null;
    tiktok?: string | null;
    snapchat?: string | null;
    x?: string | null;
    facebook?: string | null;
    youtube?: string | null;
}
export declare class StoreLayoutModel {
    announcement?: string | null;
    heroSlides: StoreSlideModel[];
    features: StoreFeatureModel[];
    sections: StoreSectionModel[];
    testimonials: StoreTestimonialModel[];
    socials: StoreSocialsModel;
    buttonColor: string;
    accentColor: string;
    generated: boolean;
}
export declare class StorePublicModel {
    slug: string;
    landingMode: boolean;
    name: string;
    mark: string;
    tagline?: string | null;
    about?: string | null;
    logoUrl?: string | null;
    bannerUrl?: string | null;
    brandColor: string;
    theme: string;
    locale: LandingLocaleGql;
    whatsapp?: string | null;
    products: StoreProductModel[];
    categories: StoreCategoryModel[];
    layout: StoreLayoutModel;
    pixels: LandingPixelModel[];
    homeUrl?: string | null;
}
export declare class StoreStatsModel {
    views30d: number;
    leads30d: number;
    orders30d: number;
    openLeads: number;
    revenue30d: MoneyModel[];
    livePages: number;
    pendingPages: number;
}
export declare class StoreSitemapEntryModel {
    path: string;
    updatedAt: string;
}
export declare class StorePageRowModel {
    id: string;
    slug: string;
    title: string;
    status: LandingStatusGql;
    thumbnail?: string | null;
    priceFrom?: MoneyModel | null;
    countryCode: string;
    storeVisible: boolean;
    storeSort: number;
}
export declare class StoreRefModel {
    id: string;
    name: string;
    slug: string;
    countryName?: string | null;
}
export declare class StoreCountryModel {
    id: number;
    code: string;
    name: string;
}
export declare class StoreSettingsModel {
    landingMode: boolean;
    allowedCountries: string[];
    id?: string | null;
    countryId?: number | null;
    stores: StoreRefModel[];
    freeCountries: StoreCountryModel[];
    slug?: string | null;
    name?: string | null;
    mark?: string | null;
    tagline?: string | null;
    about?: string | null;
    logoUrl?: string | null;
    bannerUrl?: string | null;
    brandColor: string;
    theme: string;
    locale: LandingLocaleGql;
    whatsapp?: string | null;
    active: boolean;
    trusted: boolean;
    exists: boolean;
    publicUrl?: string | null;
    layout: StoreLayoutModel;
    pixels: LandingPixelModel[];
    stats: StoreStatsModel;
    categories: StoreCategoryModel[];
    pages: StorePageRowModel[];
}
export declare class StoreSettingsArgs {
    storeId?: string;
    merchantId?: string;
}
export declare class StorePageOrderInput {
    id: string;
    visible: boolean;
}
export declare class StoreSlideInput {
    image: string;
    eyebrow?: string;
    title?: string;
    subtitle?: string;
    cta?: string;
    href?: string;
}
export declare class StoreFeatureInput {
    icon: string;
    title: string;
    sub: string;
}
export declare class StoreFaqInput {
    q: string;
    a: string;
}
export declare class StoreSectionInput {
    type: StoreSectionType;
    title?: string;
    subtitle?: string;
    categoryId?: number;
    limit?: number;
    banners?: StoreSlideInput[];
    text?: string;
    faq?: StoreFaqInput[];
    endsAt?: string;
    cta?: string;
    href?: string;
}
export declare class StoreTestimonialInput {
    name: string;
    text: string;
    rating: number;
}
export declare class StoreSocialsInput {
    instagram?: string;
    tiktok?: string;
    snapchat?: string;
    x?: string;
    facebook?: string;
    youtube?: string;
}
export declare class StoreLayoutInput {
    announcement?: string;
    heroSlides: StoreSlideInput[];
    features: StoreFeatureInput[];
    sections: StoreSectionInput[];
    testimonials: StoreTestimonialInput[];
    socials: StoreSocialsInput;
    buttonColor: string;
    accentColor: string;
}
export declare class SaveStoreInput {
    countryId?: number;
    storeId?: string;
    merchantId?: string;
    slug: string;
    name: string;
    mark?: string;
    tagline?: string;
    about?: string;
    logoUrl?: string;
    bannerUrl?: string;
    brandColor: string;
    theme?: string;
    locale: LandingLocaleGql;
    whatsapp?: string;
    layout?: StoreLayoutInput;
    resetLayout: boolean;
    landingMode?: boolean;
    pixels?: LandingPixelInput[];
    pages: StorePageOrderInput[];
}
export declare class StoreOrderItemInput {
    landingPageId: string;
    skuCode: string;
    quantity: number;
}
export declare class StoreUtmInput {
    key: string;
    value: string;
}
export declare class StoreOrderInput {
    storeSlug: string;
    idempotencyKey: string;
    captchaToken?: string;
    deviceId?: string;
    fingerprint?: string;
    fullName: string;
    phoneCode: string;
    phone: string;
    city: string;
    address: string;
    items: StoreOrderItemInput[];
    utm?: StoreUtmInput[];
}
export declare class StoreOrderResultModel {
    orderIds: string[];
    total: string;
    currencyCode: string;
    duplicate: boolean;
}
export declare class StorePagesInput {
    storeId?: string;
    merchantId?: string;
    pages: StorePageOrderInput[];
}
export declare class StoreCategoryPrefInput {
    id: number;
    visible: boolean;
    name?: string | null;
}
export declare class StoreCategoriesInput {
    storeId?: string;
    merchantId?: string;
    categories: StoreCategoryPrefInput[];
}
export declare class StoreRowModel {
    id: string;
    countryName?: string | null;
    merchantId: string;
    merchantName?: string | null;
    slug: string;
    name: string;
    logoUrl?: string | null;
    brandColor: string;
    active: boolean;
    trusted: boolean;
    publicUrl?: string | null;
    livePages: number;
    pendingPages: number;
    createdAt: string;
}
export declare class StoreListModel {
    rows: StoreRowModel[];
    pageInfo: PageInfoModel;
}
export declare class StoreListArgs {
    page: number;
    perPage: number;
    search?: string;
    active?: boolean;
}
export declare class StoreHostModel {
    slug: string;
    homeUrl: string;
}
export declare class StoreDomainModel {
    hostname: string;
    status: string;
    sslStatus?: string | null;
    lastError?: string | null;
    checkedAt?: string | null;
    verifiedAt?: string | null;
    txtName: string;
    txtValue: string;
    recordName: string;
    apex: boolean;
}
export declare class StoreDomainInfoModel {
    enabled: boolean;
    subdomainUrl?: string | null;
    cnameTarget?: string | null;
    homeUrl?: string | null;
    domain?: StoreDomainModel | null;
}
export declare class ConnectStoreDomainInput {
    storeId?: string;
    hostname: string;
    merchantId?: string;
}
export declare class StoreProtectionInput {
    storeId?: string;
    merchantId?: string;
    landingMode: boolean;
    allowedCountries: string[];
}
export declare class StorefrontAccessModel {
    countries: string[];
}
