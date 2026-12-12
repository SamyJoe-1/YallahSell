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
exports.SearchSuggestionModel = exports.ProductDetailModel = exports.CountryOfferModel = exports.ProductSkuModel = exports.SkuCrossSellModel = exports.OfferLogisticsModel = exports.SkuSelectionModel = exports.VarietyGroupModel = exports.VarietyValueModel = exports.VarietyKind = exports.ProductConnectionModel = exports.PageInfoModel = exports.HomePageModel = exports.ProductRailModel = exports.BannerModel = exports.CollectionTileModel = exports.CountryTileModel = exports.CategoryTileModel = exports.ProductCardModel = exports.MoneyModel = exports.BadgeColor = exports.Locale = void 0;
const graphql_1 = require("@nestjs/graphql");
var Locale;
(function (Locale) {
    Locale["ar"] = "ar";
    Locale["en"] = "en";
    Locale["ru"] = "ru";
})(Locale || (exports.Locale = Locale = {}));
(0, graphql_1.registerEnumType)(Locale, { name: 'Locale' });
var BadgeColor;
(function (BadgeColor) {
    BadgeColor["accent"] = "accent";
    BadgeColor["brand"] = "brand";
    BadgeColor["danger"] = "danger";
})(BadgeColor || (exports.BadgeColor = BadgeColor = {}));
(0, graphql_1.registerEnumType)(BadgeColor, { name: 'BadgeColor' });
let MoneyModel = class MoneyModel {
    amount;
    currencyCode;
    currencySymbol;
};
exports.MoneyModel = MoneyModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MoneyModel.prototype, "amount", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], MoneyModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], MoneyModel.prototype, "currencySymbol", void 0);
exports.MoneyModel = MoneyModel = __decorate([
    (0, graphql_1.ObjectType)('Money')
], MoneyModel);
let ProductCardModel = class ProductCardModel {
    id;
    slug;
    title;
    thumbnail;
    badge;
    badgeColor;
    price;
    compareAtPrice;
    discountPercent;
    countryCode;
    countryName;
    categorySlug;
    categoryName;
};
exports.ProductCardModel = ProductCardModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductCardModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductCardModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductCardModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductCardModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductCardModel.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)(() => BadgeColor, { nullable: true }),
    __metadata("design:type", String)
], ProductCardModel.prototype, "badgeColor", void 0);
__decorate([
    (0, graphql_1.Field)(() => MoneyModel, { nullable: true }),
    __metadata("design:type", MoneyModel)
], ProductCardModel.prototype, "price", void 0);
__decorate([
    (0, graphql_1.Field)(() => MoneyModel, { nullable: true }),
    __metadata("design:type", MoneyModel)
], ProductCardModel.prototype, "compareAtPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Number)
], ProductCardModel.prototype, "discountPercent", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductCardModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductCardModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductCardModel.prototype, "categorySlug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductCardModel.prototype, "categoryName", void 0);
exports.ProductCardModel = ProductCardModel = __decorate([
    (0, graphql_1.ObjectType)('ProductCard')
], ProductCardModel);
let CategoryTileModel = class CategoryTileModel {
    id;
    slug;
    name;
    image;
    icon;
    productsCount;
    productsCountRounded;
};
exports.CategoryTileModel = CategoryTileModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CategoryTileModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CategoryTileModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CategoryTileModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CategoryTileModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CategoryTileModel.prototype, "icon", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CategoryTileModel.prototype, "productsCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CategoryTileModel.prototype, "productsCountRounded", void 0);
exports.CategoryTileModel = CategoryTileModel = __decorate([
    (0, graphql_1.ObjectType)('CategoryTile')
], CategoryTileModel);
let CountryTileModel = class CountryTileModel {
    id;
    code;
    name;
    image;
    flagSvg;
    productsCount;
    productsCountRounded;
};
exports.CountryTileModel = CountryTileModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CountryTileModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CountryTileModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CountryTileModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CountryTileModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CountryTileModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CountryTileModel.prototype, "productsCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CountryTileModel.prototype, "productsCountRounded", void 0);
exports.CountryTileModel = CountryTileModel = __decorate([
    (0, graphql_1.ObjectType)('CountryTile')
], CountryTileModel);
let CollectionTileModel = class CollectionTileModel {
    id;
    slug;
    name;
    image;
    productsCount;
    productsCountRounded;
};
exports.CollectionTileModel = CollectionTileModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CollectionTileModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CollectionTileModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CollectionTileModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CollectionTileModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CollectionTileModel.prototype, "productsCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CollectionTileModel.prototype, "productsCountRounded", void 0);
exports.CollectionTileModel = CollectionTileModel = __decorate([
    (0, graphql_1.ObjectType)('CollectionTile')
], CollectionTileModel);
let BannerModel = class BannerModel {
    id;
    alt;
    image;
    imageMobile;
    href;
    isExternal;
};
exports.BannerModel = BannerModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BannerModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], BannerModel.prototype, "alt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], BannerModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], BannerModel.prototype, "imageMobile", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], BannerModel.prototype, "href", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], BannerModel.prototype, "isExternal", void 0);
exports.BannerModel = BannerModel = __decorate([
    (0, graphql_1.ObjectType)('Banner')
], BannerModel);
let ProductRailModel = class ProductRailModel {
    key;
    badge;
    title;
    items;
    totalCount;
};
exports.ProductRailModel = ProductRailModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductRailModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductRailModel.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductRailModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ProductCardModel]),
    __metadata("design:type", Array)
], ProductRailModel.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ProductRailModel.prototype, "totalCount", void 0);
exports.ProductRailModel = ProductRailModel = __decorate([
    (0, graphql_1.ObjectType)('ProductRail')
], ProductRailModel);
let HomePageModel = class HomePageModel {
    banners;
    rails;
    categories;
    countries;
    collections;
};
exports.HomePageModel = HomePageModel;
__decorate([
    (0, graphql_1.Field)(() => [BannerModel]),
    __metadata("design:type", Array)
], HomePageModel.prototype, "banners", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ProductRailModel]),
    __metadata("design:type", Array)
], HomePageModel.prototype, "rails", void 0);
__decorate([
    (0, graphql_1.Field)(() => [CategoryTileModel]),
    __metadata("design:type", Array)
], HomePageModel.prototype, "categories", void 0);
__decorate([
    (0, graphql_1.Field)(() => [CountryTileModel]),
    __metadata("design:type", Array)
], HomePageModel.prototype, "countries", void 0);
__decorate([
    (0, graphql_1.Field)(() => [CollectionTileModel]),
    __metadata("design:type", Array)
], HomePageModel.prototype, "collections", void 0);
exports.HomePageModel = HomePageModel = __decorate([
    (0, graphql_1.ObjectType)('HomePage')
], HomePageModel);
let PageInfoModel = class PageInfoModel {
    endCursor;
    hasNextPage;
};
exports.PageInfoModel = PageInfoModel;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], PageInfoModel.prototype, "endCursor", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], PageInfoModel.prototype, "hasNextPage", void 0);
exports.PageInfoModel = PageInfoModel = __decorate([
    (0, graphql_1.ObjectType)('PageInfo')
], PageInfoModel);
let ProductConnectionModel = class ProductConnectionModel {
    items;
    pageInfo;
    totalCount;
    totalCountRounded;
};
exports.ProductConnectionModel = ProductConnectionModel;
__decorate([
    (0, graphql_1.Field)(() => [ProductCardModel]),
    __metadata("design:type", Array)
], ProductConnectionModel.prototype, "items", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], ProductConnectionModel.prototype, "pageInfo", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ProductConnectionModel.prototype, "totalCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ProductConnectionModel.prototype, "totalCountRounded", void 0);
exports.ProductConnectionModel = ProductConnectionModel = __decorate([
    (0, graphql_1.ObjectType)('ProductConnection')
], ProductConnectionModel);
var VarietyKind;
(function (VarietyKind) {
    VarietyKind["swatch"] = "swatch";
    VarietyKind["chip"] = "chip";
    VarietyKind["image"] = "image";
})(VarietyKind || (exports.VarietyKind = VarietyKind = {}));
(0, graphql_1.registerEnumType)(VarietyKind, { name: 'VarietyKind' });
let VarietyValueModel = class VarietyValueModel {
    value;
    label;
    hex;
    hex2;
    image;
};
exports.VarietyValueModel = VarietyValueModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], VarietyValueModel.prototype, "value", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], VarietyValueModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], VarietyValueModel.prototype, "hex", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], VarietyValueModel.prototype, "hex2", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], VarietyValueModel.prototype, "image", void 0);
exports.VarietyValueModel = VarietyValueModel = __decorate([
    (0, graphql_1.ObjectType)('VarietyValue')
], VarietyValueModel);
let VarietyGroupModel = class VarietyGroupModel {
    key;
    label;
    kind;
    values;
};
exports.VarietyGroupModel = VarietyGroupModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], VarietyGroupModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], VarietyGroupModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => VarietyKind),
    __metadata("design:type", String)
], VarietyGroupModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => [VarietyValueModel]),
    __metadata("design:type", Array)
], VarietyGroupModel.prototype, "values", void 0);
exports.VarietyGroupModel = VarietyGroupModel = __decorate([
    (0, graphql_1.ObjectType)('VarietyGroup')
], VarietyGroupModel);
let SkuSelectionModel = class SkuSelectionModel {
    key;
    value;
};
exports.SkuSelectionModel = SkuSelectionModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SkuSelectionModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SkuSelectionModel.prototype, "value", void 0);
exports.SkuSelectionModel = SkuSelectionModel = __decorate([
    (0, graphql_1.ObjectType)('SkuSelection')
], SkuSelectionModel);
let OfferLogisticsModel = class OfferLogisticsModel {
    shipsFromCode;
    shipsFromName;
    dispatchDays;
    deliveryDays;
    domestic;
};
exports.OfferLogisticsModel = OfferLogisticsModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OfferLogisticsModel.prototype, "shipsFromCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OfferLogisticsModel.prototype, "shipsFromName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], OfferLogisticsModel.prototype, "dispatchDays", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], OfferLogisticsModel.prototype, "deliveryDays", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OfferLogisticsModel.prototype, "domestic", void 0);
exports.OfferLogisticsModel = OfferLogisticsModel = __decorate([
    (0, graphql_1.ObjectType)('OfferLogistics')
], OfferLogisticsModel);
let SkuCrossSellModel = class SkuCrossSellModel {
    code;
    unitPrice;
};
exports.SkuCrossSellModel = SkuCrossSellModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SkuCrossSellModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(() => MoneyModel),
    __metadata("design:type", MoneyModel)
], SkuCrossSellModel.prototype, "unitPrice", void 0);
exports.SkuCrossSellModel = SkuCrossSellModel = __decorate([
    (0, graphql_1.ObjectType)('SkuCrossSell')
], SkuCrossSellModel);
let ProductSkuModel = class ProductSkuModel {
    id;
    code;
    varietyKey;
    selection;
    traderPrice;
    costToDoor;
    suggestedMin;
    suggestedMax;
    stock;
    inStock;
    onRequest;
    showPrice;
    logistics;
    upSellPrice;
    crossSells;
};
exports.ProductSkuModel = ProductSkuModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductSkuModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductSkuModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductSkuModel.prototype, "varietyKey", void 0);
__decorate([
    (0, graphql_1.Field)(() => [SkuSelectionModel]),
    __metadata("design:type", Array)
], ProductSkuModel.prototype, "selection", void 0);
__decorate([
    (0, graphql_1.Field)(() => MoneyModel),
    __metadata("design:type", MoneyModel)
], ProductSkuModel.prototype, "traderPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => MoneyModel),
    __metadata("design:type", MoneyModel)
], ProductSkuModel.prototype, "costToDoor", void 0);
__decorate([
    (0, graphql_1.Field)(() => MoneyModel),
    __metadata("design:type", MoneyModel)
], ProductSkuModel.prototype, "suggestedMin", void 0);
__decorate([
    (0, graphql_1.Field)(() => MoneyModel),
    __metadata("design:type", MoneyModel)
], ProductSkuModel.prototype, "suggestedMax", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ProductSkuModel.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ProductSkuModel.prototype, "inStock", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ProductSkuModel.prototype, "onRequest", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ProductSkuModel.prototype, "showPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => OfferLogisticsModel),
    __metadata("design:type", OfferLogisticsModel)
], ProductSkuModel.prototype, "logistics", void 0);
__decorate([
    (0, graphql_1.Field)(() => MoneyModel, { nullable: true }),
    __metadata("design:type", MoneyModel)
], ProductSkuModel.prototype, "upSellPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => [SkuCrossSellModel], { nullable: true }),
    __metadata("design:type", Array)
], ProductSkuModel.prototype, "crossSells", void 0);
exports.ProductSkuModel = ProductSkuModel = __decorate([
    (0, graphql_1.ObjectType)('ProductSku')
], ProductSkuModel);
let CountryOfferModel = class CountryOfferModel {
    countryCode;
    countryName;
    flagSvg;
    currencyCode;
    currencySymbol;
    usdRate;
    fulfillmentFee;
    logistics;
    availableUnits;
    skus;
};
exports.CountryOfferModel = CountryOfferModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CountryOfferModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CountryOfferModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CountryOfferModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], CountryOfferModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CountryOfferModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], CountryOfferModel.prototype, "usdRate", void 0);
__decorate([
    (0, graphql_1.Field)(() => MoneyModel),
    __metadata("design:type", MoneyModel)
], CountryOfferModel.prototype, "fulfillmentFee", void 0);
__decorate([
    (0, graphql_1.Field)(() => OfferLogisticsModel),
    __metadata("design:type", OfferLogisticsModel)
], CountryOfferModel.prototype, "logistics", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], CountryOfferModel.prototype, "availableUnits", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ProductSkuModel]),
    __metadata("design:type", Array)
], CountryOfferModel.prototype, "skus", void 0);
exports.CountryOfferModel = CountryOfferModel = __decorate([
    (0, graphql_1.ObjectType)('CountryOffer')
], CountryOfferModel);
let ProductDetailModel = class ProductDetailModel {
    id;
    slug;
    title;
    description;
    thumbnail;
    images;
    video;
    badge;
    badgeColor;
    categorySlug;
    categoryName;
    isDropshipping;
    varieties;
    specs;
    offers;
    privateView;
};
exports.ProductDetailModel = ProductDetailModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductDetailModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductDetailModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductDetailModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductDetailModel.prototype, "description", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductDetailModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], ProductDetailModel.prototype, "images", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductDetailModel.prototype, "video", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductDetailModel.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)(() => BadgeColor, { nullable: true }),
    __metadata("design:type", String)
], ProductDetailModel.prototype, "badgeColor", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductDetailModel.prototype, "categorySlug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ProductDetailModel.prototype, "categoryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ProductDetailModel.prototype, "isDropshipping", void 0);
__decorate([
    (0, graphql_1.Field)(() => [VarietyGroupModel]),
    __metadata("design:type", Array)
], ProductDetailModel.prototype, "varieties", void 0);
__decorate([
    (0, graphql_1.Field)(() => [SkuSelectionModel]),
    __metadata("design:type", Array)
], ProductDetailModel.prototype, "specs", void 0);
__decorate([
    (0, graphql_1.Field)(() => [CountryOfferModel]),
    __metadata("design:type", Array)
], ProductDetailModel.prototype, "offers", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", Boolean)
], ProductDetailModel.prototype, "privateView", void 0);
exports.ProductDetailModel = ProductDetailModel = __decorate([
    (0, graphql_1.ObjectType)('ProductDetail')
], ProductDetailModel);
let SearchSuggestionModel = class SearchSuggestionModel {
    id;
    slug;
    title;
    thumbnail;
    categoryName;
};
exports.SearchSuggestionModel = SearchSuggestionModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SearchSuggestionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SearchSuggestionModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], SearchSuggestionModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], SearchSuggestionModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], SearchSuggestionModel.prototype, "categoryName", void 0);
exports.SearchSuggestionModel = SearchSuggestionModel = __decorate([
    (0, graphql_1.ObjectType)('SearchSuggestion')
], SearchSuggestionModel);
//# sourceMappingURL=catalog.models.js.map