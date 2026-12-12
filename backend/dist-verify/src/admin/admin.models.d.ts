export declare class PageInfoModel {
    page: number;
    perPage: number;
    total: number;
    totalPages: number;
    from: number;
    to: number;
    clamped: boolean;
}
export declare class RoleChipModel {
    id: string;
    key: string;
    name: string;
    scope: string;
}
export declare class RoleOptionModel {
    id: string;
    key: string;
    name: string;
    scope: string;
    permissionIds: string[];
}
export declare class AdminUserRowModel {
    id: string;
    username: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    avatar?: string;
    countryCode?: string;
    status: string;
    active: boolean;
    emailVerified: boolean;
    phoneVerified: boolean;
    twoFactorEmail: boolean;
    roles: RoleChipModel[];
    overrideCount: number;
    storeName?: string;
    accountManagerId?: string;
    accountManagerLabel?: string;
    createdAt: string;
    updatedAt: string;
}
export declare class AdminMerchantStatsModel {
    merchantId: string;
    orders48h: number;
    orders30d: number;
    confirmDenom: number;
    confirmed: number;
    cancelled: number;
    shipDenom: number;
    delivered: number;
    returned: number;
}
export declare class AccountManagerOptionModel {
    id: string;
    label: string;
}
export declare class AdminUserPageModel {
    rows: AdminUserRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminTraderRowModel {
    id: number;
    name: string;
    code: string;
    active: boolean;
    createdAt: string;
    updatedAt: string;
}
export declare class AdminTraderPageModel {
    rows: AdminTraderRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminTraderOptionModel {
    id: number;
    name: string;
    code: string;
}
export declare class AdminProductMarketModel {
    code: string;
    name: string;
    flagSvg?: string;
}
export declare class AdminProductRowModel {
    id: string;
    slug: string;
    title: string;
    titleAr?: string;
    thumbnail?: string;
    categoryName?: string;
    isDropshipping: boolean;
    isWholesale: boolean;
    availability: boolean;
    status: string;
    countryCodes: string[];
    markets: AdminProductMarketModel[];
    traders: AdminTraderOptionModel[];
    skuCount: number;
    availableUnits: number;
    fromPrice?: string;
    currencyCode?: string;
    currencySymbol?: string;
    servicesUnits?: number;
    servicesPrice?: string;
    servicesCurrencySymbol?: string;
    createdAt: string;
    updatedAt: string;
    createdById?: string;
    createdByLabel?: string;
    source?: string;
    perishable?: boolean;
}
export declare class AdminProductPageModel {
    rows: AdminProductRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminServiceRequestRowModel {
    id: string;
    name: string;
    phone: string;
    email?: string;
    wantsLogistics: boolean;
    wantsCallcenter: boolean;
    note?: string;
    status: string;
    source: string;
    locale: string;
    productId?: string;
    productTitle?: string;
    productSlug?: string;
    countryCode?: string;
    countryName?: string;
    userId?: string;
    userLabel?: string;
    createdAt: string;
    updatedAt: string;
}
export declare class AdminServiceRequestPageModel {
    rows: AdminServiceRequestRowModel[];
    pageInfo: PageInfoModel;
}
export declare class ExchangeRateHistoryRowModel {
    id: string;
    countryId: number;
    countryName: string;
    countryCode: string;
    currencyCode: string;
    oldRate: string;
    newRate: string;
    source: string;
    provider?: string;
    changedByName?: string;
    changedAt: string;
}
export declare class ExchangeRateSyncResultModel {
    ok: boolean;
    provider?: string;
    updated: number;
    unchanged: number;
    notes: string[];
    message: string;
}
export declare class AdminCountryRowModel {
    id: string;
    rateUpdatedAt?: string;
    code: string;
    name: string;
    nameAr?: string;
    flagSvg?: string;
    image?: string;
    sortOrder: number;
    currencyCode: string;
    currencySymbol?: string;
    exchangeRate: string;
    usdPerUnit: string;
    active: boolean;
    productsCount: number;
    inboundLanes: number;
    citiesCount: number;
    areasCount: number;
    fulfillmentFee?: string;
    deliveryFee?: string;
    rtoFee?: string;
    callcenterFee?: string;
}
export declare class AdminCountryDetailModel {
    id: string;
    nameAr: string;
    nameEn: string;
    nameRu: string;
    code: string;
    flagSvg?: string;
    image?: string;
    active: boolean;
    sortOrder: number;
    currencyCode: string;
    currencySymbol?: string;
    exchangeRate: string;
    deliveryFee?: string;
    rtoFee?: string;
    callcenterFee?: string;
}
export declare class AdminCountryPageModel {
    rows: AdminCountryRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminCityRowModel {
    id: string;
    nameEn: string;
    nameAr: string;
    countryId: number;
    countryName: string;
    countryCode: string;
    flagSvg?: string;
    active: boolean;
    sortOrder: number;
    areasCount: number;
}
export declare class AdminCityPageModel {
    rows: AdminCityRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminAreaRowModel {
    id: string;
    nameEn: string;
    nameAr: string;
    cityId: string;
    cityName: string;
    countryId: number;
    countryName: string;
    active: boolean;
    sortOrder: number;
}
export declare class AdminAreaPageModel {
    rows: AdminAreaRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminLaneOriginModel {
    id: string;
    fromCountryId: number;
    code: string;
    name: string;
    flagSvg?: string;
    dispatchDays: string;
    deliveryDays: string;
    dispatchMinDays: number;
    dispatchMaxDays: number;
    deliveryMinDays: number;
    deliveryMaxDays: number;
    active: boolean;
    domestic: boolean;
    skuCount: number;
}
export declare class AdminLaneRowModel {
    countryId: string;
    countryCode: string;
    countryName: string;
    flagSvg?: string;
    origins: AdminLaneOriginModel[];
    originCount: number;
    unreachable: boolean;
    domesticMissing: boolean;
}
export declare class AdminLanePageModel {
    rows: AdminLaneRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminRoleRowModel {
    id: string;
    key: string;
    name: string;
    scope: string;
    description?: string;
    isSystem: boolean;
    userCount: number;
    permissionCount: number;
    permissionGroups: string[];
    permissionIds: string[];
    createdAt: string;
}
export declare class AdminRolePageModel {
    rows: AdminRoleRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminPermissionRowModel {
    id: string;
    key: string;
    group: string;
    description?: string;
    roleCount: number;
    allowCount: number;
    denyCount: number;
    orphaned: boolean;
    createdAt: string;
}
export declare class AdminPermissionPageModel {
    rows: AdminPermissionRowModel[];
    pageInfo: PageInfoModel;
}
export declare class ExportJobModel {
    id: string;
    status: string;
    percent: number;
    rowsDone: number;
    rowsTotal: number;
    filename?: string;
    downloadUrl?: string;
    error?: string;
    windowLabel?: string;
}
export declare class StepCountModel {
    table: string;
    label: string;
    count: number;
}
export declare class DeletePreviewModel {
    entity: string;
    id: string;
    label?: string | null;
    steps: StepCountModel[];
    total: number;
    blocked?: string | null;
}
export declare class ArchiveResultModel {
    batchId: string;
    total: number;
    drift: string[];
}
export declare class ArchiveBatchModel {
    id: string;
    rootType: string;
    rootId: string;
    rootLabel?: string | null;
    steps: StepCountModel[];
    totalRows: number;
    actorName?: string | null;
    createdAt: string;
    restoredAt?: string | null;
    purgedAt?: string | null;
    purgedRows: number;
}
export declare class PurgeBlockerModel {
    message: string;
    table: string;
    column: string;
    count: number;
}
export declare class PurgePreviewModel {
    batchId: string;
    rootLabel?: string | null;
    rootType: string;
    steps: StepCountModel[];
    total: number;
    collateral: StepCountModel[];
    blockers: PurgeBlockerModel[];
}
export declare class AdminArchivePageModel {
    rows: ArchiveBatchModel[];
    pageInfo: PageInfoModel;
}
export declare class BulkArchiveOpResultModel {
    batchId: string;
    ok: boolean;
    total: number;
    drift: string[];
    error?: string | null;
}
export declare class BulkArchiveOpSummaryModel {
    results: BulkArchiveOpResultModel[];
    ok: number;
    failed: number;
    totalRows: number;
}
export declare class AdminCategoryRowModel {
    id: string;
    nameAr: string;
    nameEn: string;
    nameRu: string;
    slug: string;
    image?: string | null;
    icon?: string | null;
    active: boolean;
    sortOrder: number;
    productsCount: number;
}
export declare class AdminCategoryPageModel {
    rows: AdminCategoryRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminCollectionRowModel {
    id: string;
    nameAr: string;
    nameEn: string;
    nameRu: string;
    slug: string;
    image?: string | null;
    active: boolean;
    sortOrder: number;
    productsCount: number;
}
export declare class AdminCollectionPageModel {
    rows: AdminCollectionRowModel[];
    pageInfo: PageInfoModel;
}
export declare class AdminBannerRowModel {
    id: string;
    altAr?: string | null;
    altEn?: string | null;
    altRu?: string | null;
    imageAr?: string | null;
    imageEn?: string | null;
    imageRu?: string | null;
    imageMobileAr?: string | null;
    imageMobileEn?: string | null;
    imageMobileRu?: string | null;
    href?: string | null;
    isExternal: boolean;
    active: boolean;
    sortOrder: number;
    startsAt?: string | null;
    endsAt?: string | null;
    live: boolean;
}
export declare class AdminBannerPageModel {
    rows: AdminBannerRowModel[];
    pageInfo: PageInfoModel;
}
export declare class ProductTransitionModel {
    to: string;
    label: string;
    kind: string;
}
export declare class ProductStatusModel {
    status: string;
    label: string;
    transitions: ProductTransitionModel[];
}
export declare class AdminProductSkuModel {
    id: string;
    code: string;
    varietyKey: string;
    traderPrice?: string;
    stock: number;
    virtualStock: number;
    shippingLaneId?: number;
    active: boolean;
    ownerSellerId?: string;
    saleType: string;
    merchantId?: string;
    merchantName?: string;
    traderId?: number;
}
export declare class AdminProductOfferModel {
    id?: number;
    countryId: number;
    countryCode: string;
    currencyCode: string;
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
    skus: AdminProductSkuModel[];
}
export declare class AdminProductFormModel {
    id: number;
    titleAr: string;
    titleEn: string;
    titleRu: string;
    slug: string;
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
    price?: string;
    compareAtPrice?: string;
    availability: boolean;
    isDropshipping: boolean;
    isWholesale: boolean;
    showPrice: boolean;
    showRequest: boolean;
    sortOrder: number;
    status: string;
    statusLabel: string;
    updatedAt: string;
    offers: AdminProductOfferModel[];
    traderIds: number[];
}
export declare class AdminMerchantOptionModel {
    id: string;
    label: string;
    username?: string;
}
export declare class AdminOptionModel {
    id: number;
    label: string;
}
export declare class AdminActivityActorModel {
    id: string;
    label: string;
}
export declare class AdminCountryOptionModel {
    id: number;
    code: string;
    name: string;
    currencyCode: string;
    currencySymbol?: string;
}
export declare class AdminLaneOptionModel {
    id: number;
    fromCountryId: number;
    toCountryId: number;
    label: string;
}
export declare class AdminProductHeaderModel {
    id: number;
    titleEn: string;
    titleAr: string;
    slug: string;
    thumbnail?: string;
    categoryName?: string;
    status: string;
    statusLabel: string;
    availability: boolean;
    isDropshipping: boolean;
    isWholesale: boolean;
    marketCount: number;
    skuCount: number;
    totalStock: number;
    fromPrice?: string;
    currencyCode?: string;
    currencySymbol?: string;
    createdAt: string;
    updatedAt: string;
    perishable?: boolean;
}
export declare class AdminStockSkuModel {
    id: string;
    code: string;
    varietyKey: string;
    varietyJson?: string;
    countryId: number;
    countryCode: string;
    stock: number;
    virtualStock: number;
    expiredStock: number;
    onRequest: boolean;
    active: boolean;
    ownerSellerId?: string;
    saleType: string;
    merchantId?: string;
    merchantName?: string;
    updatedAt: string;
}
export declare class AdminStockMovementModel {
    id: string;
    delta: number;
    balance: number;
    kind: string;
    summary: string;
    actorLabel?: string;
    at: string;
    prototype: boolean;
    skuId: string;
    skuCode: string;
    saleType: string;
    merchantName?: string;
}
export declare class AdminSkuStockDetailModel {
    sku: AdminStockSkuModel;
    movements: AdminStockMovementModel[];
    hasMore: boolean;
}
export declare class AdminProductStockMovementsModel {
    movements: AdminStockMovementModel[];
    hasMore: boolean;
}
export declare class AdminProductFormDataModel {
    product?: AdminProductFormModel;
    categories: AdminOptionModel[];
    countries: AdminCountryOptionModel[];
    lanes: AdminLaneOptionModel[];
    merchants: AdminMerchantOptionModel[];
    traders: AdminTraderOptionModel[];
}
export declare class ActivityLogRowModel {
    id: string;
    eventId: string;
    occurredAt: string;
    actorId?: string | null;
    actorLabel?: string | null;
    action: string;
    section: string;
    entityId?: string | null;
    entityLabel?: string | null;
    summary?: string | null;
    diff?: string | null;
    ip?: string | null;
    requestId?: string | null;
}
export declare class AdminActivityPageModel {
    rows: ActivityLogRowModel[];
    pageInfo: PageInfoModel;
}
