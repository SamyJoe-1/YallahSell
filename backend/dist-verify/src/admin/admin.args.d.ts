import { type ShopifyFormat } from './shopify-export';
export declare enum DatePreset {
    today = "today",
    yesterday = "yesterday",
    this_week = "this_week",
    this_month = "this_month",
    this_year = "this_year",
    custom_date = "custom_date",
    custom = "custom",
    all = "all"
}
export declare enum SortDir {
    asc = "asc",
    desc = "desc"
}
export declare const MAX_PER_PAGE = 200;
export declare const MAX_PAGE = 10000;
export declare const DEFAULT_PER_PAGE = 25;
export declare class AdminListArgs {
    page: number;
    perPage: number;
    search?: string;
    sort?: string;
    dir: SortDir;
    datePreset: DatePreset;
    dateFrom?: string;
    dateTo?: string;
    ids?: string[];
}
export declare class AdminExportArgs extends AdminListArgs {
    kind: string;
    format?: ShopifyFormat;
    categoryId?: number;
    categoryIds?: number[];
    availability?: boolean;
    inStock?: boolean;
    merchantId?: string;
    saleType?: string;
    traderIds?: number[];
    countryCode?: string;
    roleKeys?: string[];
    verified?: boolean;
    active?: boolean;
    toCountryCode?: string;
    scope?: string;
    group?: string;
    status?: string;
    service?: string;
    hasAccount?: boolean;
    txnStatus?: string;
    txnKind?: string;
    docType?: string;
    orderRef?: string;
    category?: string;
    currencyCode?: string;
    minAmount?: string;
    maxAmount?: string;
    orderIds?: string[];
    countryIds?: number[];
    userId?: string;
}
export declare class AdminUsersArgs extends AdminListArgs {
    roleKeys?: string[];
    status?: string;
    active?: boolean;
    countryCode?: string;
    verified?: boolean;
    referredBy?: string;
    agencyId?: string;
    accountManagerId?: string;
}
export declare class AdminProductsArgs extends AdminListArgs {
    agencyMerchantIds?: string[];
    savedByMerchantId?: string;
    categoryId?: number;
    categoryIds?: number[];
    countryCode?: string;
    availability?: boolean;
    status?: string;
    inStock?: boolean;
    merchantId?: string;
    saleType?: string;
    traderIds?: number[];
}
export declare class AdminCountriesArgs extends AdminListArgs {
    active?: boolean;
}
export declare class AdminCitiesArgs extends AdminListArgs {
    active?: boolean;
    countryId?: number;
}
export declare class AdminAreasArgs extends AdminListArgs {
    active?: boolean;
    cityId?: string;
    countryId?: number;
}
export declare class AdminTradersArgs extends AdminListArgs {
    active?: boolean;
}
export declare class AdminLanesArgs extends AdminListArgs {
    toCountryCode?: string;
    active?: boolean;
}
export declare class AdminRolesArgs extends AdminListArgs {
    scope?: string;
}
export declare class AdminPermissionsArgs extends AdminListArgs {
    group?: string;
}
export declare class UpdateCountryCurrencyInput {
    id: number;
    currencyCode: string;
    currencySymbol?: string;
    exchangeRate: string;
}
export declare class UpdateCountryFeesInput {
    id: number;
    deliveryFee?: string;
    rtoFee?: string;
    callcenterFee?: string;
}
export declare class UpsertLaneInput {
    fromCountryId: number;
    toCountryId: number;
    dispatchMinDays: number;
    dispatchMaxDays: number;
    deliveryMinDays: number;
    deliveryMaxDays: number;
    active: boolean;
}
export declare class SetUserRolesInput {
    userId: string;
    roleIds: string[];
    primaryRoleId?: string;
}
export declare class AssignAccountManagerInput {
    userIds: string[];
    managerId?: string | null;
}
export declare class TraderInput {
    id?: number;
    name: string;
    code: string;
    active: boolean;
}
export declare class CountryInput {
    id?: number;
    nameAr: string;
    nameEn: string;
    nameRu: string;
    code: string;
    flagSvg: string;
    image?: string;
    active: boolean;
    sortOrder: number;
}
export declare class CityInput {
    id?: string;
    countryId: number;
    nameEn: string;
    nameAr: string;
    active: boolean;
    sortOrder: number;
}
export declare class AreaInput {
    id?: string;
    cityId: string;
    nameEn: string;
    nameAr: string;
    active: boolean;
    sortOrder: number;
}
export declare class CategoryInput {
    id?: number;
    nameAr: string;
    nameEn: string;
    nameRu: string;
    slug?: string;
    descriptionAr?: string;
    descriptionEn?: string;
    descriptionRu?: string;
    image?: string;
    icon?: string;
    active: boolean;
    sortOrder: number;
}
export declare class CollectionInput {
    id?: number;
    nameAr: string;
    nameEn: string;
    nameRu: string;
    slug?: string;
    image?: string;
    active: boolean;
    sortOrder: number;
}
export declare class BannerInput {
    id?: number;
    altAr?: string;
    altEn?: string;
    altRu?: string;
    imageAr?: string;
    imageEn?: string;
    imageRu?: string;
    imageMobileAr?: string;
    imageMobileEn?: string;
    imageMobileRu?: string;
    href?: string;
    isExternal: boolean;
    active: boolean;
    sortOrder: number;
    startsAt?: string;
    endsAt?: string;
}
export declare class LaneInput {
    id?: number;
    fromCountryId: number;
    toCountryId: number;
    dispatchMinDays: number;
    dispatchMaxDays: number;
    deliveryMinDays: number;
    deliveryMaxDays: number;
    active: boolean;
}
export declare class RoleInput {
    id?: string;
    name: string;
    key: string;
    scope: string;
    description?: string;
    permissionIds?: string[];
}
export declare class PermissionInput {
    id?: string;
    key: string;
    group: string;
    description?: string;
}
export declare class UserInput {
    id?: string;
    firstName: string;
    lastName: string;
    username?: string;
    email: string;
    phone?: string;
    phoneDialCode?: string;
    countryCode?: string;
    status: string;
    twoFactorEmail: boolean;
    primaryRoleId?: string;
    roleIds?: string[];
}
export declare class ArchiveInput {
    entity: string;
    id: string;
}
export declare class ArchiveManyInput {
    entity: string;
    ids: string[];
}
export declare class AdminArchiveArgs extends AdminListArgs {
    entity?: string;
    restored?: boolean;
    state?: string;
}
export declare class AdminActivityArgs extends AdminListArgs {
    section?: string;
    action?: string;
    actor?: string;
}
export declare class AdminContentArgs extends AdminListArgs {
    active?: boolean;
}
export declare class AdminServiceRequestsArgs extends AdminListArgs {
    status?: string;
    service?: string;
    countryCode?: string;
    hasAccount?: boolean;
}
export declare class ServiceRequestUpdateInput {
    id: string;
    status?: string;
    note?: string;
}
export declare class ProductTransitionInput {
    productId: number;
    to: string;
    note?: string;
}
export declare class ProductSkuInput {
    id?: string;
    code?: string;
    saleType: string;
    merchantId?: string;
    varietyKey: string;
    traderPrice?: string;
    stock: number;
    virtualStock: number;
    shippingLaneId?: number;
    active: boolean;
    traderId?: number;
}
export declare class ProductOfferInput {
    id?: number;
    countryId: number;
    shipsFromCountryId: number;
    defaultTraderPrice?: string;
    compareAtPrice?: string;
    deliveryFeeOverride?: string;
    rtoFeeOverride?: string;
    callcenterFeeOverride?: string;
    markupMinBp?: number;
    markupMaxBp?: number;
    active: boolean;
    sortOrder: number;
    skus: ProductSkuInput[];
}
export declare class ProductInput {
    id?: number;
    merchantId?: string;
    updatedAt?: string;
    titleAr: string;
    titleEn: string;
    titleRu: string;
    slug?: string;
    descriptionAr?: string;
    descriptionEn?: string;
    descriptionRu?: string;
    details?: string;
    varieties?: string;
    keywords?: string;
    categoryId?: number;
    thumbnail?: string;
    images: string[];
    video?: string;
    badge?: string;
    code?: string;
    availability: boolean;
    isDropshipping: boolean;
    isWholesale: boolean;
    sortOrder: number;
    offers: ProductOfferInput[];
    traderIds?: number[];
}
export declare class ProductContentInput {
    id: number;
    updatedAt?: string;
    titleAr: string;
    titleEn: string;
    titleRu: string;
    slug?: string;
    descriptionAr?: string;
    descriptionEn?: string;
    descriptionRu?: string;
    categoryId?: number;
    badge?: string;
    thumbnail?: string;
    images: string[];
    video?: string;
    keywords?: string;
    isDropshipping: boolean;
    isWholesale: boolean;
    showPrice: boolean;
    showRequest: boolean;
    traderIds?: number[];
}
export declare class ProductMarketSkuInput {
    id?: string;
    code?: string;
    saleType: string;
    merchantId?: string;
    varietyKey: string;
    traderPrice?: string;
    shippingLaneId?: number;
    active: boolean;
    stock?: number;
    virtualStock?: number;
    expiresAt?: Date | null;
    traderId?: number;
}
export declare class ProductMarketOfferInput {
    id?: number;
    countryId: number;
    shipsFromCountryId: number;
    defaultTraderPrice?: string;
    compareAtPrice?: string;
    deliveryFeeOverride?: string;
    rtoFeeOverride?: string;
    callcenterFeeOverride?: string;
    markupMinBp?: number;
    markupMaxBp?: number;
    active: boolean;
    sortOrder: number;
    skus: ProductMarketSkuInput[];
}
export declare class ProductMarketsInput {
    id: number;
    updatedAt?: string;
    varieties?: string;
    isDropshipping: boolean;
    isWholesale: boolean;
    showPrice: boolean;
    showRequest: boolean;
    offers: ProductMarketOfferInput[];
}
export declare class SkuStockInput {
    skuId: string;
    stock: number;
    virtualStock: number;
    expectedStock: number;
    reason?: string;
    expiresAt?: Date | null;
}
export declare class AdminSetPasswordInput {
    userId: string;
    newPassword: string;
}
