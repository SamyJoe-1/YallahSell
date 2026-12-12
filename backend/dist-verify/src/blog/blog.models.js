"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BlogAnalyticsModel = exports.BlogDepthModel = exports.BlogAdStatModel = exports.BlogDimRowModel = exports.BlogTopPostModel = exports.BlogSeriesPointModel = exports.BlogTotalsModel = exports.BlogAdCreativeInput = exports.BlogAdSlotInput = exports.BlogCategoryInput = exports.BlogPostStatusInput = exports.BlogPostSaveInput = exports.BlogTranslationInput = exports.BlogAdminSlotModel = exports.BlogAdminCreativeModel = exports.BlogAdminPostModel = exports.BlogAdminTranslationModel = exports.BlogAdminPostListModel = exports.BlogAdminPostRowModel = exports.BlogAdminCategoryModel = exports.BlogSitemapPageModel = exports.BlogSitemapEntryModel = exports.BlogAdConfigModel = exports.BlogAdSlotPublicModel = exports.BlogCreativePublicModel = exports.BlogPostResultModel = exports.BlogPostModel = exports.BlogFaqModel = exports.BlogTocEntryModel = exports.BlogFeedModel = exports.BlogPostCardModel = exports.BlogCategoryModel = exports.BlogAlternateModel = exports.BlogAdProviderEnum = exports.BlogPostStatusEnum = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const blog_constants_1 = require("./blog.constants");
var BlogPostStatusEnum;
(function (BlogPostStatusEnum) {
    BlogPostStatusEnum["draft"] = "draft";
    BlogPostStatusEnum["scheduled"] = "scheduled";
    BlogPostStatusEnum["published"] = "published";
    BlogPostStatusEnum["archived"] = "archived";
})(BlogPostStatusEnum || (exports.BlogPostStatusEnum = BlogPostStatusEnum = {}));
(0, graphql_1.registerEnumType)(BlogPostStatusEnum, { name: 'BlogPostStatus' });
var BlogAdProviderEnum;
(function (BlogAdProviderEnum) {
    BlogAdProviderEnum["off"] = "off";
    BlogAdProviderEnum["adsense"] = "adsense";
    BlogAdProviderEnum["direct"] = "direct";
})(BlogAdProviderEnum || (exports.BlogAdProviderEnum = BlogAdProviderEnum = {}));
(0, graphql_1.registerEnumType)(BlogAdProviderEnum, { name: 'BlogAdProvider' });
let BlogAlternateModel = class BlogAlternateModel {
    locale;
    slug;
};
exports.BlogAlternateModel = BlogAlternateModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAlternateModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAlternateModel.prototype, "slug", void 0);
exports.BlogAlternateModel = BlogAlternateModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAlternateModel);
let BlogCategoryModel = class BlogCategoryModel {
    id;
    slug;
    name;
    description;
    postsCount;
};
exports.BlogCategoryModel = BlogCategoryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogCategoryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogCategoryModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogCategoryModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogCategoryModel.prototype, "description", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogCategoryModel.prototype, "postsCount", void 0);
exports.BlogCategoryModel = BlogCategoryModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogCategoryModel);
let BlogPostCardModel = class BlogPostCardModel {
    id;
    locale;
    slug;
    title;
    excerpt;
    coverUrl;
    coverWidth;
    coverHeight;
    coverAlt;
    categorySlug;
    categoryName;
    authorName;
    publishedAt;
    updatedAt;
    readingMinutes;
    featured;
    alternates;
};
exports.BlogPostCardModel = BlogPostCardModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], BlogPostCardModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogPostCardModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogPostCardModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogPostCardModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogPostCardModel.prototype, "excerpt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogPostCardModel.prototype, "coverUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], BlogPostCardModel.prototype, "coverWidth", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], BlogPostCardModel.prototype, "coverHeight", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogPostCardModel.prototype, "coverAlt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogPostCardModel.prototype, "categorySlug", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogPostCardModel.prototype, "categoryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogPostCardModel.prototype, "authorName", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], BlogPostCardModel.prototype, "publishedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], BlogPostCardModel.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogPostCardModel.prototype, "readingMinutes", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], BlogPostCardModel.prototype, "featured", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogAlternateModel]),
    __metadata("design:type", Array)
], BlogPostCardModel.prototype, "alternates", void 0);
exports.BlogPostCardModel = BlogPostCardModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogPostCardModel);
let BlogFeedModel = class BlogFeedModel {
    items;
    nextCursor;
};
exports.BlogFeedModel = BlogFeedModel;
__decorate([
    (0, graphql_1.Field)(() => [BlogPostCardModel]),
    __metadata("design:type", Array)
], BlogFeedModel.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogFeedModel.prototype, "nextCursor", void 0);
exports.BlogFeedModel = BlogFeedModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogFeedModel);
let BlogTocEntryModel = class BlogTocEntryModel {
    id;
    text;
    level;
};
exports.BlogTocEntryModel = BlogTocEntryModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogTocEntryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogTocEntryModel.prototype, "text", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogTocEntryModel.prototype, "level", void 0);
exports.BlogTocEntryModel = BlogTocEntryModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogTocEntryModel);
let BlogFaqModel = class BlogFaqModel {
    q;
    a;
};
exports.BlogFaqModel = BlogFaqModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogFaqModel.prototype, "q", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogFaqModel.prototype, "a", void 0);
exports.BlogFaqModel = BlogFaqModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogFaqModel);
let BlogPostModel = class BlogPostModel extends BlogPostCardModel {
    contentHtml;
    metaTitle;
    metaDescription;
    toc;
    faq;
    wordCount;
    related;
};
exports.BlogPostModel = BlogPostModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogPostModel.prototype, "contentHtml", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogPostModel.prototype, "metaTitle", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogPostModel.prototype, "metaDescription", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogTocEntryModel]),
    __metadata("design:type", Array)
], BlogPostModel.prototype, "toc", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogFaqModel]),
    __metadata("design:type", Array)
], BlogPostModel.prototype, "faq", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogPostModel.prototype, "wordCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogPostCardModel]),
    __metadata("design:type", Array)
], BlogPostModel.prototype, "related", void 0);
exports.BlogPostModel = BlogPostModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogPostModel);
let BlogPostResultModel = class BlogPostResultModel {
    post;
    redirectSlug;
};
exports.BlogPostResultModel = BlogPostResultModel;
__decorate([
    (0, graphql_1.Field)(() => BlogPostModel, { nullable: true }),
    __metadata("design:type", Object)
], BlogPostResultModel.prototype, "post", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogPostResultModel.prototype, "redirectSlug", void 0);
exports.BlogPostResultModel = BlogPostResultModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogPostResultModel);
let BlogCreativePublicModel = class BlogCreativePublicModel {
    id;
    imageUrl;
    mobileImageUrl;
    linkUrl;
    alt;
    weight;
};
exports.BlogCreativePublicModel = BlogCreativePublicModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogCreativePublicModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogCreativePublicModel.prototype, "imageUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogCreativePublicModel.prototype, "mobileImageUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogCreativePublicModel.prototype, "linkUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogCreativePublicModel.prototype, "alt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogCreativePublicModel.prototype, "weight", void 0);
exports.BlogCreativePublicModel = BlogCreativePublicModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogCreativePublicModel);
let BlogAdSlotPublicModel = class BlogAdSlotPublicModel {
    key;
    provider;
    adsenseSlotId;
    creatives;
};
exports.BlogAdSlotPublicModel = BlogAdSlotPublicModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdSlotPublicModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(() => BlogAdProviderEnum),
    __metadata("design:type", String)
], BlogAdSlotPublicModel.prototype, "provider", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdSlotPublicModel.prototype, "adsenseSlotId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogCreativePublicModel]),
    __metadata("design:type", Array)
], BlogAdSlotPublicModel.prototype, "creatives", void 0);
exports.BlogAdSlotPublicModel = BlogAdSlotPublicModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAdSlotPublicModel);
let BlogAdConfigModel = class BlogAdConfigModel {
    adsenseClient;
    slots;
};
exports.BlogAdConfigModel = BlogAdConfigModel;
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdConfigModel.prototype, "adsenseClient", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogAdSlotPublicModel]),
    __metadata("design:type", Array)
], BlogAdConfigModel.prototype, "slots", void 0);
exports.BlogAdConfigModel = BlogAdConfigModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAdConfigModel);
let BlogSitemapEntryModel = class BlogSitemapEntryModel {
    locale;
    slug;
    updatedAt;
    alternates;
};
exports.BlogSitemapEntryModel = BlogSitemapEntryModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogSitemapEntryModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogSitemapEntryModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], BlogSitemapEntryModel.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogAlternateModel]),
    __metadata("design:type", Array)
], BlogSitemapEntryModel.prototype, "alternates", void 0);
exports.BlogSitemapEntryModel = BlogSitemapEntryModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogSitemapEntryModel);
let BlogSitemapPageModel = class BlogSitemapPageModel {
    entries;
    pages;
};
exports.BlogSitemapPageModel = BlogSitemapPageModel;
__decorate([
    (0, graphql_1.Field)(() => [BlogSitemapEntryModel]),
    __metadata("design:type", Array)
], BlogSitemapPageModel.prototype, "entries", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogSitemapPageModel.prototype, "pages", void 0);
exports.BlogSitemapPageModel = BlogSitemapPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogSitemapPageModel);
let BlogAdminCategoryModel = class BlogAdminCategoryModel {
    id;
    slug;
    nameEn;
    nameAr;
    descriptionEn;
    descriptionAr;
    sortOrder;
    postsCount;
};
exports.BlogAdminCategoryModel = BlogAdminCategoryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAdminCategoryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminCategoryModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminCategoryModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminCategoryModel.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminCategoryModel.prototype, "descriptionEn", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminCategoryModel.prototype, "descriptionAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAdminCategoryModel.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAdminCategoryModel.prototype, "postsCount", void 0);
exports.BlogAdminCategoryModel = BlogAdminCategoryModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAdminCategoryModel);
let BlogAdminPostRowModel = class BlogAdminPostRowModel {
    id;
    status;
    featured;
    categoryName;
    titleEn;
    titleAr;
    slugEn;
    slugAr;
    coverUrl;
    authorName;
    publishedAt;
    updatedAt;
    viewsTotal;
};
exports.BlogAdminPostRowModel = BlogAdminPostRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], BlogAdminPostRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => BlogPostStatusEnum),
    __metadata("design:type", String)
], BlogAdminPostRowModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], BlogAdminPostRowModel.prototype, "featured", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostRowModel.prototype, "categoryName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostRowModel.prototype, "titleEn", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostRowModel.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostRowModel.prototype, "slugEn", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostRowModel.prototype, "slugAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostRowModel.prototype, "coverUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminPostRowModel.prototype, "authorName", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostRowModel.prototype, "publishedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date),
    __metadata("design:type", Date)
], BlogAdminPostRowModel.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], BlogAdminPostRowModel.prototype, "viewsTotal", void 0);
exports.BlogAdminPostRowModel = BlogAdminPostRowModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAdminPostRowModel);
let BlogAdminPostListModel = class BlogAdminPostListModel {
    items;
    nextCursor;
    total;
};
exports.BlogAdminPostListModel = BlogAdminPostListModel;
__decorate([
    (0, graphql_1.Field)(() => [BlogAdminPostRowModel]),
    __metadata("design:type", Array)
], BlogAdminPostListModel.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostListModel.prototype, "nextCursor", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAdminPostListModel.prototype, "total", void 0);
exports.BlogAdminPostListModel = BlogAdminPostListModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAdminPostListModel);
let BlogAdminTranslationModel = class BlogAdminTranslationModel {
    locale;
    slug;
    title;
    excerpt;
    metaTitle;
    metaDescription;
    coverAlt;
    contentJson;
};
exports.BlogAdminTranslationModel = BlogAdminTranslationModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminTranslationModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminTranslationModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminTranslationModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminTranslationModel.prototype, "excerpt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminTranslationModel.prototype, "metaTitle", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminTranslationModel.prototype, "metaDescription", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminTranslationModel.prototype, "coverAlt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminTranslationModel.prototype, "contentJson", void 0);
exports.BlogAdminTranslationModel = BlogAdminTranslationModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAdminTranslationModel);
let BlogAdminPostModel = class BlogAdminPostModel {
    id;
    status;
    featured;
    categoryId;
    coverUrl;
    coverWidth;
    coverHeight;
    publishedAt;
    version;
    authorName;
    translations;
};
exports.BlogAdminPostModel = BlogAdminPostModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], BlogAdminPostModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => BlogPostStatusEnum),
    __metadata("design:type", String)
], BlogAdminPostModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], BlogAdminPostModel.prototype, "featured", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostModel.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostModel.prototype, "coverUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostModel.prototype, "coverWidth", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostModel.prototype, "coverHeight", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminPostModel.prototype, "publishedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAdminPostModel.prototype, "version", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminPostModel.prototype, "authorName", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogAdminTranslationModel]),
    __metadata("design:type", Array)
], BlogAdminPostModel.prototype, "translations", void 0);
exports.BlogAdminPostModel = BlogAdminPostModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAdminPostModel);
let BlogAdminCreativeModel = class BlogAdminCreativeModel {
    id;
    slotKey;
    name;
    imageUrl;
    mobileImageUrl;
    linkUrl;
    alt;
    weight;
    startsAt;
    endsAt;
    active;
};
exports.BlogAdminCreativeModel = BlogAdminCreativeModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAdminCreativeModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminCreativeModel.prototype, "slotKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminCreativeModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminCreativeModel.prototype, "imageUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminCreativeModel.prototype, "mobileImageUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminCreativeModel.prototype, "linkUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminCreativeModel.prototype, "alt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAdminCreativeModel.prototype, "weight", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminCreativeModel.prototype, "startsAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminCreativeModel.prototype, "endsAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], BlogAdminCreativeModel.prototype, "active", void 0);
exports.BlogAdminCreativeModel = BlogAdminCreativeModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAdminCreativeModel);
let BlogAdminSlotModel = class BlogAdminSlotModel {
    key;
    provider;
    adsenseSlotId;
    creatives;
};
exports.BlogAdminSlotModel = BlogAdminSlotModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdminSlotModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(() => BlogAdProviderEnum),
    __metadata("design:type", String)
], BlogAdminSlotModel.prototype, "provider", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BlogAdminSlotModel.prototype, "adsenseSlotId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogAdminCreativeModel]),
    __metadata("design:type", Array)
], BlogAdminSlotModel.prototype, "creatives", void 0);
exports.BlogAdminSlotModel = BlogAdminSlotModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAdminSlotModel);
let BlogTranslationInput = class BlogTranslationInput {
    locale;
    slug;
    title;
    excerpt;
    metaTitle;
    metaDescription;
    coverAlt;
    contentJson;
};
exports.BlogTranslationInput = BlogTranslationInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsIn)(blog_constants_1.BLOG_LOCALES),
    __metadata("design:type", String)
], BlogTranslationInput.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], BlogTranslationInput.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(3),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], BlogTranslationInput.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(10),
    (0, class_validator_1.MaxLength)(400),
    __metadata("design:type", String)
], BlogTranslationInput.prototype, "excerpt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(70),
    __metadata("design:type", Object)
], BlogTranslationInput.prototype, "metaTitle", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(170),
    __metadata("design:type", Object)
], BlogTranslationInput.prototype, "metaDescription", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", Object)
], BlogTranslationInput.prototype, "coverAlt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2_000_000),
    __metadata("design:type", String)
], BlogTranslationInput.prototype, "contentJson", void 0);
exports.BlogTranslationInput = BlogTranslationInput = __decorate([
    (0, graphql_1.InputType)()
], BlogTranslationInput);
let BlogPostSaveInput = class BlogPostSaveInput {
    id;
    version;
    categoryId;
    featured;
    coverUrl;
    coverWidth;
    coverHeight;
    translations;
    idempotencyKey;
};
exports.BlogPostSaveInput = BlogPostSaveInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^\d{1,19}$/),
    __metadata("design:type", Object)
], BlogPostSaveInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Object)
], BlogPostSaveInput.prototype, "version", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Object)
], BlogPostSaveInput.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], BlogPostSaveInput.prototype, "featured", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    (0, class_validator_1.Matches)(/^(https:\/\/|\/uploads\/)/),
    __metadata("design:type", Object)
], BlogPostSaveInput.prototype, "coverUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10000),
    __metadata("design:type", Object)
], BlogPostSaveInput.prototype, "coverWidth", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10000),
    __metadata("design:type", Object)
], BlogPostSaveInput.prototype, "coverHeight", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogTranslationInput]),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => BlogTranslationInput),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(2),
    __metadata("design:type", Array)
], BlogPostSaveInput.prototype, "translations", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^[A-Za-z0-9-]{8,64}$/),
    __metadata("design:type", Object)
], BlogPostSaveInput.prototype, "idempotencyKey", void 0);
exports.BlogPostSaveInput = BlogPostSaveInput = __decorate([
    (0, graphql_1.InputType)()
], BlogPostSaveInput);
let BlogPostStatusInput = class BlogPostStatusInput {
    id;
    version;
    status;
    publishedAt;
};
exports.BlogPostStatusInput = BlogPostStatusInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.Matches)(/^\d{1,19}$/),
    __metadata("design:type", String)
], BlogPostStatusInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], BlogPostStatusInput.prototype, "version", void 0);
__decorate([
    (0, graphql_1.Field)(() => BlogPostStatusEnum),
    (0, class_validator_1.IsIn)(Object.values(BlogPostStatusEnum)),
    __metadata("design:type", String)
], BlogPostStatusInput.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDate)(),
    __metadata("design:type", Object)
], BlogPostStatusInput.prototype, "publishedAt", void 0);
exports.BlogPostStatusInput = BlogPostStatusInput = __decorate([
    (0, graphql_1.InputType)()
], BlogPostStatusInput);
let BlogCategoryInput = class BlogCategoryInput {
    id;
    slug;
    nameEn;
    nameAr;
    descriptionEn;
    descriptionAr;
    sortOrder;
};
exports.BlogCategoryInput = BlogCategoryInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Object)
], BlogCategoryInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], BlogCategoryInput.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], BlogCategoryInput.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], BlogCategoryInput.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", Object)
], BlogCategoryInput.prototype, "descriptionEn", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", Object)
], BlogCategoryInput.prototype, "descriptionAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(10000),
    __metadata("design:type", Number)
], BlogCategoryInput.prototype, "sortOrder", void 0);
exports.BlogCategoryInput = BlogCategoryInput = __decorate([
    (0, graphql_1.InputType)()
], BlogCategoryInput);
let BlogAdSlotInput = class BlogAdSlotInput {
    slotKey;
    provider;
    adsenseSlotId;
};
exports.BlogAdSlotInput = BlogAdSlotInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsIn)(blog_constants_1.BLOG_AD_SLOT_KEYS),
    __metadata("design:type", String)
], BlogAdSlotInput.prototype, "slotKey", void 0);
__decorate([
    (0, graphql_1.Field)(() => BlogAdProviderEnum),
    (0, class_validator_1.IsIn)(Object.values(BlogAdProviderEnum)),
    __metadata("design:type", String)
], BlogAdSlotInput.prototype, "provider", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^\d{6,20}$/),
    __metadata("design:type", Object)
], BlogAdSlotInput.prototype, "adsenseSlotId", void 0);
exports.BlogAdSlotInput = BlogAdSlotInput = __decorate([
    (0, graphql_1.InputType)()
], BlogAdSlotInput);
let BlogAdCreativeInput = class BlogAdCreativeInput {
    id;
    slotKey;
    name;
    imageUrl;
    mobileImageUrl;
    linkUrl;
    alt;
    weight;
    startsAt;
    endsAt;
    active;
};
exports.BlogAdCreativeInput = BlogAdCreativeInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Object)
], BlogAdCreativeInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsIn)(blog_constants_1.BLOG_AD_SLOT_KEYS),
    __metadata("design:type", String)
], BlogAdCreativeInput.prototype, "slotKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], BlogAdCreativeInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    (0, class_validator_1.Matches)(/^(https:\/\/|\/uploads\/)/),
    __metadata("design:type", String)
], BlogAdCreativeInput.prototype, "imageUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    (0, class_validator_1.Matches)(/^(https:\/\/|\/uploads\/)/),
    __metadata("design:type", Object)
], BlogAdCreativeInput.prototype, "mobileImageUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsUrl)({ protocols: ['https'], require_protocol: true }),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], BlogAdCreativeInput.prototype, "linkUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], BlogAdCreativeInput.prototype, "alt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], BlogAdCreativeInput.prototype, "weight", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDate)(),
    __metadata("design:type", Object)
], BlogAdCreativeInput.prototype, "startsAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDate)(),
    __metadata("design:type", Object)
], BlogAdCreativeInput.prototype, "endsAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], BlogAdCreativeInput.prototype, "active", void 0);
exports.BlogAdCreativeInput = BlogAdCreativeInput = __decorate([
    (0, graphql_1.InputType)()
], BlogAdCreativeInput);
let BlogTotalsModel = class BlogTotalsModel {
    views;
    uniques;
    sessions;
    bounceRate;
    readRate;
    avgReadSeconds;
    pagesPerSession;
    adblockRate;
};
exports.BlogTotalsModel = BlogTotalsModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogTotalsModel.prototype, "views", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogTotalsModel.prototype, "uniques", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogTotalsModel.prototype, "sessions", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], BlogTotalsModel.prototype, "bounceRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], BlogTotalsModel.prototype, "readRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], BlogTotalsModel.prototype, "avgReadSeconds", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], BlogTotalsModel.prototype, "pagesPerSession", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], BlogTotalsModel.prototype, "adblockRate", void 0);
exports.BlogTotalsModel = BlogTotalsModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogTotalsModel);
let BlogSeriesPointModel = class BlogSeriesPointModel {
    day;
    views;
    uniques;
};
exports.BlogSeriesPointModel = BlogSeriesPointModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogSeriesPointModel.prototype, "day", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogSeriesPointModel.prototype, "views", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogSeriesPointModel.prototype, "uniques", void 0);
exports.BlogSeriesPointModel = BlogSeriesPointModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogSeriesPointModel);
let BlogTopPostModel = class BlogTopPostModel {
    postId;
    title;
    locale;
    slug;
    views;
    uniques;
    readRate;
    avgReadSeconds;
};
exports.BlogTopPostModel = BlogTopPostModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], BlogTopPostModel.prototype, "postId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogTopPostModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogTopPostModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogTopPostModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogTopPostModel.prototype, "views", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogTopPostModel.prototype, "uniques", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], BlogTopPostModel.prototype, "readRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], BlogTopPostModel.prototype, "avgReadSeconds", void 0);
exports.BlogTopPostModel = BlogTopPostModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogTopPostModel);
let BlogDimRowModel = class BlogDimRowModel {
    value;
    views;
};
exports.BlogDimRowModel = BlogDimRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogDimRowModel.prototype, "value", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogDimRowModel.prototype, "views", void 0);
exports.BlogDimRowModel = BlogDimRowModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogDimRowModel);
let BlogAdStatModel = class BlogAdStatModel {
    slotKey;
    label;
    impressions;
    clicks;
    ctr;
};
exports.BlogAdStatModel = BlogAdStatModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdStatModel.prototype, "slotKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAdStatModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAdStatModel.prototype, "impressions", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAdStatModel.prototype, "clicks", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Float),
    __metadata("design:type", Number)
], BlogAdStatModel.prototype, "ctr", void 0);
exports.BlogAdStatModel = BlogAdStatModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAdStatModel);
let BlogDepthModel = class BlogDepthModel {
    d25;
    d50;
    d75;
    d100;
};
exports.BlogDepthModel = BlogDepthModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogDepthModel.prototype, "d25", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogDepthModel.prototype, "d50", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogDepthModel.prototype, "d75", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogDepthModel.prototype, "d100", void 0);
exports.BlogDepthModel = BlogDepthModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogDepthModel);
let BlogAnalyticsModel = class BlogAnalyticsModel {
    from;
    to;
    totals;
    previous;
    series;
    topPosts;
    sources;
    referrers;
    searchEngines;
    aiAssistants;
    countries;
    devices;
    browsers;
    locales;
    depth;
    ads;
    publishedPosts;
    liveViews30m;
};
exports.BlogAnalyticsModel = BlogAnalyticsModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAnalyticsModel.prototype, "from", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BlogAnalyticsModel.prototype, "to", void 0);
__decorate([
    (0, graphql_1.Field)(() => BlogTotalsModel),
    __metadata("design:type", BlogTotalsModel)
], BlogAnalyticsModel.prototype, "totals", void 0);
__decorate([
    (0, graphql_1.Field)(() => BlogTotalsModel),
    __metadata("design:type", BlogTotalsModel)
], BlogAnalyticsModel.prototype, "previous", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogSeriesPointModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "series", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogTopPostModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "topPosts", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogDimRowModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "sources", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogDimRowModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "referrers", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogDimRowModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "searchEngines", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogDimRowModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "aiAssistants", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogDimRowModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "countries", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogDimRowModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "devices", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogDimRowModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "browsers", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogDimRowModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "locales", void 0);
__decorate([
    (0, graphql_1.Field)(() => BlogDepthModel),
    __metadata("design:type", BlogDepthModel)
], BlogAnalyticsModel.prototype, "depth", void 0);
__decorate([
    (0, graphql_1.Field)(() => [BlogAdStatModel]),
    __metadata("design:type", Array)
], BlogAnalyticsModel.prototype, "ads", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAnalyticsModel.prototype, "publishedPosts", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BlogAnalyticsModel.prototype, "liveViews30m", void 0);
exports.BlogAnalyticsModel = BlogAnalyticsModel = __decorate([
    (0, graphql_1.ObjectType)()
], BlogAnalyticsModel);
//# sourceMappingURL=blog.models.js.map