import { PageInfoModel } from '../admin/admin.models';
import { MoneyModel, SkuSelectionModel, VarietyGroupModel } from '../catalog/catalog.models';
export declare enum LandingTemplateGql {
    card = "card",
    flyer = "flyer",
    editorial = "editorial",
    minimal = "minimal"
}
export declare enum LandingLocaleGql {
    ar = "ar",
    en = "en"
}
export declare enum LandingStatusGql {
    pending = "pending",
    approved = "approved",
    rejected = "rejected"
}
export declare enum LandingMarket {
    dropshipping = "dropshipping",
    wholesale = "wholesale"
}
export declare enum PixelPlatformGql {
    tiktok = "tiktok",
    meta = "meta",
    google_ads = "google_ads",
    ga4 = "ga4",
    snapchat = "snapchat",
    pinterest = "pinterest",
    linkedin = "linkedin"
}
export declare class LandingThemeModel {
    brand: string;
    brandDeep: string;
    brandTint: string;
    cta: string;
    ctaHover: string;
    brandDark: string;
    brandDeepDark: string;
    brandTintDark: string;
    ctaDark: string;
    ctaHoverDark: string;
}
export declare class LandingImageModel {
    url: string;
    alt: string;
    width: number;
    height: number;
    blurDataURL?: string | null;
}
export declare class LandingTrustItemModel {
    icon: string;
    title: string;
    sub: string;
}
export declare class LandingPaymentModel {
    value: string;
    title: string;
    sub: string;
    tag?: string | null;
}
export declare class LandingReviewItemModel {
    name: string;
    text: string;
}
export declare class LandingReviewsModel {
    score: string;
    count: string;
    items: LandingReviewItemModel[];
}
export declare class LandingDetailBlockModel {
    icon: string;
    title: string;
    html: string;
}
export declare class LandingEditorialTierModel {
    label: string;
    values: string[];
}
export declare class LandingEditorialFactModel {
    label: string;
    value: string;
}
export declare class LandingEditorialModel {
    eyebrow: string;
    story: string;
    tiers: LandingEditorialTierModel[];
    facts: LandingEditorialFactModel[];
}
export declare class LandingFlagsModel {
    rail: boolean;
    trust: boolean;
    urgency: boolean;
    reviews: boolean;
    details: boolean;
    stickyBar: boolean;
    tapToForm: boolean;
    formFirst: boolean;
}
export declare class LandingCopyModel {
    orderTitle?: string | null;
    orderPill?: string | null;
    urgencyLabel?: string | null;
    submit?: string | null;
    tapHint?: string | null;
    barCta?: string | null;
}
export declare class LandingPixelModel {
    platform: PixelPlatformGql;
    id: string;
    label?: string | null;
}
export declare class LandingOfferModel {
    qty: number;
    total: string;
    label?: string | null;
}
export declare class LandingStoreLinkModel {
    slug: string;
    name: string;
}
export declare class LandingSkuModel {
    id: string;
    code: string;
    varietyKey: string;
    selection: SkuSelectionModel[];
    price: MoneyModel;
    compareAtPrice?: MoneyModel | null;
    inStock: boolean;
    imageIndex?: number | null;
}
export declare class LandingPublicModel {
    id: string;
    slug: string;
    template: LandingTemplateGql;
    locale: LandingLocaleGql;
    merchantName: string;
    merchantMark: string;
    theme: LandingThemeModel;
    title: string;
    badge?: string | null;
    images: LandingImageModel[];
    varieties: VarietyGroupModel[];
    skus: LandingSkuModel[];
    trust: LandingTrustItemModel[];
    payments: LandingPaymentModel[];
    cities: string[];
    phoneCodes: string[];
    defaultPhoneCode: string;
    reviews?: LandingReviewsModel | null;
    details: LandingDetailBlockModel[];
    editorial?: LandingEditorialModel | null;
    footerHtml: string;
    offerEndsAt?: string | null;
    freeShipping: boolean;
    flags: LandingFlagsModel;
    copy?: LandingCopyModel | null;
    pixels: LandingPixelModel[];
    offers: LandingOfferModel[];
    whatsapp?: string | null;
    thankYouMessage?: string | null;
    store?: LandingStoreLinkModel | null;
}
export declare class LandingOrderInput {
    landingPageId: string;
    skuCode: string;
    quantity: number;
    fullName: string;
    phoneCode: string;
    phone: string;
    city: string;
    address: string;
    paymentMethod: string;
    idempotencyKey: string;
    captchaToken?: string;
    deviceId?: string;
    fingerprint?: string;
    utm?: LandingUtmInput[];
}
export declare class LandingUtmInput {
    key: string;
    value: string;
}
export declare class LandingLeadInput {
    landingPageId: string;
    sessionKey: string;
    fullName?: string;
    phoneCode: string;
    phone: string;
    city?: string;
    address?: string;
    skuCode?: string;
    quantity: number;
    deviceId?: string;
    utm?: LandingUtmInput[];
}
export declare class LandingOrderResultModel {
    id: string;
    duplicate: boolean;
}
export declare class LandingRowModel {
    id: string;
    slug: string;
    title: string;
    status: LandingStatusGql;
    template: LandingTemplateGql;
    locale: LandingLocaleGql;
    market: LandingMarket;
    productId: number;
    productTitle: string;
    productThumbnail?: string | null;
    countryId: number;
    countryName: string;
    countryCode: string;
    flagSvg?: string | null;
    merchantId?: string | null;
    merchantName?: string | null;
    priceFrom?: MoneyModel | null;
    ordersCount: number;
    lastOrderAt?: string | null;
    publishedAt?: string | null;
    rejectionReason?: string | null;
    publicUrl?: string | null;
    hasDraftPending: boolean;
    draftRejectionReason?: string | null;
    createdAt: string;
    updatedAt: string;
    views30d: number;
    leads30d: number;
    orders30d: number;
    revenue30d: string;
    openLeads: number;
    storeVisible: boolean;
}
export declare class LandingPageListModel {
    rows: LandingRowModel[];
    pageInfo: PageInfoModel;
}
export declare class LandingListArgs {
    page: number;
    perPage: number;
    search?: string;
    status?: LandingStatusGql;
    market?: LandingMarket;
    template?: LandingTemplateGql;
    countryId?: number;
    userId?: string;
}
export declare class LandingEditorSkuModel {
    skuId: string;
    code: string;
    varietyKey: string;
    varietyLabel: string;
    price: string;
    compareAtPrice?: string | null;
    imageIndex?: number | null;
    stock: number;
    inStock: boolean;
    suggestedMin?: string | null;
    suggestedMax?: string | null;
    floor?: string | null;
}
export declare class LandingDetailModel {
    row: LandingRowModel;
    draftSlug?: string | null;
    theme: LandingThemeModel;
    badge?: string | null;
    merchantName: string;
    merchantMark: string;
    images: LandingImageModel[];
    trust: LandingTrustItemModel[];
    payments: LandingPaymentModel[];
    details: LandingDetailBlockModel[];
    reviews?: LandingReviewsModel | null;
    editorial?: LandingEditorialModel | null;
    flags: LandingFlagsModel;
    copy?: LandingCopyModel | null;
    footerHtml: string;
    offerEndsAt?: string | null;
    freeShipping: boolean;
    pixels: LandingPixelModel[];
    feeProfileId?: number | null;
    currencyCode: string;
    currencySymbol?: string | null;
    skus: LandingEditorSkuModel[];
    varieties: VarietyGroupModel[];
    offers: LandingOfferModel[];
    whatsapp?: string | null;
    thankYouMessage?: string | null;
}
export declare class LandingThemeInput {
    brand: string;
    brandDeep: string;
    brandTint: string;
    cta: string;
    ctaHover: string;
    brandDark: string;
    brandDeepDark: string;
    brandTintDark: string;
    ctaDark: string;
    ctaHoverDark: string;
}
export declare class LandingImageInput {
    url: string;
    alt: string;
}
export declare class LandingTrustItemInput {
    icon: string;
    title: string;
    sub: string;
}
export declare class LandingPaymentInput {
    value: string;
    title: string;
    sub: string;
    tag?: string;
}
export declare class LandingReviewItemInput {
    name: string;
    text: string;
}
export declare class LandingReviewsInput {
    score: string;
    count: string;
    items: LandingReviewItemInput[];
}
export declare class LandingDetailBlockInput {
    icon: string;
    title: string;
    html: string;
}
export declare class LandingEditorialTierInput {
    label: string;
    values: string[];
}
export declare class LandingEditorialFactInput {
    label: string;
    value: string;
}
export declare class LandingEditorialInput {
    eyebrow: string;
    story: string;
    tiers: LandingEditorialTierInput[];
    facts: LandingEditorialFactInput[];
}
export declare class LandingFlagsInput {
    rail: boolean;
    trust: boolean;
    urgency: boolean;
    reviews: boolean;
    details: boolean;
    stickyBar: boolean;
    tapToForm: boolean;
    formFirst: boolean;
}
export declare class LandingCopyInput {
    orderTitle?: string;
    orderPill?: string;
    urgencyLabel?: string;
    submit?: string;
    tapHint?: string;
    barCta?: string;
}
export declare class LandingPixelInput {
    platform: PixelPlatformGql;
    id: string;
    label?: string;
}
export declare class LandingSkuPriceInput {
    skuId: string;
    price: string;
    compareAtPrice?: string;
    imageIndex?: number;
}
export declare class LandingOfferInput {
    qty: number;
    total: string;
    label?: string;
}
export declare class SaveLandingPageInput {
    id?: string;
    merchantId?: string;
    market: LandingMarket;
    productId: number;
    countryId: number;
    feeProfileId?: number;
    slug: string;
    template: LandingTemplateGql;
    locale: LandingLocaleGql;
    title: string;
    badge?: string;
    merchantName: string;
    merchantMark: string;
    theme: LandingThemeInput;
    images: LandingImageInput[];
    trust: LandingTrustItemInput[];
    payments: LandingPaymentInput[];
    details: LandingDetailBlockInput[];
    reviews?: LandingReviewsInput;
    editorial?: LandingEditorialInput;
    flags: LandingFlagsInput;
    copy?: LandingCopyInput;
    footerHtml?: string;
    offerEndsAt?: string;
    freeShipping: boolean;
    offers?: LandingOfferInput[];
    whatsapp?: string;
    thankYouMessage?: string;
    pixels: LandingPixelInput[];
    skus: LandingSkuPriceInput[];
    publish: boolean;
}
export declare class LandingPickerOptionModel {
    id: number;
    name: string;
}
export declare class LandingPickerFiltersModel {
    countries: LandingPickerOptionModel[];
    categories: LandingPickerOptionModel[];
}
export declare class LandingProductCardModel {
    id: number;
    slug: string;
    title: string;
    thumbnail?: string | null;
    badge?: string | null;
    countryId: number;
    countryCode: string;
    countryName: string;
    flagSvg?: string | null;
    skuCount: number;
    inStock: boolean;
    traderPrice?: MoneyModel | null;
    suggestedPrice?: MoneyModel | null;
    commission?: MoneyModel | null;
    priceOnRequest: boolean;
    hasMore: boolean;
}
export declare class LandingProductSearchArgs {
    search?: string;
    countryId?: number;
    categoryId?: number;
    market: LandingMarket;
    page?: number;
    merchantId?: string;
}
export declare class LandingSeedArgs {
    productId: number;
    countryId: number;
    market: LandingMarket;
    locale: LandingLocaleGql;
    template: LandingTemplateGql;
    merchantId?: string;
}
export declare class LandingSeedModel {
    slug: string;
    title: string;
    badge?: string | null;
    merchantName: string;
    merchantMark: string;
    theme: LandingThemeModel;
    images: LandingImageModel[];
    trust: LandingTrustItemModel[];
    payments: LandingPaymentModel[];
    details: LandingDetailBlockModel[];
    editorial?: LandingEditorialModel | null;
    flags: LandingFlagsModel;
    footerHtml: string;
    freeShipping: boolean;
    currencyCode: string;
    currencySymbol?: string | null;
    feeProfileId?: number | null;
    skus: LandingEditorSkuModel[];
    varieties: VarietyGroupModel[];
    countries: LandingCountryOptionModel[];
}
export declare class LandingCountryOptionModel {
    id: number;
    name: string;
    code: string;
    flagSvg?: string | null;
    currencyCode: string;
}
export declare class ReviewLandingPageInput {
    id: string;
    status: LandingStatusGql;
    reason?: string;
}
export declare enum LandingLeadStatusGql {
    open = "open",
    converted = "converted",
    dismissed = "dismissed"
}
export declare class LandingLeadModel {
    id: string;
    landingPageId: string;
    pageTitle: string;
    pageSlug: string;
    fullName?: string | null;
    phone: string;
    city?: string | null;
    address?: string | null;
    quantity: number;
    varietyCode?: string | null;
    status: LandingLeadStatusGql;
    orderId?: string | null;
    merchantName?: string | null;
    createdAt: string;
    updatedAt: string;
}
export declare class LandingLeadListModel {
    rows: LandingLeadModel[];
    pageInfo: PageInfoModel;
}
export declare class LandingLeadArgs {
    page: number;
    perPage: number;
    status?: LandingLeadStatusGql;
    landingPageId?: string;
    merchantId?: string;
}
export declare class LandingLeadConvertModel {
    orderId: string;
}
