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
exports.LandingProductCardModel = exports.LandingPickerFiltersModel = exports.LandingPickerOptionModel = exports.SaveLandingPageInput = exports.LandingOfferInput = exports.LandingSkuPriceInput = exports.LandingPixelInput = exports.LandingCopyInput = exports.LandingFlagsInput = exports.LandingEditorialInput = exports.LandingEditorialFactInput = exports.LandingEditorialTierInput = exports.LandingDetailBlockInput = exports.LandingReviewsInput = exports.LandingReviewItemInput = exports.LandingPaymentInput = exports.LandingTrustItemInput = exports.LandingImageInput = exports.LandingThemeInput = exports.LandingDetailModel = exports.LandingEditorSkuModel = exports.LandingListArgs = exports.LandingPageListModel = exports.LandingRowModel = exports.LandingOrderResultModel = exports.LandingLeadInput = exports.LandingUtmInput = exports.LandingOrderInput = exports.LandingPublicModel = exports.LandingSkuModel = exports.LandingStoreLinkModel = exports.LandingOfferModel = exports.LandingPixelModel = exports.LandingCopyModel = exports.LandingFlagsModel = exports.LandingEditorialModel = exports.LandingEditorialFactModel = exports.LandingEditorialTierModel = exports.LandingDetailBlockModel = exports.LandingReviewsModel = exports.LandingReviewItemModel = exports.LandingPaymentModel = exports.LandingTrustItemModel = exports.LandingImageModel = exports.LandingThemeModel = exports.PixelPlatformGql = exports.LandingMarket = exports.LandingStatusGql = exports.LandingLocaleGql = exports.LandingTemplateGql = void 0;
exports.LandingLeadConvertModel = exports.LandingLeadArgs = exports.LandingLeadListModel = exports.LandingLeadModel = exports.LandingLeadStatusGql = exports.ReviewLandingPageInput = exports.LandingCountryOptionModel = exports.LandingSeedModel = exports.LandingSeedArgs = exports.LandingProductSearchArgs = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const admin_models_1 = require("../admin/admin.models");
const catalog_models_1 = require("../catalog/catalog.models");
const landing_pixels_1 = require("./landing.pixels");
var LandingTemplateGql;
(function (LandingTemplateGql) {
    LandingTemplateGql["card"] = "card";
    LandingTemplateGql["flyer"] = "flyer";
    LandingTemplateGql["editorial"] = "editorial";
    LandingTemplateGql["minimal"] = "minimal";
})(LandingTemplateGql || (exports.LandingTemplateGql = LandingTemplateGql = {}));
(0, graphql_1.registerEnumType)(LandingTemplateGql, {
    name: 'LandingTemplate',
    description: 'Which React tree renders the page. Structurally different layouts, not skins of one.',
});
var LandingLocaleGql;
(function (LandingLocaleGql) {
    LandingLocaleGql["ar"] = "ar";
    LandingLocaleGql["en"] = "en";
})(LandingLocaleGql || (exports.LandingLocaleGql = LandingLocaleGql = {}));
(0, graphql_1.registerEnumType)(LandingLocaleGql, {
    name: 'LandingLocale',
    description: 'The language of the OFFER — the ad was written in it and the confirmation call happens in it.',
});
var LandingStatusGql;
(function (LandingStatusGql) {
    LandingStatusGql["pending"] = "pending";
    LandingStatusGql["approved"] = "approved";
    LandingStatusGql["rejected"] = "rejected";
})(LandingStatusGql || (exports.LandingStatusGql = LandingStatusGql = {}));
(0, graphql_1.registerEnumType)(LandingStatusGql, {
    name: 'LandingStatus',
    description: 'The review gate. Only `approved` is reachable from the public web.',
});
var LandingMarket;
(function (LandingMarket) {
    LandingMarket["dropshipping"] = "dropshipping";
    LandingMarket["wholesale"] = "wholesale";
})(LandingMarket || (exports.LandingMarket = LandingMarket = {}));
(0, graphql_1.registerEnumType)(LandingMarket, {
    name: 'LandingMarket',
    description: 'dropshipping = platform stock (shown to sellers as “Marketplace”). wholesale = the merchant’s own (“My Products” / “Services”).',
});
var PixelPlatformGql;
(function (PixelPlatformGql) {
    PixelPlatformGql["tiktok"] = "tiktok";
    PixelPlatformGql["meta"] = "meta";
    PixelPlatformGql["google_ads"] = "google_ads";
    PixelPlatformGql["ga4"] = "ga4";
    PixelPlatformGql["snapchat"] = "snapchat";
    PixelPlatformGql["pinterest"] = "pinterest";
    PixelPlatformGql["linkedin"] = "linkedin";
})(PixelPlatformGql || (exports.PixelPlatformGql = PixelPlatformGql = {}));
(0, graphql_1.registerEnumType)(PixelPlatformGql, { name: 'PixelPlatform' });
let LandingThemeModel = class LandingThemeModel {
    brand;
    brandDeep;
    brandTint;
    cta;
    ctaHover;
    brandDark;
    brandDeepDark;
    brandTintDark;
    ctaDark;
    ctaHoverDark;
};
exports.LandingThemeModel = LandingThemeModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingThemeModel.prototype, "brand", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingThemeModel.prototype, "brandDeep", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingThemeModel.prototype, "brandTint", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingThemeModel.prototype, "cta", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingThemeModel.prototype, "ctaHover", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingThemeModel.prototype, "brandDark", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingThemeModel.prototype, "brandDeepDark", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingThemeModel.prototype, "brandTintDark", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingThemeModel.prototype, "ctaDark", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingThemeModel.prototype, "ctaHoverDark", void 0);
exports.LandingThemeModel = LandingThemeModel = __decorate([
    (0, graphql_1.ObjectType)('LandingTheme')
], LandingThemeModel);
let LandingImageModel = class LandingImageModel {
    url;
    alt;
    width;
    height;
    blurDataURL;
};
exports.LandingImageModel = LandingImageModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingImageModel.prototype, "url", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingImageModel.prototype, "alt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingImageModel.prototype, "width", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingImageModel.prototype, "height", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingImageModel.prototype, "blurDataURL", void 0);
exports.LandingImageModel = LandingImageModel = __decorate([
    (0, graphql_1.ObjectType)('LandingImage')
], LandingImageModel);
let LandingTrustItemModel = class LandingTrustItemModel {
    icon;
    title;
    sub;
};
exports.LandingTrustItemModel = LandingTrustItemModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingTrustItemModel.prototype, "icon", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingTrustItemModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingTrustItemModel.prototype, "sub", void 0);
exports.LandingTrustItemModel = LandingTrustItemModel = __decorate([
    (0, graphql_1.ObjectType)('LandingTrustItem')
], LandingTrustItemModel);
let LandingPaymentModel = class LandingPaymentModel {
    value;
    title;
    sub;
    tag;
};
exports.LandingPaymentModel = LandingPaymentModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPaymentModel.prototype, "value", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPaymentModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPaymentModel.prototype, "sub", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingPaymentModel.prototype, "tag", void 0);
exports.LandingPaymentModel = LandingPaymentModel = __decorate([
    (0, graphql_1.ObjectType)('LandingPayment')
], LandingPaymentModel);
let LandingReviewItemModel = class LandingReviewItemModel {
    name;
    text;
};
exports.LandingReviewItemModel = LandingReviewItemModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingReviewItemModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingReviewItemModel.prototype, "text", void 0);
exports.LandingReviewItemModel = LandingReviewItemModel = __decorate([
    (0, graphql_1.ObjectType)('LandingReviewItem')
], LandingReviewItemModel);
let LandingReviewsModel = class LandingReviewsModel {
    score;
    count;
    items;
};
exports.LandingReviewsModel = LandingReviewsModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingReviewsModel.prototype, "score", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingReviewsModel.prototype, "count", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingReviewItemModel]),
    __metadata("design:type", Array)
], LandingReviewsModel.prototype, "items", void 0);
exports.LandingReviewsModel = LandingReviewsModel = __decorate([
    (0, graphql_1.ObjectType)('LandingReviews')
], LandingReviewsModel);
let LandingDetailBlockModel = class LandingDetailBlockModel {
    icon;
    title;
    html;
};
exports.LandingDetailBlockModel = LandingDetailBlockModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingDetailBlockModel.prototype, "icon", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingDetailBlockModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingDetailBlockModel.prototype, "html", void 0);
exports.LandingDetailBlockModel = LandingDetailBlockModel = __decorate([
    (0, graphql_1.ObjectType)('LandingDetail')
], LandingDetailBlockModel);
let LandingEditorialTierModel = class LandingEditorialTierModel {
    label;
    values;
};
exports.LandingEditorialTierModel = LandingEditorialTierModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingEditorialTierModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], LandingEditorialTierModel.prototype, "values", void 0);
exports.LandingEditorialTierModel = LandingEditorialTierModel = __decorate([
    (0, graphql_1.ObjectType)('LandingEditorialTier')
], LandingEditorialTierModel);
let LandingEditorialFactModel = class LandingEditorialFactModel {
    label;
    value;
};
exports.LandingEditorialFactModel = LandingEditorialFactModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingEditorialFactModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingEditorialFactModel.prototype, "value", void 0);
exports.LandingEditorialFactModel = LandingEditorialFactModel = __decorate([
    (0, graphql_1.ObjectType)('LandingEditorialFact')
], LandingEditorialFactModel);
let LandingEditorialModel = class LandingEditorialModel {
    eyebrow;
    story;
    tiers;
    facts;
};
exports.LandingEditorialModel = LandingEditorialModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingEditorialModel.prototype, "eyebrow", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingEditorialModel.prototype, "story", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingEditorialTierModel]),
    __metadata("design:type", Array)
], LandingEditorialModel.prototype, "tiers", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingEditorialFactModel]),
    __metadata("design:type", Array)
], LandingEditorialModel.prototype, "facts", void 0);
exports.LandingEditorialModel = LandingEditorialModel = __decorate([
    (0, graphql_1.ObjectType)('LandingEditorial')
], LandingEditorialModel);
let LandingFlagsModel = class LandingFlagsModel {
    rail;
    trust;
    urgency;
    reviews;
    details;
    stickyBar;
    tapToForm;
    formFirst;
};
exports.LandingFlagsModel = LandingFlagsModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingFlagsModel.prototype, "rail", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingFlagsModel.prototype, "trust", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingFlagsModel.prototype, "urgency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingFlagsModel.prototype, "reviews", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingFlagsModel.prototype, "details", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingFlagsModel.prototype, "stickyBar", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingFlagsModel.prototype, "tapToForm", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingFlagsModel.prototype, "formFirst", void 0);
exports.LandingFlagsModel = LandingFlagsModel = __decorate([
    (0, graphql_1.ObjectType)('LandingFlags')
], LandingFlagsModel);
let LandingCopyModel = class LandingCopyModel {
    orderTitle;
    orderPill;
    urgencyLabel;
    submit;
    tapHint;
    barCta;
};
exports.LandingCopyModel = LandingCopyModel;
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingCopyModel.prototype, "orderTitle", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingCopyModel.prototype, "orderPill", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingCopyModel.prototype, "urgencyLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingCopyModel.prototype, "submit", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingCopyModel.prototype, "tapHint", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingCopyModel.prototype, "barCta", void 0);
exports.LandingCopyModel = LandingCopyModel = __decorate([
    (0, graphql_1.ObjectType)('LandingCopy')
], LandingCopyModel);
let LandingPixelModel = class LandingPixelModel {
    platform;
    id;
    label;
};
exports.LandingPixelModel = LandingPixelModel;
__decorate([
    (0, graphql_1.Field)(() => PixelPlatformGql),
    __metadata("design:type", String)
], LandingPixelModel.prototype, "platform", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPixelModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingPixelModel.prototype, "label", void 0);
exports.LandingPixelModel = LandingPixelModel = __decorate([
    (0, graphql_1.ObjectType)('LandingPixel')
], LandingPixelModel);
let LandingOfferModel = class LandingOfferModel {
    qty;
    total;
    label;
};
exports.LandingOfferModel = LandingOfferModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingOfferModel.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingOfferModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingOfferModel.prototype, "label", void 0);
exports.LandingOfferModel = LandingOfferModel = __decorate([
    (0, graphql_1.ObjectType)('LandingOffer')
], LandingOfferModel);
let LandingStoreLinkModel = class LandingStoreLinkModel {
    slug;
    name;
};
exports.LandingStoreLinkModel = LandingStoreLinkModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingStoreLinkModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingStoreLinkModel.prototype, "name", void 0);
exports.LandingStoreLinkModel = LandingStoreLinkModel = __decorate([
    (0, graphql_1.ObjectType)('LandingStoreLink')
], LandingStoreLinkModel);
let LandingSkuModel = class LandingSkuModel {
    id;
    code;
    varietyKey;
    selection;
    price;
    compareAtPrice;
    inStock;
    imageIndex;
};
exports.LandingSkuModel = LandingSkuModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingSkuModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingSkuModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingSkuModel.prototype, "varietyKey", void 0);
__decorate([
    (0, graphql_1.Field)(() => [catalog_models_1.SkuSelectionModel]),
    __metadata("design:type", Array)
], LandingSkuModel.prototype, "selection", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.MoneyModel),
    __metadata("design:type", catalog_models_1.MoneyModel)
], LandingSkuModel.prototype, "price", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.MoneyModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingSkuModel.prototype, "compareAtPrice", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingSkuModel.prototype, "inStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], LandingSkuModel.prototype, "imageIndex", void 0);
exports.LandingSkuModel = LandingSkuModel = __decorate([
    (0, graphql_1.ObjectType)('LandingSku')
], LandingSkuModel);
let LandingPublicModel = class LandingPublicModel {
    id;
    slug;
    template;
    locale;
    merchantName;
    merchantMark;
    theme;
    title;
    badge;
    images;
    varieties;
    skus;
    trust;
    payments;
    cities;
    phoneCodes;
    defaultPhoneCode;
    reviews;
    details;
    editorial;
    footerHtml;
    offerEndsAt;
    freeShipping;
    flags;
    copy;
    pixels;
    offers;
    whatsapp;
    thankYouMessage;
    store;
};
exports.LandingPublicModel = LandingPublicModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPublicModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPublicModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingTemplateGql),
    __metadata("design:type", String)
], LandingPublicModel.prototype, "template", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingLocaleGql),
    __metadata("design:type", String)
], LandingPublicModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPublicModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPublicModel.prototype, "merchantMark", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingThemeModel),
    __metadata("design:type", LandingThemeModel)
], LandingPublicModel.prototype, "theme", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPublicModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingPublicModel.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingImageModel]),
    __metadata("design:type", Array)
], LandingPublicModel.prototype, "images", void 0);
__decorate([
    (0, graphql_1.Field)(() => [catalog_models_1.VarietyGroupModel]),
    __metadata("design:type", Array)
], LandingPublicModel.prototype, "varieties", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingSkuModel]),
    __metadata("design:type", Array)
], LandingPublicModel.prototype, "skus", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingTrustItemModel]),
    __metadata("design:type", Array)
], LandingPublicModel.prototype, "trust", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingPaymentModel]),
    __metadata("design:type", Array)
], LandingPublicModel.prototype, "payments", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], LandingPublicModel.prototype, "cities", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], LandingPublicModel.prototype, "phoneCodes", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPublicModel.prototype, "defaultPhoneCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingReviewsModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingPublicModel.prototype, "reviews", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingDetailBlockModel]),
    __metadata("design:type", Array)
], LandingPublicModel.prototype, "details", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingEditorialModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingPublicModel.prototype, "editorial", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPublicModel.prototype, "footerHtml", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingPublicModel.prototype, "offerEndsAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingPublicModel.prototype, "freeShipping", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingFlagsModel),
    __metadata("design:type", LandingFlagsModel)
], LandingPublicModel.prototype, "flags", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingCopyModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingPublicModel.prototype, "copy", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingPixelModel]),
    __metadata("design:type", Array)
], LandingPublicModel.prototype, "pixels", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingOfferModel]),
    __metadata("design:type", Array)
], LandingPublicModel.prototype, "offers", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingPublicModel.prototype, "whatsapp", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingPublicModel.prototype, "thankYouMessage", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingStoreLinkModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingPublicModel.prototype, "store", void 0);
exports.LandingPublicModel = LandingPublicModel = __decorate([
    (0, graphql_1.ObjectType)('LandingPage')
], LandingPublicModel);
let LandingOrderInput = class LandingOrderInput {
    landingPageId;
    skuCode;
    quantity;
    fullName;
    phoneCode;
    phone;
    city;
    address;
    paymentMethod;
    idempotencyKey;
    captchaToken;
    deviceId;
    fingerprint;
    utm;
};
exports.LandingOrderInput = LandingOrderInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(7),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "landingPageId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "skuCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(20),
    __metadata("design:type", Number)
], LandingOrderInput.prototype, "quantity", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "fullName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(6),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "phoneCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "city", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "address", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "paymentMethod", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "idempotencyKey", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2048),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "captchaToken", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^[A-Za-z0-9-]{16,64}$/),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "deviceId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^[a-f0-9]{16,64}$/),
    __metadata("design:type", String)
], LandingOrderInput.prototype, "fingerprint", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingUtmInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(12),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingUtmInput),
    __metadata("design:type", Array)
], LandingOrderInput.prototype, "utm", void 0);
exports.LandingOrderInput = LandingOrderInput = __decorate([
    (0, graphql_1.InputType)('LandingOrderInput')
], LandingOrderInput);
let LandingUtmInput = class LandingUtmInput {
    key;
    value;
};
exports.LandingUtmInput = LandingUtmInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], LandingUtmInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], LandingUtmInput.prototype, "value", void 0);
exports.LandingUtmInput = LandingUtmInput = __decorate([
    (0, graphql_1.InputType)('LandingUtmInput')
], LandingUtmInput);
let LandingLeadInput = class LandingLeadInput {
    landingPageId;
    sessionKey;
    fullName;
    phoneCode;
    phone;
    city;
    address;
    skuCode;
    quantity = 1;
    deviceId;
    utm;
};
exports.LandingLeadInput = LandingLeadInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(7),
    __metadata("design:type", String)
], LandingLeadInput.prototype, "landingPageId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsUUID)('4'),
    __metadata("design:type", String)
], LandingLeadInput.prototype, "sessionKey", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], LandingLeadInput.prototype, "fullName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(6),
    __metadata("design:type", String)
], LandingLeadInput.prototype, "phoneCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], LandingLeadInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], LandingLeadInput.prototype, "city", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], LandingLeadInput.prototype, "address", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], LandingLeadInput.prototype, "skuCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(20),
    __metadata("design:type", Number)
], LandingLeadInput.prototype, "quantity", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^[A-Za-z0-9-]{16,64}$/),
    __metadata("design:type", String)
], LandingLeadInput.prototype, "deviceId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingUtmInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(12),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingUtmInput),
    __metadata("design:type", Array)
], LandingLeadInput.prototype, "utm", void 0);
exports.LandingLeadInput = LandingLeadInput = __decorate([
    (0, graphql_1.InputType)('LandingLeadInput')
], LandingLeadInput);
let LandingOrderResultModel = class LandingOrderResultModel {
    id;
    duplicate;
};
exports.LandingOrderResultModel = LandingOrderResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingOrderResultModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingOrderResultModel.prototype, "duplicate", void 0);
exports.LandingOrderResultModel = LandingOrderResultModel = __decorate([
    (0, graphql_1.ObjectType)('LandingOrderResult')
], LandingOrderResultModel);
let LandingRowModel = class LandingRowModel {
    id;
    slug;
    title;
    status;
    template;
    locale;
    market;
    productId;
    productTitle;
    productThumbnail;
    countryId;
    countryName;
    countryCode;
    flagSvg;
    merchantId;
    merchantName;
    priceFrom;
    ordersCount;
    lastOrderAt;
    publishedAt;
    rejectionReason;
    publicUrl;
    hasDraftPending;
    draftRejectionReason;
    createdAt;
    updatedAt;
    views30d;
    leads30d;
    orders30d;
    revenue30d;
    openLeads;
    storeVisible;
};
exports.LandingRowModel = LandingRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], LandingRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingRowModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingRowModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingStatusGql),
    __metadata("design:type", String)
], LandingRowModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingTemplateGql),
    __metadata("design:type", String)
], LandingRowModel.prototype, "template", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingLocaleGql),
    __metadata("design:type", String)
], LandingRowModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingMarket),
    __metadata("design:type", String)
], LandingRowModel.prototype, "market", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingRowModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingRowModel.prototype, "productTitle", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingRowModel.prototype, "productThumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingRowModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingRowModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingRowModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingRowModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingRowModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingRowModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.MoneyModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingRowModel.prototype, "priceFrom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingRowModel.prototype, "ordersCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingRowModel.prototype, "lastOrderAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingRowModel.prototype, "publishedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingRowModel.prototype, "rejectionReason", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingRowModel.prototype, "publicUrl", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingRowModel.prototype, "hasDraftPending", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingRowModel.prototype, "draftRejectionReason", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingRowModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingRowModel.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingRowModel.prototype, "views30d", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingRowModel.prototype, "leads30d", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingRowModel.prototype, "orders30d", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingRowModel.prototype, "revenue30d", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingRowModel.prototype, "openLeads", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingRowModel.prototype, "storeVisible", void 0);
exports.LandingRowModel = LandingRowModel = __decorate([
    (0, graphql_1.ObjectType)('LandingRow')
], LandingRowModel);
let LandingPageListModel = class LandingPageListModel {
    rows;
    pageInfo;
};
exports.LandingPageListModel = LandingPageListModel;
__decorate([
    (0, graphql_1.Field)(() => [LandingRowModel]),
    __metadata("design:type", Array)
], LandingPageListModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], LandingPageListModel.prototype, "pageInfo", void 0);
exports.LandingPageListModel = LandingPageListModel = __decorate([
    (0, graphql_1.ObjectType)('LandingPageList')
], LandingPageListModel);
let LandingListArgs = class LandingListArgs {
    page = 1;
    perPage = 25;
    search;
    status;
    market;
    template;
    countryId;
    userId;
};
exports.LandingListArgs = LandingListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10_000),
    __metadata("design:type", Number)
], LandingListArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], LandingListArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], LandingListArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingStatusGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(LandingStatusGql),
    __metadata("design:type", String)
], LandingListArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingMarket, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(LandingMarket),
    __metadata("design:type", String)
], LandingListArgs.prototype, "market", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingTemplateGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(LandingTemplateGql),
    __metadata("design:type", String)
], LandingListArgs.prototype, "template", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], LandingListArgs.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], LandingListArgs.prototype, "userId", void 0);
exports.LandingListArgs = LandingListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], LandingListArgs);
let LandingEditorSkuModel = class LandingEditorSkuModel {
    skuId;
    code;
    varietyKey;
    varietyLabel;
    price;
    compareAtPrice;
    imageIndex;
    stock;
    inStock;
    suggestedMin;
    suggestedMax;
    floor;
};
exports.LandingEditorSkuModel = LandingEditorSkuModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingEditorSkuModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingEditorSkuModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingEditorSkuModel.prototype, "varietyKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingEditorSkuModel.prototype, "varietyLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingEditorSkuModel.prototype, "price", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingEditorSkuModel.prototype, "compareAtPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], LandingEditorSkuModel.prototype, "imageIndex", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingEditorSkuModel.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingEditorSkuModel.prototype, "inStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingEditorSkuModel.prototype, "suggestedMin", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingEditorSkuModel.prototype, "suggestedMax", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingEditorSkuModel.prototype, "floor", void 0);
exports.LandingEditorSkuModel = LandingEditorSkuModel = __decorate([
    (0, graphql_1.ObjectType)('LandingPageSku')
], LandingEditorSkuModel);
let LandingDetailModel = class LandingDetailModel {
    row;
    draftSlug;
    theme;
    badge;
    merchantName;
    merchantMark;
    images;
    trust;
    payments;
    details;
    reviews;
    editorial;
    flags;
    copy;
    footerHtml;
    offerEndsAt;
    freeShipping;
    pixels;
    feeProfileId;
    currencyCode;
    currencySymbol;
    skus;
    varieties;
    offers;
    whatsapp;
    thankYouMessage;
};
exports.LandingDetailModel = LandingDetailModel;
__decorate([
    (0, graphql_1.Field)(() => LandingRowModel),
    __metadata("design:type", LandingRowModel)
], LandingDetailModel.prototype, "row", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingDetailModel.prototype, "draftSlug", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingThemeModel),
    __metadata("design:type", LandingThemeModel)
], LandingDetailModel.prototype, "theme", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingDetailModel.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingDetailModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingDetailModel.prototype, "merchantMark", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingImageModel]),
    __metadata("design:type", Array)
], LandingDetailModel.prototype, "images", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingTrustItemModel]),
    __metadata("design:type", Array)
], LandingDetailModel.prototype, "trust", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingPaymentModel]),
    __metadata("design:type", Array)
], LandingDetailModel.prototype, "payments", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingDetailBlockModel]),
    __metadata("design:type", Array)
], LandingDetailModel.prototype, "details", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingReviewsModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingDetailModel.prototype, "reviews", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingEditorialModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingDetailModel.prototype, "editorial", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingFlagsModel),
    __metadata("design:type", LandingFlagsModel)
], LandingDetailModel.prototype, "flags", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingCopyModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingDetailModel.prototype, "copy", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingDetailModel.prototype, "footerHtml", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingDetailModel.prototype, "offerEndsAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingDetailModel.prototype, "freeShipping", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingPixelModel]),
    __metadata("design:type", Array)
], LandingDetailModel.prototype, "pixels", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], LandingDetailModel.prototype, "feeProfileId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingDetailModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingDetailModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingEditorSkuModel]),
    __metadata("design:type", Array)
], LandingDetailModel.prototype, "skus", void 0);
__decorate([
    (0, graphql_1.Field)(() => [catalog_models_1.VarietyGroupModel]),
    __metadata("design:type", Array)
], LandingDetailModel.prototype, "varieties", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingOfferModel]),
    __metadata("design:type", Array)
], LandingDetailModel.prototype, "offers", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingDetailModel.prototype, "whatsapp", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingDetailModel.prototype, "thankYouMessage", void 0);
exports.LandingDetailModel = LandingDetailModel = __decorate([
    (0, graphql_1.ObjectType)('LandingPageDetail')
], LandingDetailModel);
let LandingThemeInput = class LandingThemeInput {
    brand;
    brandDeep;
    brandTint;
    cta;
    ctaHover;
    brandDark;
    brandDeepDark;
    brandTintDark;
    ctaDark;
    ctaHoverDark;
};
exports.LandingThemeInput = LandingThemeInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], LandingThemeInput.prototype, "brand", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], LandingThemeInput.prototype, "brandDeep", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], LandingThemeInput.prototype, "brandTint", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], LandingThemeInput.prototype, "cta", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], LandingThemeInput.prototype, "ctaHover", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], LandingThemeInput.prototype, "brandDark", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], LandingThemeInput.prototype, "brandDeepDark", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], LandingThemeInput.prototype, "brandTintDark", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], LandingThemeInput.prototype, "ctaDark", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsHexColor)(),
    __metadata("design:type", String)
], LandingThemeInput.prototype, "ctaHoverDark", void 0);
exports.LandingThemeInput = LandingThemeInput = __decorate([
    (0, graphql_1.InputType)()
], LandingThemeInput);
let LandingImageInput = class LandingImageInput {
    url;
    alt;
};
exports.LandingImageInput = LandingImageInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1024),
    __metadata("design:type", String)
], LandingImageInput.prototype, "url", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], LandingImageInput.prototype, "alt", void 0);
exports.LandingImageInput = LandingImageInput = __decorate([
    (0, graphql_1.InputType)()
], LandingImageInput);
let LandingTrustItemInput = class LandingTrustItemInput {
    icon;
    title;
    sub;
};
exports.LandingTrustItemInput = LandingTrustItemInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], LandingTrustItemInput.prototype, "icon", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], LandingTrustItemInput.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], LandingTrustItemInput.prototype, "sub", void 0);
exports.LandingTrustItemInput = LandingTrustItemInput = __decorate([
    (0, graphql_1.InputType)()
], LandingTrustItemInput);
let LandingPaymentInput = class LandingPaymentInput {
    value;
    title;
    sub;
    tag;
};
exports.LandingPaymentInput = LandingPaymentInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], LandingPaymentInput.prototype, "value", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], LandingPaymentInput.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], LandingPaymentInput.prototype, "sub", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], LandingPaymentInput.prototype, "tag", void 0);
exports.LandingPaymentInput = LandingPaymentInput = __decorate([
    (0, graphql_1.InputType)()
], LandingPaymentInput);
let LandingReviewItemInput = class LandingReviewItemInput {
    name;
    text;
};
exports.LandingReviewItemInput = LandingReviewItemInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], LandingReviewItemInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], LandingReviewItemInput.prototype, "text", void 0);
exports.LandingReviewItemInput = LandingReviewItemInput = __decorate([
    (0, graphql_1.InputType)()
], LandingReviewItemInput);
let LandingReviewsInput = class LandingReviewsInput {
    score;
    count;
    items;
};
exports.LandingReviewsInput = LandingReviewsInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(8),
    __metadata("design:type", String)
], LandingReviewsInput.prototype, "score", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(16),
    __metadata("design:type", String)
], LandingReviewsInput.prototype, "count", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingReviewItemInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(20),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingReviewItemInput),
    __metadata("design:type", Array)
], LandingReviewsInput.prototype, "items", void 0);
exports.LandingReviewsInput = LandingReviewsInput = __decorate([
    (0, graphql_1.InputType)()
], LandingReviewsInput);
let LandingDetailBlockInput = class LandingDetailBlockInput {
    icon;
    title;
    html;
};
exports.LandingDetailBlockInput = LandingDetailBlockInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], LandingDetailBlockInput.prototype, "icon", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], LandingDetailBlockInput.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(8000),
    __metadata("design:type", String)
], LandingDetailBlockInput.prototype, "html", void 0);
exports.LandingDetailBlockInput = LandingDetailBlockInput = __decorate([
    (0, graphql_1.InputType)()
], LandingDetailBlockInput);
let LandingEditorialTierInput = class LandingEditorialTierInput {
    label;
    values;
};
exports.LandingEditorialTierInput = LandingEditorialTierInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], LandingEditorialTierInput.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(12),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.MaxLength)(80, { each: true }),
    __metadata("design:type", Array)
], LandingEditorialTierInput.prototype, "values", void 0);
exports.LandingEditorialTierInput = LandingEditorialTierInput = __decorate([
    (0, graphql_1.InputType)()
], LandingEditorialTierInput);
let LandingEditorialFactInput = class LandingEditorialFactInput {
    label;
    value;
};
exports.LandingEditorialFactInput = LandingEditorialFactInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], LandingEditorialFactInput.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], LandingEditorialFactInput.prototype, "value", void 0);
exports.LandingEditorialFactInput = LandingEditorialFactInput = __decorate([
    (0, graphql_1.InputType)()
], LandingEditorialFactInput);
let LandingEditorialInput = class LandingEditorialInput {
    eyebrow;
    story;
    tiers;
    facts;
};
exports.LandingEditorialInput = LandingEditorialInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], LandingEditorialInput.prototype, "eyebrow", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1200),
    __metadata("design:type", String)
], LandingEditorialInput.prototype, "story", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingEditorialTierInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(8),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingEditorialTierInput),
    __metadata("design:type", Array)
], LandingEditorialInput.prototype, "tiers", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingEditorialFactInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(12),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingEditorialFactInput),
    __metadata("design:type", Array)
], LandingEditorialInput.prototype, "facts", void 0);
exports.LandingEditorialInput = LandingEditorialInput = __decorate([
    (0, graphql_1.InputType)()
], LandingEditorialInput);
let LandingFlagsInput = class LandingFlagsInput {
    rail;
    trust;
    urgency;
    reviews;
    details;
    stickyBar;
    tapToForm;
    formFirst;
};
exports.LandingFlagsInput = LandingFlagsInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], LandingFlagsInput.prototype, "rail", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], LandingFlagsInput.prototype, "trust", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], LandingFlagsInput.prototype, "urgency", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], LandingFlagsInput.prototype, "reviews", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], LandingFlagsInput.prototype, "details", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], LandingFlagsInput.prototype, "stickyBar", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], LandingFlagsInput.prototype, "tapToForm", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], LandingFlagsInput.prototype, "formFirst", void 0);
exports.LandingFlagsInput = LandingFlagsInput = __decorate([
    (0, graphql_1.InputType)()
], LandingFlagsInput);
let LandingCopyInput = class LandingCopyInput {
    orderTitle;
    orderPill;
    urgencyLabel;
    submit;
    tapHint;
    barCta;
};
exports.LandingCopyInput = LandingCopyInput;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], LandingCopyInput.prototype, "orderTitle", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], LandingCopyInput.prototype, "orderPill", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], LandingCopyInput.prototype, "urgencyLabel", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], LandingCopyInput.prototype, "submit", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], LandingCopyInput.prototype, "tapHint", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], LandingCopyInput.prototype, "barCta", void 0);
exports.LandingCopyInput = LandingCopyInput = __decorate([
    (0, graphql_1.InputType)()
], LandingCopyInput);
let LandingPixelInput = class LandingPixelInput {
    platform;
    id;
    label;
};
exports.LandingPixelInput = LandingPixelInput;
__decorate([
    (0, graphql_1.Field)(() => PixelPlatformGql),
    (0, class_validator_1.IsEnum)(PixelPlatformGql),
    __metadata("design:type", String)
], LandingPixelInput.prototype, "platform", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    (0, class_validator_1.Matches)(/^[A-Za-z0-9_-]+$/, { message: 'A pixel id has no spaces or punctuation.' }),
    __metadata("design:type", String)
], LandingPixelInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    (0, class_validator_1.Matches)(/^[A-Za-z0-9_-]+$/, { message: 'A conversion label has no spaces or punctuation.' }),
    __metadata("design:type", String)
], LandingPixelInput.prototype, "label", void 0);
exports.LandingPixelInput = LandingPixelInput = __decorate([
    (0, graphql_1.InputType)()
], LandingPixelInput);
let LandingSkuPriceInput = class LandingSkuPriceInput {
    skuId;
    price;
    compareAtPrice;
    imageIndex;
};
exports.LandingSkuPriceInput = LandingSkuPriceInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], LandingSkuPriceInput.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsNumberString)({ no_symbols: false }),
    __metadata("design:type", String)
], LandingSkuPriceInput.prototype, "price", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], LandingSkuPriceInput.prototype, "compareAtPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(60),
    __metadata("design:type", Number)
], LandingSkuPriceInput.prototype, "imageIndex", void 0);
exports.LandingSkuPriceInput = LandingSkuPriceInput = __decorate([
    (0, graphql_1.InputType)()
], LandingSkuPriceInput);
let LandingOfferInput = class LandingOfferInput {
    qty;
    total;
    label;
};
exports.LandingOfferInput = LandingOfferInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(2),
    (0, class_validator_1.Max)(20),
    __metadata("design:type", Number)
], LandingOfferInput.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], LandingOfferInput.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(30),
    __metadata("design:type", String)
], LandingOfferInput.prototype, "label", void 0);
exports.LandingOfferInput = LandingOfferInput = __decorate([
    (0, graphql_1.InputType)()
], LandingOfferInput);
let SaveLandingPageInput = class SaveLandingPageInput {
    id;
    merchantId;
    market;
    productId;
    countryId;
    feeProfileId;
    slug;
    template;
    locale;
    title;
    badge;
    merchantName;
    merchantMark;
    theme;
    images;
    trust;
    payments;
    details;
    reviews;
    editorial;
    flags;
    copy;
    footerHtml;
    offerEndsAt;
    freeShipping;
    offers;
    whatsapp;
    thankYouMessage;
    pixels;
    skus;
    publish = false;
};
exports.SaveLandingPageInput = SaveLandingPageInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(7),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingMarket),
    (0, class_validator_1.IsEnum)(LandingMarket),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "market", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], SaveLandingPageInput.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], SaveLandingPageInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], SaveLandingPageInput.prototype, "feeProfileId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingTemplateGql),
    (0, class_validator_1.IsEnum)(LandingTemplateGql),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "template", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingLocaleGql),
    (0, class_validator_1.IsEnum)(LandingLocaleGql),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(3),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(2),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(2),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "merchantMark", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingThemeInput),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => LandingThemeInput),
    __metadata("design:type", LandingThemeInput)
], SaveLandingPageInput.prototype, "theme", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingImageInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(20),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingImageInput),
    __metadata("design:type", Array)
], SaveLandingPageInput.prototype, "images", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingTrustItemInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(6),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingTrustItemInput),
    __metadata("design:type", Array)
], SaveLandingPageInput.prototype, "trust", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingPaymentInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(6),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingPaymentInput),
    __metadata("design:type", Array)
], SaveLandingPageInput.prototype, "payments", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingDetailBlockInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(12),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingDetailBlockInput),
    __metadata("design:type", Array)
], SaveLandingPageInput.prototype, "details", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingReviewsInput, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => LandingReviewsInput),
    __metadata("design:type", LandingReviewsInput)
], SaveLandingPageInput.prototype, "reviews", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingEditorialInput, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => LandingEditorialInput),
    __metadata("design:type", LandingEditorialInput)
], SaveLandingPageInput.prototype, "editorial", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingFlagsInput),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => LandingFlagsInput),
    __metadata("design:type", LandingFlagsInput)
], SaveLandingPageInput.prototype, "flags", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingCopyInput, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => LandingCopyInput),
    __metadata("design:type", LandingCopyInput)
], SaveLandingPageInput.prototype, "copy", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2000),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "footerHtml", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsISO8601)(),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "offerEndsAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveLandingPageInput.prototype, "freeShipping", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingOfferInput], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(5),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingOfferInput),
    __metadata("design:type", Array)
], SaveLandingPageInput.prototype, "offers", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(24),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "whatsapp", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], SaveLandingPageInput.prototype, "thankYouMessage", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingPixelInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(landing_pixels_1.PIXEL_PLATFORMS.length),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingPixelInput),
    __metadata("design:type", Array)
], SaveLandingPageInput.prototype, "pixels", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingSkuPriceInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => LandingSkuPriceInput),
    __metadata("design:type", Array)
], SaveLandingPageInput.prototype, "skus", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], SaveLandingPageInput.prototype, "publish", void 0);
exports.SaveLandingPageInput = SaveLandingPageInput = __decorate([
    (0, graphql_1.InputType)('SaveLandingPageInput')
], SaveLandingPageInput);
let LandingPickerOptionModel = class LandingPickerOptionModel {
    id;
    name;
};
exports.LandingPickerOptionModel = LandingPickerOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingPickerOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingPickerOptionModel.prototype, "name", void 0);
exports.LandingPickerOptionModel = LandingPickerOptionModel = __decorate([
    (0, graphql_1.ObjectType)('LandingProductCard')
], LandingPickerOptionModel);
let LandingPickerFiltersModel = class LandingPickerFiltersModel {
    countries;
    categories;
};
exports.LandingPickerFiltersModel = LandingPickerFiltersModel;
__decorate([
    (0, graphql_1.Field)(() => [LandingPickerOptionModel]),
    __metadata("design:type", Array)
], LandingPickerFiltersModel.prototype, "countries", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingPickerOptionModel]),
    __metadata("design:type", Array)
], LandingPickerFiltersModel.prototype, "categories", void 0);
exports.LandingPickerFiltersModel = LandingPickerFiltersModel = __decorate([
    (0, graphql_1.ObjectType)()
], LandingPickerFiltersModel);
let LandingProductCardModel = class LandingProductCardModel {
    id;
    slug;
    title;
    thumbnail;
    badge;
    countryId;
    countryCode;
    countryName;
    flagSvg;
    skuCount;
    inStock;
    traderPrice;
    suggestedPrice;
    commission;
    priceOnRequest;
    hasMore;
};
exports.LandingProductCardModel = LandingProductCardModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingProductCardModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingProductCardModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingProductCardModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingProductCardModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingProductCardModel.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingProductCardModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingProductCardModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingProductCardModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingProductCardModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingProductCardModel.prototype, "skuCount", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingProductCardModel.prototype, "inStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.MoneyModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingProductCardModel.prototype, "traderPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.MoneyModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingProductCardModel.prototype, "suggestedPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => catalog_models_1.MoneyModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingProductCardModel.prototype, "commission", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingProductCardModel.prototype, "priceOnRequest", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingProductCardModel.prototype, "hasMore", void 0);
exports.LandingProductCardModel = LandingProductCardModel = __decorate([
    (0, graphql_1.ObjectType)()
], LandingProductCardModel);
let LandingProductSearchArgs = class LandingProductSearchArgs {
    search;
    countryId;
    categoryId;
    market;
    page;
    merchantId;
};
exports.LandingProductSearchArgs = LandingProductSearchArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], LandingProductSearchArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], LandingProductSearchArgs.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], LandingProductSearchArgs.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingMarket),
    (0, class_validator_1.IsEnum)(LandingMarket),
    __metadata("design:type", String)
], LandingProductSearchArgs.prototype, "market", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(1000),
    __metadata("design:type", Number)
], LandingProductSearchArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], LandingProductSearchArgs.prototype, "merchantId", void 0);
exports.LandingProductSearchArgs = LandingProductSearchArgs = __decorate([
    (0, graphql_1.ArgsType)()
], LandingProductSearchArgs);
let LandingSeedArgs = class LandingSeedArgs {
    productId;
    countryId;
    market;
    locale;
    template;
    merchantId;
};
exports.LandingSeedArgs = LandingSeedArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], LandingSeedArgs.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], LandingSeedArgs.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingMarket),
    (0, class_validator_1.IsEnum)(LandingMarket),
    __metadata("design:type", String)
], LandingSeedArgs.prototype, "market", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingLocaleGql),
    (0, class_validator_1.IsEnum)(LandingLocaleGql),
    __metadata("design:type", String)
], LandingSeedArgs.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingTemplateGql),
    (0, class_validator_1.IsEnum)(LandingTemplateGql),
    __metadata("design:type", String)
], LandingSeedArgs.prototype, "template", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], LandingSeedArgs.prototype, "merchantId", void 0);
exports.LandingSeedArgs = LandingSeedArgs = __decorate([
    (0, graphql_1.ArgsType)()
], LandingSeedArgs);
let LandingSeedModel = class LandingSeedModel {
    slug;
    title;
    badge;
    merchantName;
    merchantMark;
    theme;
    images;
    trust;
    payments;
    details;
    editorial;
    flags;
    footerHtml;
    freeShipping;
    currencyCode;
    currencySymbol;
    feeProfileId;
    skus;
    varieties;
    countries;
};
exports.LandingSeedModel = LandingSeedModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingSeedModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingSeedModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingSeedModel.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingSeedModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingSeedModel.prototype, "merchantMark", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingThemeModel),
    __metadata("design:type", LandingThemeModel)
], LandingSeedModel.prototype, "theme", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingImageModel]),
    __metadata("design:type", Array)
], LandingSeedModel.prototype, "images", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingTrustItemModel]),
    __metadata("design:type", Array)
], LandingSeedModel.prototype, "trust", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingPaymentModel]),
    __metadata("design:type", Array)
], LandingSeedModel.prototype, "payments", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingDetailBlockModel]),
    __metadata("design:type", Array)
], LandingSeedModel.prototype, "details", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingEditorialModel, { nullable: true }),
    __metadata("design:type", Object)
], LandingSeedModel.prototype, "editorial", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingFlagsModel),
    __metadata("design:type", LandingFlagsModel)
], LandingSeedModel.prototype, "flags", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingSeedModel.prototype, "footerHtml", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], LandingSeedModel.prototype, "freeShipping", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingSeedModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingSeedModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], LandingSeedModel.prototype, "feeProfileId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingEditorSkuModel]),
    __metadata("design:type", Array)
], LandingSeedModel.prototype, "skus", void 0);
__decorate([
    (0, graphql_1.Field)(() => [catalog_models_1.VarietyGroupModel]),
    __metadata("design:type", Array)
], LandingSeedModel.prototype, "varieties", void 0);
__decorate([
    (0, graphql_1.Field)(() => [LandingCountryOptionModel]),
    __metadata("design:type", Array)
], LandingSeedModel.prototype, "countries", void 0);
exports.LandingSeedModel = LandingSeedModel = __decorate([
    (0, graphql_1.ObjectType)('LandingSeed')
], LandingSeedModel);
let LandingCountryOptionModel = class LandingCountryOptionModel {
    id;
    name;
    code;
    flagSvg;
    currencyCode;
};
exports.LandingCountryOptionModel = LandingCountryOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingCountryOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingCountryOptionModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingCountryOptionModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingCountryOptionModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingCountryOptionModel.prototype, "currencyCode", void 0);
exports.LandingCountryOptionModel = LandingCountryOptionModel = __decorate([
    (0, graphql_1.ObjectType)('LandingCountryOption')
], LandingCountryOptionModel);
let ReviewLandingPageInput = class ReviewLandingPageInput {
    id;
    status;
    reason;
};
exports.ReviewLandingPageInput = ReviewLandingPageInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(7),
    __metadata("design:type", String)
], ReviewLandingPageInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingStatusGql),
    (0, class_validator_1.IsEnum)(LandingStatusGql),
    __metadata("design:type", String)
], ReviewLandingPageInput.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], ReviewLandingPageInput.prototype, "reason", void 0);
exports.ReviewLandingPageInput = ReviewLandingPageInput = __decorate([
    (0, graphql_1.InputType)('ReviewLandingPageInput')
], ReviewLandingPageInput);
var LandingLeadStatusGql;
(function (LandingLeadStatusGql) {
    LandingLeadStatusGql["open"] = "open";
    LandingLeadStatusGql["converted"] = "converted";
    LandingLeadStatusGql["dismissed"] = "dismissed";
})(LandingLeadStatusGql || (exports.LandingLeadStatusGql = LandingLeadStatusGql = {}));
(0, graphql_1.registerEnumType)(LandingLeadStatusGql, { name: 'LandingLeadStatus' });
let LandingLeadModel = class LandingLeadModel {
    id;
    landingPageId;
    pageTitle;
    pageSlug;
    fullName;
    phone;
    city;
    address;
    quantity;
    varietyCode;
    status;
    orderId;
    merchantName;
    createdAt;
    updatedAt;
};
exports.LandingLeadModel = LandingLeadModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], LandingLeadModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingLeadModel.prototype, "landingPageId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingLeadModel.prototype, "pageTitle", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingLeadModel.prototype, "pageSlug", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingLeadModel.prototype, "fullName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingLeadModel.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingLeadModel.prototype, "city", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingLeadModel.prototype, "address", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], LandingLeadModel.prototype, "quantity", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingLeadModel.prototype, "varietyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingLeadStatusGql),
    __metadata("design:type", String)
], LandingLeadModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingLeadModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], LandingLeadModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingLeadModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingLeadModel.prototype, "updatedAt", void 0);
exports.LandingLeadModel = LandingLeadModel = __decorate([
    (0, graphql_1.ObjectType)('LandingLead')
], LandingLeadModel);
let LandingLeadListModel = class LandingLeadListModel {
    rows;
    pageInfo;
};
exports.LandingLeadListModel = LandingLeadListModel;
__decorate([
    (0, graphql_1.Field)(() => [LandingLeadModel]),
    __metadata("design:type", Array)
], LandingLeadListModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], LandingLeadListModel.prototype, "pageInfo", void 0);
exports.LandingLeadListModel = LandingLeadListModel = __decorate([
    (0, graphql_1.ObjectType)('LandingLeadList')
], LandingLeadListModel);
let LandingLeadArgs = class LandingLeadArgs {
    page = 1;
    perPage = 25;
    status;
    landingPageId;
    merchantId;
};
exports.LandingLeadArgs = LandingLeadArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10_000),
    __metadata("design:type", Number)
], LandingLeadArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], LandingLeadArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)(() => LandingLeadStatusGql, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(LandingLeadStatusGql),
    __metadata("design:type", String)
], LandingLeadArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(7),
    __metadata("design:type", String)
], LandingLeadArgs.prototype, "landingPageId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], LandingLeadArgs.prototype, "merchantId", void 0);
exports.LandingLeadArgs = LandingLeadArgs = __decorate([
    (0, graphql_1.ArgsType)()
], LandingLeadArgs);
let LandingLeadConvertModel = class LandingLeadConvertModel {
    orderId;
};
exports.LandingLeadConvertModel = LandingLeadConvertModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], LandingLeadConvertModel.prototype, "orderId", void 0);
exports.LandingLeadConvertModel = LandingLeadConvertModel = __decorate([
    (0, graphql_1.ObjectType)('LandingLeadConvert')
], LandingLeadConvertModel);
//# sourceMappingURL=landing.models.js.map