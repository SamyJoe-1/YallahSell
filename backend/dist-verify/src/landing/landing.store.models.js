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
exports.StorefrontAccessModel = exports.StoreProtectionInput = exports.ConnectStoreDomainInput = exports.StoreDomainInfoModel = exports.StoreDomainModel = exports.StoreHostModel = exports.StoreListArgs = exports.StoreListModel = exports.StoreRowModel = exports.StoreCategoriesInput = exports.StoreCategoryPrefInput = exports.StorePagesInput = exports.StoreOrderResultModel = exports.StoreOrderInput = exports.StoreUtmInput = exports.StoreOrderItemInput = exports.SaveStoreInput = exports.StoreLayoutInput = exports.StoreSocialsInput = exports.StoreTestimonialInput = exports.StoreSectionInput = exports.StoreFaqInput = exports.StoreFeatureInput = exports.StoreSlideInput = exports.StorePageOrderInput = exports.StoreSettingsArgs = exports.StoreSettingsModel = exports.StoreCountryModel = exports.StoreRefModel = exports.StorePageRowModel = exports.StoreSitemapEntryModel = exports.StoreStatsModel = exports.StorePublicModel = exports.StoreLayoutModel = exports.StoreSocialsModel = exports.StoreTestimonialModel = exports.StoreFaqModel = exports.StoreSectionModel = exports.StoreFeatureModel = exports.StoreSlideModel = exports.StoreSectionType = exports.StoreCategoryModel = exports.StoreOfferModel = exports.StoreProductModel = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const catalog_models_1 = require("../catalog/catalog.models");
const admin_models_1 = require("../admin/admin.models");
const landing_models_1 = require("./landing.models");
const landing_pixels_1 = require("./landing.pixels");
const landing_store_themes_1 = require("./landing.store.themes");
let StoreProductModel = class StoreProductModel {
    slug;
    title;
    badge;
    image;
    price;
    compareAtPrice;
    inStock;
    countryCode;
    offerQty;
    offerTotal;
    freeShipping;
    pageId;
    hoverImage;
    categoryId;
    skuCount;
    defaultSkuCode;
    ordersCount;
    createdAt;
    offers;
};
exports.StoreProductModel = StoreProductModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreProductModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreProductModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreProductModel.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)(() => landing_models_1.LandingImageModel, { nullable: true }),
    __metadata("design:type", Object)
], StoreProductModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.MoneyModel),
    __metadata("design:type", catalog_models_1.MoneyModel)
], StoreProductModel.prototype, "price", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.MoneyModel, { nullable: true }),
    __metadata("design:type", Object)
], StoreProductModel.prototype, "compareAtPrice", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StoreProductModel.prototype, "inStock", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreProductModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], StoreProductModel.prototype, "offerQty", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.MoneyModel, { nullable: true }),
    __metadata("design:type", Object)
], StoreProductModel.prototype, "offerTotal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StoreProductModel.prototype, "freeShipping", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreProductModel.prototype, "pageId", void 0);
__decorate([
    (0, graphql_1.Field)(() => landing_models_1.LandingImageModel, { nullable: true }),
    __metadata("design:type", Object)
], StoreProductModel.prototype, "hoverImage", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], StoreProductModel.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreProductModel.prototype, "skuCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreProductModel.prototype, "defaultSkuCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreProductModel.prototype, "ordersCount", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreProductModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreOfferModel]),
    __metadata("design:type", Array)
], StoreProductModel.prototype, "offers", void 0);
exports.StoreProductModel = StoreProductModel = __decorate([
    (0, graphql_1.ObjectType)('StoreProduct')
], StoreProductModel);
let StoreOfferModel = class StoreOfferModel {
    qty;
    total;
    label;
};
exports.StoreOfferModel = StoreOfferModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreOfferModel.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreOfferModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreOfferModel.prototype, "label", void 0);
exports.StoreOfferModel = StoreOfferModel = __decorate([
    (0, graphql_1.ObjectType)('StoreOffer')
], StoreOfferModel);
let StoreCategoryModel = class StoreCategoryModel {
    id;
    slug;
    name;
    originalName;
    customName;
    image;
    count;
    visible;
};
exports.StoreCategoryModel = StoreCategoryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreCategoryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreCategoryModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreCategoryModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreCategoryModel.prototype, "originalName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreCategoryModel.prototype, "customName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreCategoryModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreCategoryModel.prototype, "count", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    __metadata("design:type", Boolean)
], StoreCategoryModel.prototype, "visible", void 0);
exports.StoreCategoryModel = StoreCategoryModel = __decorate([
    (0, graphql_1.ObjectType)('StoreCategory')
], StoreCategoryModel);
var StoreSectionType;
(function (StoreSectionType) {
    StoreSectionType["best_sellers"] = "best_sellers";
    StoreSectionType["new_arrivals"] = "new_arrivals";
    StoreSectionType["categories"] = "categories";
    StoreSectionType["category_row"] = "category_row";
    StoreSectionType["banner"] = "banner";
    StoreSectionType["double_banner"] = "double_banner";
    StoreSectionType["features"] = "features";
    StoreSectionType["testimonials"] = "testimonials";
    StoreSectionType["slider"] = "slider";
    StoreSectionType["triple_banner"] = "triple_banner";
    StoreSectionType["brands"] = "brands";
    StoreSectionType["image_tiles"] = "image_tiles";
    StoreSectionType["story"] = "story";
    StoreSectionType["rich_text"] = "rich_text";
    StoreSectionType["faq"] = "faq";
    StoreSectionType["countdown"] = "countdown";
    StoreSectionType["product_tabs"] = "product_tabs";
})(StoreSectionType || (exports.StoreSectionType = StoreSectionType = {}));
(0, graphql_1.registerEnumType)(StoreSectionType, { name: 'StoreSectionType' });
let StoreSlideModel = class StoreSlideModel {
    image;
    eyebrow;
    title;
    subtitle;
    cta;
    href;
};
exports.StoreSlideModel = StoreSlideModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreSlideModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSlideModel.prototype, "eyebrow", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSlideModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSlideModel.prototype, "subtitle", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSlideModel.prototype, "cta", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSlideModel.prototype, "href", void 0);
exports.StoreSlideModel = StoreSlideModel = __decorate([
    (0, graphql_1.ObjectType)('StoreSlide')
], StoreSlideModel);
let StoreFeatureModel = class StoreFeatureModel {
    icon;
    title;
    sub;
};
exports.StoreFeatureModel = StoreFeatureModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreFeatureModel.prototype, "icon", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreFeatureModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreFeatureModel.prototype, "sub", void 0);
exports.StoreFeatureModel = StoreFeatureModel = __decorate([
    (0, graphql_1.ObjectType)('StoreFeature')
], StoreFeatureModel);
let StoreSectionModel = class StoreSectionModel {
    type;
    title;
    subtitle;
    categoryId;
    limit;
    banners;
    text;
    faq;
    endsAt;
    cta;
    href;
};
exports.StoreSectionModel = StoreSectionModel;
__decorate([
    (0, graphql_1.Field)(() => StoreSectionType),
    __metadata("design:type", String)
], StoreSectionModel.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSectionModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSectionModel.prototype, "subtitle", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], StoreSectionModel.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], StoreSectionModel.prototype, "limit", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreSlideModel], { nullable: true }),
    __metadata("design:type", Object)
], StoreSectionModel.prototype, "banners", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSectionModel.prototype, "text", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreFaqModel], { nullable: true }),
    __metadata("design:type", Object)
], StoreSectionModel.prototype, "faq", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSectionModel.prototype, "endsAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSectionModel.prototype, "cta", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSectionModel.prototype, "href", void 0);
exports.StoreSectionModel = StoreSectionModel = __decorate([
    (0, graphql_1.ObjectType)('StoreSection')
], StoreSectionModel);
let StoreFaqModel = class StoreFaqModel {
    q;
    a;
};
exports.StoreFaqModel = StoreFaqModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreFaqModel.prototype, "q", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreFaqModel.prototype, "a", void 0);
exports.StoreFaqModel = StoreFaqModel = __decorate([
    (0, graphql_1.ObjectType)('StoreFaq')
], StoreFaqModel);
let StoreTestimonialModel = class StoreTestimonialModel {
    name;
    text;
    rating;
};
exports.StoreTestimonialModel = StoreTestimonialModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreTestimonialModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreTestimonialModel.prototype, "text", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreTestimonialModel.prototype, "rating", void 0);
exports.StoreTestimonialModel = StoreTestimonialModel = __decorate([
    (0, graphql_1.ObjectType)('StoreTestimonial')
], StoreTestimonialModel);
let StoreSocialsModel = class StoreSocialsModel {
    instagram;
    tiktok;
    snapchat;
    x;
    facebook;
    youtube;
};
exports.StoreSocialsModel = StoreSocialsModel;
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSocialsModel.prototype, "instagram", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSocialsModel.prototype, "tiktok", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSocialsModel.prototype, "snapchat", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSocialsModel.prototype, "x", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSocialsModel.prototype, "facebook", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSocialsModel.prototype, "youtube", void 0);
exports.StoreSocialsModel = StoreSocialsModel = __decorate([
    (0, graphql_1.ObjectType)('StoreSocials')
], StoreSocialsModel);
let StoreLayoutModel = class StoreLayoutModel {
    announcement;
    heroSlides;
    features;
    sections;
    testimonials;
    socials;
    buttonColor;
    accentColor;
    generated;
};
exports.StoreLayoutModel = StoreLayoutModel;
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreLayoutModel.prototype, "announcement", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreSlideModel]),
    __metadata("design:type", Array)
], StoreLayoutModel.prototype, "heroSlides", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreFeatureModel]),
    __metadata("design:type", Array)
], StoreLayoutModel.prototype, "features", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreSectionModel]),
    __metadata("design:type", Array)
], StoreLayoutModel.prototype, "sections", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreTestimonialModel]),
    __metadata("design:type", Array)
], StoreLayoutModel.prototype, "testimonials", void 0);
__decorate([
    (0, graphql_1.Field)(() => StoreSocialsModel),
    __metadata("design:type", StoreSocialsModel)
], StoreLayoutModel.prototype, "socials", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreLayoutModel.prototype, "buttonColor", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreLayoutModel.prototype, "accentColor", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StoreLayoutModel.prototype, "generated", void 0);
exports.StoreLayoutModel = StoreLayoutModel = __decorate([
    (0, graphql_1.ObjectType)('StoreLayout')
], StoreLayoutModel);
let StorePublicModel = class StorePublicModel {
    slug;
    landingMode;
    name;
    mark;
    tagline;
    about;
    logoUrl;
    bannerUrl;
    brandColor;
    theme;
    locale;
    whatsapp;
    products;
    categories;
    layout;
    pixels;
    homeUrl;
};
exports.StorePublicModel = StorePublicModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StorePublicModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    __metadata("design:type", Boolean)
], StorePublicModel.prototype, "landingMode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StorePublicModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StorePublicModel.prototype, "mark", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StorePublicModel.prototype, "tagline", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StorePublicModel.prototype, "about", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StorePublicModel.prototype, "logoUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StorePublicModel.prototype, "bannerUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StorePublicModel.prototype, "brandColor", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StorePublicModel.prototype, "theme", void 0);
__decorate([
    (0, graphql_1.Field)(() => landing_models_1.LandingLocaleGql),
    __metadata("design:type", String)
], StorePublicModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StorePublicModel.prototype, "whatsapp", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreProductModel]),
    __metadata("design:type", Array)
], StorePublicModel.prototype, "products", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreCategoryModel]),
    __metadata("design:type", Array)
], StorePublicModel.prototype, "categories", void 0);
__decorate([
    (0, graphql_1.Field)(() => StoreLayoutModel),
    __metadata("design:type", StoreLayoutModel)
], StorePublicModel.prototype, "layout", void 0);
__decorate([
    (0, graphql_1.Field)(() => [landing_models_1.LandingPixelModel]),
    __metadata("design:type", Array)
], StorePublicModel.prototype, "pixels", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StorePublicModel.prototype, "homeUrl", void 0);
exports.StorePublicModel = StorePublicModel = __decorate([
    (0, graphql_1.ObjectType)('Store')
], StorePublicModel);
let StoreStatsModel = class StoreStatsModel {
    views30d;
    leads30d;
    orders30d;
    openLeads;
    revenue30d;
    livePages;
    pendingPages;
};
exports.StoreStatsModel = StoreStatsModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreStatsModel.prototype, "views30d", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreStatsModel.prototype, "leads30d", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreStatsModel.prototype, "orders30d", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreStatsModel.prototype, "openLeads", void 0);
__decorate([
    (0, graphql_1.Field)(() => [catalog_models_1.MoneyModel]),
    __metadata("design:type", Array)
], StoreStatsModel.prototype, "revenue30d", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreStatsModel.prototype, "livePages", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreStatsModel.prototype, "pendingPages", void 0);
exports.StoreStatsModel = StoreStatsModel = __decorate([
    (0, graphql_1.ObjectType)('StoreStats')
], StoreStatsModel);
let StoreSitemapEntryModel = class StoreSitemapEntryModel {
    path;
    updatedAt;
};
exports.StoreSitemapEntryModel = StoreSitemapEntryModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreSitemapEntryModel.prototype, "path", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreSitemapEntryModel.prototype, "updatedAt", void 0);
exports.StoreSitemapEntryModel = StoreSitemapEntryModel = __decorate([
    (0, graphql_1.ObjectType)('StoreSitemapEntry')
], StoreSitemapEntryModel);
let StorePageRowModel = class StorePageRowModel {
    id;
    slug;
    title;
    status;
    thumbnail;
    priceFrom;
    countryCode;
    storeVisible;
    storeSort;
};
exports.StorePageRowModel = StorePageRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], StorePageRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StorePageRowModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StorePageRowModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => landing_models_1.LandingStatusGql),
    __metadata("design:type", String)
], StorePageRowModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StorePageRowModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.MoneyModel, { nullable: true }),
    __metadata("design:type", Object)
], StorePageRowModel.prototype, "priceFrom", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StorePageRowModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StorePageRowModel.prototype, "storeVisible", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StorePageRowModel.prototype, "storeSort", void 0);
exports.StorePageRowModel = StorePageRowModel = __decorate([
    (0, graphql_1.ObjectType)('StorePageRow')
], StorePageRowModel);
let StoreRefModel = class StoreRefModel {
    id;
    name;
    slug;
    countryName;
};
exports.StoreRefModel = StoreRefModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreRefModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreRefModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreRefModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreRefModel.prototype, "countryName", void 0);
exports.StoreRefModel = StoreRefModel = __decorate([
    (0, graphql_1.ObjectType)('StoreRef')
], StoreRefModel);
let StoreCountryModel = class StoreCountryModel {
    id;
    code;
    name;
};
exports.StoreCountryModel = StoreCountryModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreCountryModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreCountryModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreCountryModel.prototype, "name", void 0);
exports.StoreCountryModel = StoreCountryModel = __decorate([
    (0, graphql_1.ObjectType)('StoreCountry')
], StoreCountryModel);
let StoreSettingsModel = class StoreSettingsModel {
    landingMode;
    allowedCountries;
    id;
    countryId;
    stores;
    freeCountries;
    slug;
    name;
    mark;
    tagline;
    about;
    logoUrl;
    bannerUrl;
    brandColor;
    theme;
    locale;
    whatsapp;
    active;
    trusted;
    exists;
    publicUrl;
    layout;
    pixels;
    stats;
    categories;
    pages;
};
exports.StoreSettingsModel = StoreSettingsModel;
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    __metadata("design:type", Boolean)
], StoreSettingsModel.prototype, "landingMode", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], StoreSettingsModel.prototype, "allowedCountries", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreRefModel]),
    __metadata("design:type", Array)
], StoreSettingsModel.prototype, "stores", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreCountryModel]),
    __metadata("design:type", Array)
], StoreSettingsModel.prototype, "freeCountries", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "mark", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "tagline", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "about", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "logoUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "bannerUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreSettingsModel.prototype, "brandColor", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreSettingsModel.prototype, "theme", void 0);
__decorate([
    (0, graphql_1.Field)(() => landing_models_1.LandingLocaleGql),
    __metadata("design:type", String)
], StoreSettingsModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "whatsapp", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StoreSettingsModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    __metadata("design:type", Boolean)
], StoreSettingsModel.prototype, "trusted", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StoreSettingsModel.prototype, "exists", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreSettingsModel.prototype, "publicUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => StoreLayoutModel),
    __metadata("design:type", StoreLayoutModel)
], StoreSettingsModel.prototype, "layout", void 0);
__decorate([
    (0, graphql_1.Field)(() => [landing_models_1.LandingPixelModel]),
    __metadata("design:type", Array)
], StoreSettingsModel.prototype, "pixels", void 0);
__decorate([
    (0, graphql_1.Field)(() => StoreStatsModel),
    __metadata("design:type", StoreStatsModel)
], StoreSettingsModel.prototype, "stats", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreCategoryModel]),
    __metadata("design:type", Array)
], StoreSettingsModel.prototype, "categories", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StorePageRowModel]),
    __metadata("design:type", Array)
], StoreSettingsModel.prototype, "pages", void 0);
exports.StoreSettingsModel = StoreSettingsModel = __decorate([
    (0, graphql_1.ObjectType)('StoreSettings')
], StoreSettingsModel);
let StoreSettingsArgs = class StoreSettingsArgs {
    storeId;
    merchantId;
};
exports.StoreSettingsArgs = StoreSettingsArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(\d{1,19}|new)$/),
    __metadata("design:type", String)
], StoreSettingsArgs.prototype, "storeId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], StoreSettingsArgs.prototype, "merchantId", void 0);
exports.StoreSettingsArgs = StoreSettingsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], StoreSettingsArgs);
let StorePageOrderInput = class StorePageOrderInput {
    id;
    visible;
};
exports.StorePageOrderInput = StorePageOrderInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(7),
    __metadata("design:type", String)
], StorePageOrderInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], StorePageOrderInput.prototype, "visible", void 0);
exports.StorePageOrderInput = StorePageOrderInput = __decorate([
    (0, graphql_1.InputType)()
], StorePageOrderInput);
let StoreSlideInput = class StoreSlideInput {
    image;
    eyebrow;
    title;
    subtitle;
    cta;
    href;
};
exports.StoreSlideInput = StoreSlideInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], StoreSlideInput.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], StoreSlideInput.prototype, "eyebrow", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], StoreSlideInput.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], StoreSlideInput.prototype, "subtitle", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], StoreSlideInput.prototype, "cta", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], StoreSlideInput.prototype, "href", void 0);
exports.StoreSlideInput = StoreSlideInput = __decorate([
    (0, graphql_1.InputType)()
], StoreSlideInput);
let StoreFeatureInput = class StoreFeatureInput {
    icon;
    title;
    sub;
};
exports.StoreFeatureInput = StoreFeatureInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], StoreFeatureInput.prototype, "icon", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], StoreFeatureInput.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], StoreFeatureInput.prototype, "sub", void 0);
exports.StoreFeatureInput = StoreFeatureInput = __decorate([
    (0, graphql_1.InputType)()
], StoreFeatureInput);
let StoreFaqInput = class StoreFaqInput {
    q;
    a;
};
exports.StoreFaqInput = StoreFaqInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], StoreFaqInput.prototype, "q", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    __metadata("design:type", String)
], StoreFaqInput.prototype, "a", void 0);
exports.StoreFaqInput = StoreFaqInput = __decorate([
    (0, graphql_1.InputType)()
], StoreFaqInput);
let StoreSectionInput = class StoreSectionInput {
    type;
    title;
    subtitle;
    categoryId;
    limit;
    banners;
    text;
    faq;
    endsAt;
    cta;
    href;
};
exports.StoreSectionInput = StoreSectionInput;
__decorate([
    (0, graphql_1.Field)(() => StoreSectionType),
    (0, class_validator_1.IsEnum)(StoreSectionType),
    __metadata("design:type", String)
], StoreSectionInput.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], StoreSectionInput.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], StoreSectionInput.prototype, "subtitle", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], StoreSectionInput.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(2),
    (0, class_validator_1.Max)(24),
    __metadata("design:type", Number)
], StoreSectionInput.prototype, "limit", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreSlideInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(20),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StoreSlideInput),
    __metadata("design:type", Array)
], StoreSectionInput.prototype, "banners", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2000),
    __metadata("design:type", String)
], StoreSectionInput.prototype, "text", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreFaqInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(20),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StoreFaqInput),
    __metadata("design:type", Array)
], StoreSectionInput.prototype, "faq", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsISO8601)(),
    __metadata("design:type", String)
], StoreSectionInput.prototype, "endsAt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], StoreSectionInput.prototype, "cta", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], StoreSectionInput.prototype, "href", void 0);
exports.StoreSectionInput = StoreSectionInput = __decorate([
    (0, graphql_1.InputType)()
], StoreSectionInput);
let StoreTestimonialInput = class StoreTestimonialInput {
    name;
    text;
    rating;
};
exports.StoreTestimonialInput = StoreTestimonialInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], StoreTestimonialInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(400),
    __metadata("design:type", String)
], StoreTestimonialInput.prototype, "text", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(5),
    __metadata("design:type", Number)
], StoreTestimonialInput.prototype, "rating", void 0);
exports.StoreTestimonialInput = StoreTestimonialInput = __decorate([
    (0, graphql_1.InputType)()
], StoreTestimonialInput);
let StoreSocialsInput = class StoreSocialsInput {
    instagram;
    tiktok;
    snapchat;
    x;
    facebook;
    youtube;
};
exports.StoreSocialsInput = StoreSocialsInput;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], StoreSocialsInput.prototype, "instagram", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], StoreSocialsInput.prototype, "tiktok", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], StoreSocialsInput.prototype, "snapchat", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], StoreSocialsInput.prototype, "x", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], StoreSocialsInput.prototype, "facebook", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], StoreSocialsInput.prototype, "youtube", void 0);
exports.StoreSocialsInput = StoreSocialsInput = __decorate([
    (0, graphql_1.InputType)()
], StoreSocialsInput);
let StoreLayoutInput = class StoreLayoutInput {
    announcement;
    heroSlides;
    features;
    sections;
    testimonials;
    socials;
    buttonColor;
    accentColor;
};
exports.StoreLayoutInput = StoreLayoutInput;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], StoreLayoutInput.prototype, "announcement", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreSlideInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(6),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StoreSlideInput),
    __metadata("design:type", Array)
], StoreLayoutInput.prototype, "heroSlides", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreFeatureInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(6),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StoreFeatureInput),
    __metadata("design:type", Array)
], StoreLayoutInput.prototype, "features", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreSectionInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(30),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StoreSectionInput),
    __metadata("design:type", Array)
], StoreLayoutInput.prototype, "sections", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreTestimonialInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(20),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StoreTestimonialInput),
    __metadata("design:type", Array)
], StoreLayoutInput.prototype, "testimonials", void 0);
__decorate([
    (0, graphql_1.Field)(() => StoreSocialsInput),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => StoreSocialsInput),
    __metadata("design:type", StoreSocialsInput)
], StoreLayoutInput.prototype, "socials", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], StoreLayoutInput.prototype, "buttonColor", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], StoreLayoutInput.prototype, "accentColor", void 0);
exports.StoreLayoutInput = StoreLayoutInput = __decorate([
    (0, graphql_1.InputType)('StoreLayoutInput')
], StoreLayoutInput);
let SaveStoreInput = class SaveStoreInput {
    countryId;
    storeId;
    merchantId;
    slug;
    name;
    mark;
    tagline;
    about;
    logoUrl;
    bannerUrl;
    brandColor;
    theme;
    locale;
    whatsapp;
    layout;
    resetLayout = false;
    landingMode;
    pixels;
    pages;
};
exports.SaveStoreInput = SaveStoreInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], SaveStoreInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(\d{1,19}|new)$/),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "storeId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(3),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "mark", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "tagline", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2000),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "about", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "logoUrl", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "bannerUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "brandColor", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(landing_store_themes_1.STORE_THEMES),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "theme", void 0);
__decorate([
    (0, graphql_1.Field)(() => landing_models_1.LandingLocaleGql),
    (0, class_validator_1.IsEnum)(landing_models_1.LandingLocaleGql),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(24),
    __metadata("design:type", String)
], SaveStoreInput.prototype, "whatsapp", void 0);
__decorate([
    (0, graphql_1.Field)(() => StoreLayoutInput, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => StoreLayoutInput),
    __metadata("design:type", StoreLayoutInput)
], SaveStoreInput.prototype, "layout", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveStoreInput.prototype, "resetLayout", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveStoreInput.prototype, "landingMode", void 0);
__decorate([
    (0, graphql_1.Field)(() => [landing_models_1.LandingPixelInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(landing_pixels_1.PIXEL_PLATFORMS.length),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => landing_models_1.LandingPixelInput),
    __metadata("design:type", Array)
], SaveStoreInput.prototype, "pixels", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StorePageOrderInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StorePageOrderInput),
    __metadata("design:type", Array)
], SaveStoreInput.prototype, "pages", void 0);
exports.SaveStoreInput = SaveStoreInput = __decorate([
    (0, graphql_1.InputType)('SaveStoreInput')
], SaveStoreInput);
let StoreOrderItemInput = class StoreOrderItemInput {
    landingPageId;
    skuCode;
    quantity;
};
exports.StoreOrderItemInput = StoreOrderItemInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(7),
    __metadata("design:type", String)
], StoreOrderItemInput.prototype, "landingPageId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], StoreOrderItemInput.prototype, "skuCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(20),
    __metadata("design:type", Number)
], StoreOrderItemInput.prototype, "quantity", void 0);
exports.StoreOrderItemInput = StoreOrderItemInput = __decorate([
    (0, graphql_1.InputType)()
], StoreOrderItemInput);
let StoreUtmInput = class StoreUtmInput {
    key;
    value;
};
exports.StoreUtmInput = StoreUtmInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], StoreUtmInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], StoreUtmInput.prototype, "value", void 0);
exports.StoreUtmInput = StoreUtmInput = __decorate([
    (0, graphql_1.InputType)()
], StoreUtmInput);
let StoreOrderInput = class StoreOrderInput {
    storeSlug;
    idempotencyKey;
    captchaToken;
    deviceId;
    fingerprint;
    fullName;
    phoneCode;
    phone;
    city;
    address;
    items;
    utm;
};
exports.StoreOrderInput = StoreOrderInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], StoreOrderInput.prototype, "storeSlug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], StoreOrderInput.prototype, "idempotencyKey", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2048),
    __metadata("design:type", String)
], StoreOrderInput.prototype, "captchaToken", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^[A-Za-z0-9-]{16,64}$/),
    __metadata("design:type", String)
], StoreOrderInput.prototype, "deviceId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^[a-f0-9]{16,64}$/),
    __metadata("design:type", String)
], StoreOrderInput.prototype, "fingerprint", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], StoreOrderInput.prototype, "fullName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(6),
    __metadata("design:type", String)
], StoreOrderInput.prototype, "phoneCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], StoreOrderInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], StoreOrderInput.prototype, "city", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(3),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], StoreOrderInput.prototype, "address", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreOrderItemInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(30),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StoreOrderItemInput),
    __metadata("design:type", Array)
], StoreOrderInput.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreUtmInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(12),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StoreUtmInput),
    __metadata("design:type", Array)
], StoreOrderInput.prototype, "utm", void 0);
exports.StoreOrderInput = StoreOrderInput = __decorate([
    (0, graphql_1.InputType)('StoreOrderInput')
], StoreOrderInput);
let StoreOrderResultModel = class StoreOrderResultModel {
    orderIds;
    total;
    currencyCode;
    duplicate;
};
exports.StoreOrderResultModel = StoreOrderResultModel;
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], StoreOrderResultModel.prototype, "orderIds", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreOrderResultModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreOrderResultModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StoreOrderResultModel.prototype, "duplicate", void 0);
exports.StoreOrderResultModel = StoreOrderResultModel = __decorate([
    (0, graphql_1.ObjectType)('StoreOrderResult')
], StoreOrderResultModel);
let StorePagesInput = class StorePagesInput {
    storeId;
    merchantId;
    pages;
};
exports.StorePagesInput = StorePagesInput;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(\d{1,19}|new)$/),
    __metadata("design:type", String)
], StorePagesInput.prototype, "storeId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], StorePagesInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StorePageOrderInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StorePageOrderInput),
    __metadata("design:type", Array)
], StorePagesInput.prototype, "pages", void 0);
exports.StorePagesInput = StorePagesInput = __decorate([
    (0, graphql_1.InputType)('StorePagesInput')
], StorePagesInput);
let StoreCategoryPrefInput = class StoreCategoryPrefInput {
    id;
    visible;
    name;
};
exports.StoreCategoryPrefInput = StoreCategoryPrefInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], StoreCategoryPrefInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], StoreCategoryPrefInput.prototype, "visible", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", Object)
], StoreCategoryPrefInput.prototype, "name", void 0);
exports.StoreCategoryPrefInput = StoreCategoryPrefInput = __decorate([
    (0, graphql_1.InputType)()
], StoreCategoryPrefInput);
let StoreCategoriesInput = class StoreCategoriesInput {
    storeId;
    merchantId;
    categories;
};
exports.StoreCategoriesInput = StoreCategoriesInput;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(\d{1,19}|new)$/),
    __metadata("design:type", String)
], StoreCategoriesInput.prototype, "storeId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], StoreCategoriesInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StoreCategoryPrefInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StoreCategoryPrefInput),
    __metadata("design:type", Array)
], StoreCategoriesInput.prototype, "categories", void 0);
exports.StoreCategoriesInput = StoreCategoriesInput = __decorate([
    (0, graphql_1.InputType)('StoreCategoriesInput')
], StoreCategoriesInput);
let StoreRowModel = class StoreRowModel {
    id;
    countryName;
    merchantId;
    merchantName;
    slug;
    name;
    logoUrl;
    brandColor;
    active;
    trusted;
    publicUrl;
    livePages;
    pendingPages;
    createdAt;
};
exports.StoreRowModel = StoreRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreRowModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreRowModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreRowModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreRowModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreRowModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreRowModel.prototype, "logoUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreRowModel.prototype, "brandColor", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StoreRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    __metadata("design:type", Boolean)
], StoreRowModel.prototype, "trusted", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreRowModel.prototype, "publicUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreRowModel.prototype, "livePages", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StoreRowModel.prototype, "pendingPages", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreRowModel.prototype, "createdAt", void 0);
exports.StoreRowModel = StoreRowModel = __decorate([
    (0, graphql_1.ObjectType)('StoreRow')
], StoreRowModel);
let StoreListModel = class StoreListModel {
    rows;
    pageInfo;
};
exports.StoreListModel = StoreListModel;
__decorate([
    (0, graphql_1.Field)(() => [StoreRowModel]),
    __metadata("design:type", Array)
], StoreListModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], StoreListModel.prototype, "pageInfo", void 0);
exports.StoreListModel = StoreListModel = __decorate([
    (0, graphql_1.ObjectType)('StoreList')
], StoreListModel);
let StoreListArgs = class StoreListArgs {
    page = 1;
    perPage = 25;
    search;
    active;
};
exports.StoreListArgs = StoreListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10_000),
    __metadata("design:type", Number)
], StoreListArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], StoreListArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], StoreListArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], StoreListArgs.prototype, "active", void 0);
exports.StoreListArgs = StoreListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], StoreListArgs);
let StoreHostModel = class StoreHostModel {
    slug;
    homeUrl;
};
exports.StoreHostModel = StoreHostModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreHostModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreHostModel.prototype, "homeUrl", void 0);
exports.StoreHostModel = StoreHostModel = __decorate([
    (0, graphql_1.ObjectType)('StoreHost')
], StoreHostModel);
let StoreDomainModel = class StoreDomainModel {
    hostname;
    status;
    sslStatus;
    lastError;
    checkedAt;
    verifiedAt;
    txtName;
    txtValue;
    recordName;
    apex;
};
exports.StoreDomainModel = StoreDomainModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreDomainModel.prototype, "hostname", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreDomainModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreDomainModel.prototype, "sslStatus", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreDomainModel.prototype, "lastError", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreDomainModel.prototype, "checkedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreDomainModel.prototype, "verifiedAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreDomainModel.prototype, "txtName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreDomainModel.prototype, "txtValue", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StoreDomainModel.prototype, "recordName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StoreDomainModel.prototype, "apex", void 0);
exports.StoreDomainModel = StoreDomainModel = __decorate([
    (0, graphql_1.ObjectType)('StoreDomain')
], StoreDomainModel);
let StoreDomainInfoModel = class StoreDomainInfoModel {
    enabled;
    subdomainUrl;
    cnameTarget;
    homeUrl;
    domain;
};
exports.StoreDomainInfoModel = StoreDomainInfoModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StoreDomainInfoModel.prototype, "enabled", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreDomainInfoModel.prototype, "subdomainUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreDomainInfoModel.prototype, "cnameTarget", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], StoreDomainInfoModel.prototype, "homeUrl", void 0);
__decorate([
    (0, graphql_1.Field)(() => StoreDomainModel, { nullable: true }),
    __metadata("design:type", Object)
], StoreDomainInfoModel.prototype, "domain", void 0);
exports.StoreDomainInfoModel = StoreDomainInfoModel = __decorate([
    (0, graphql_1.ObjectType)('StoreDomainInfo')
], StoreDomainInfoModel);
let ConnectStoreDomainInput = class ConnectStoreDomainInput {
    storeId;
    hostname;
    merchantId;
};
exports.ConnectStoreDomainInput = ConnectStoreDomainInput;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(\d{1,19}|new)$/),
    __metadata("design:type", String)
], ConnectStoreDomainInput.prototype, "storeId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(300),
    __metadata("design:type", String)
], ConnectStoreDomainInput.prototype, "hostname", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], ConnectStoreDomainInput.prototype, "merchantId", void 0);
exports.ConnectStoreDomainInput = ConnectStoreDomainInput = __decorate([
    (0, graphql_1.InputType)()
], ConnectStoreDomainInput);
let StoreProtectionInput = class StoreProtectionInput {
    storeId;
    merchantId;
    landingMode;
    allowedCountries;
};
exports.StoreProtectionInput = StoreProtectionInput;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^(\d{1,19}|new)$/),
    __metadata("design:type", String)
], StoreProtectionInput.prototype, "storeId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], StoreProtectionInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], StoreProtectionInput.prototype, "landingMode", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(250),
    (0, class_validator_1.Matches)(/^[A-Za-z]{2}$/, { each: true }),
    __metadata("design:type", Array)
], StoreProtectionInput.prototype, "allowedCountries", void 0);
exports.StoreProtectionInput = StoreProtectionInput = __decorate([
    (0, graphql_1.InputType)('StoreProtectionInput')
], StoreProtectionInput);
let StorefrontAccessModel = class StorefrontAccessModel {
    countries;
};
exports.StorefrontAccessModel = StorefrontAccessModel;
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], StorefrontAccessModel.prototype, "countries", void 0);
exports.StorefrontAccessModel = StorefrontAccessModel = __decorate([
    (0, graphql_1.ObjectType)('StorefrontAccess')
], StorefrontAccessModel);
//# sourceMappingURL=landing.store.models.js.map