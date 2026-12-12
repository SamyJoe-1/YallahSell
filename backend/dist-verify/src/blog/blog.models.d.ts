export declare enum BlogPostStatusEnum {
    draft = "draft",
    scheduled = "scheduled",
    published = "published",
    archived = "archived"
}
export declare enum BlogAdProviderEnum {
    off = "off",
    adsense = "adsense",
    direct = "direct"
}
export declare class BlogAlternateModel {
    locale: string;
    slug: string;
}
export declare class BlogCategoryModel {
    id: number;
    slug: string;
    name: string;
    description: string | null;
    postsCount: number;
}
export declare class BlogPostCardModel {
    id: string;
    locale: string;
    slug: string;
    title: string;
    excerpt: string;
    coverUrl: string | null;
    coverWidth: number | null;
    coverHeight: number | null;
    coverAlt: string | null;
    categorySlug: string | null;
    categoryName: string | null;
    authorName: string;
    publishedAt: Date;
    updatedAt: Date;
    readingMinutes: number;
    featured: boolean;
    alternates: BlogAlternateModel[];
}
export declare class BlogFeedModel {
    items: BlogPostCardModel[];
    nextCursor: string | null;
}
export declare class BlogTocEntryModel {
    id: string;
    text: string;
    level: number;
}
export declare class BlogFaqModel {
    q: string;
    a: string;
}
export declare class BlogPostModel extends BlogPostCardModel {
    contentHtml: string;
    metaTitle: string | null;
    metaDescription: string | null;
    toc: BlogTocEntryModel[];
    faq: BlogFaqModel[];
    wordCount: number;
    related: BlogPostCardModel[];
}
export declare class BlogPostResultModel {
    post: BlogPostModel | null;
    redirectSlug: string | null;
}
export declare class BlogCreativePublicModel {
    id: number;
    imageUrl: string;
    mobileImageUrl: string | null;
    linkUrl: string;
    alt: string;
    weight: number;
}
export declare class BlogAdSlotPublicModel {
    key: string;
    provider: BlogAdProviderEnum;
    adsenseSlotId: string | null;
    creatives: BlogCreativePublicModel[];
}
export declare class BlogAdConfigModel {
    adsenseClient: string | null;
    slots: BlogAdSlotPublicModel[];
}
export declare class BlogSitemapEntryModel {
    locale: string;
    slug: string;
    updatedAt: Date;
    alternates: BlogAlternateModel[];
}
export declare class BlogSitemapPageModel {
    entries: BlogSitemapEntryModel[];
    pages: number;
}
export declare class BlogAdminCategoryModel {
    id: number;
    slug: string;
    nameEn: string;
    nameAr: string;
    descriptionEn: string | null;
    descriptionAr: string | null;
    sortOrder: number;
    postsCount: number;
}
export declare class BlogAdminPostRowModel {
    id: string;
    status: BlogPostStatusEnum;
    featured: boolean;
    categoryName: string | null;
    titleEn: string | null;
    titleAr: string | null;
    slugEn: string | null;
    slugAr: string | null;
    coverUrl: string | null;
    authorName: string;
    publishedAt: Date | null;
    updatedAt: Date;
    viewsTotal: number;
}
export declare class BlogAdminPostListModel {
    items: BlogAdminPostRowModel[];
    nextCursor: string | null;
    total: number;
}
export declare class BlogAdminTranslationModel {
    locale: string;
    slug: string;
    title: string;
    excerpt: string;
    metaTitle: string | null;
    metaDescription: string | null;
    coverAlt: string | null;
    contentJson: string;
}
export declare class BlogAdminPostModel {
    id: string;
    status: BlogPostStatusEnum;
    featured: boolean;
    categoryId: number | null;
    coverUrl: string | null;
    coverWidth: number | null;
    coverHeight: number | null;
    publishedAt: Date | null;
    version: number;
    authorName: string;
    translations: BlogAdminTranslationModel[];
}
export declare class BlogAdminCreativeModel {
    id: number;
    slotKey: string;
    name: string;
    imageUrl: string;
    mobileImageUrl: string | null;
    linkUrl: string;
    alt: string;
    weight: number;
    startsAt: Date | null;
    endsAt: Date | null;
    active: boolean;
}
export declare class BlogAdminSlotModel {
    key: string;
    provider: BlogAdProviderEnum;
    adsenseSlotId: string | null;
    creatives: BlogAdminCreativeModel[];
}
export declare class BlogTranslationInput {
    locale: string;
    slug: string;
    title: string;
    excerpt: string;
    metaTitle?: string | null;
    metaDescription?: string | null;
    coverAlt?: string | null;
    contentJson: string;
}
export declare class BlogPostSaveInput {
    id?: string | null;
    version?: number | null;
    categoryId?: number | null;
    featured: boolean;
    coverUrl?: string | null;
    coverWidth?: number | null;
    coverHeight?: number | null;
    translations: BlogTranslationInput[];
    idempotencyKey?: string | null;
}
export declare class BlogPostStatusInput {
    id: string;
    version: number;
    status: BlogPostStatusEnum;
    publishedAt?: Date | null;
}
export declare class BlogCategoryInput {
    id?: number | null;
    slug: string;
    nameEn: string;
    nameAr: string;
    descriptionEn?: string | null;
    descriptionAr?: string | null;
    sortOrder: number;
}
export declare class BlogAdSlotInput {
    slotKey: string;
    provider: BlogAdProviderEnum;
    adsenseSlotId?: string | null;
}
export declare class BlogAdCreativeInput {
    id?: number | null;
    slotKey: string;
    name: string;
    imageUrl: string;
    mobileImageUrl?: string | null;
    linkUrl: string;
    alt: string;
    weight: number;
    startsAt?: Date | null;
    endsAt?: Date | null;
    active: boolean;
}
export declare class BlogTotalsModel {
    views: number;
    uniques: number;
    sessions: number;
    bounceRate: number;
    readRate: number;
    avgReadSeconds: number;
    pagesPerSession: number;
    adblockRate: number;
}
export declare class BlogSeriesPointModel {
    day: string;
    views: number;
    uniques: number;
}
export declare class BlogTopPostModel {
    postId: string;
    title: string;
    locale: string;
    slug: string;
    views: number;
    uniques: number;
    readRate: number;
    avgReadSeconds: number;
}
export declare class BlogDimRowModel {
    value: string;
    views: number;
}
export declare class BlogAdStatModel {
    slotKey: string;
    label: string;
    impressions: number;
    clicks: number;
    ctr: number;
}
export declare class BlogDepthModel {
    d25: number;
    d50: number;
    d75: number;
    d100: number;
}
export declare class BlogAnalyticsModel {
    from: string;
    to: string;
    totals: BlogTotalsModel;
    previous: BlogTotalsModel;
    series: BlogSeriesPointModel[];
    topPosts: BlogTopPostModel[];
    sources: BlogDimRowModel[];
    referrers: BlogDimRowModel[];
    searchEngines: BlogDimRowModel[];
    aiAssistants: BlogDimRowModel[];
    countries: BlogDimRowModel[];
    devices: BlogDimRowModel[];
    browsers: BlogDimRowModel[];
    locales: BlogDimRowModel[];
    depth: BlogDepthModel;
    ads: BlogAdStatModel[];
    publishedPosts: number;
    liveViews30m: number;
}
