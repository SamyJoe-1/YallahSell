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
exports.AdminProductSkuModel = exports.ProductStatusModel = exports.ProductTransitionModel = exports.AdminBannerPageModel = exports.AdminBannerRowModel = exports.AdminCollectionPageModel = exports.AdminCollectionRowModel = exports.AdminCategoryPageModel = exports.AdminCategoryRowModel = exports.BulkArchiveOpSummaryModel = exports.BulkArchiveOpResultModel = exports.AdminArchivePageModel = exports.PurgePreviewModel = exports.PurgeBlockerModel = exports.ArchiveBatchModel = exports.ArchiveResultModel = exports.DeletePreviewModel = exports.StepCountModel = exports.ExportJobModel = exports.AdminPermissionPageModel = exports.AdminPermissionRowModel = exports.AdminRolePageModel = exports.AdminRoleRowModel = exports.AdminLanePageModel = exports.AdminLaneRowModel = exports.AdminLaneOriginModel = exports.AdminAreaPageModel = exports.AdminAreaRowModel = exports.AdminCityPageModel = exports.AdminCityRowModel = exports.AdminCountryPageModel = exports.AdminCountryDetailModel = exports.AdminCountryRowModel = exports.ExchangeRateSyncResultModel = exports.ExchangeRateHistoryRowModel = exports.AdminServiceRequestPageModel = exports.AdminServiceRequestRowModel = exports.AdminProductPageModel = exports.AdminProductRowModel = exports.AdminProductMarketModel = exports.AdminTraderOptionModel = exports.AdminTraderPageModel = exports.AdminTraderRowModel = exports.AdminUserPageModel = exports.AccountManagerOptionModel = exports.AdminMerchantStatsModel = exports.AdminUserRowModel = exports.RoleOptionModel = exports.RoleChipModel = exports.PageInfoModel = void 0;
exports.AdminActivityPageModel = exports.ActivityLogRowModel = exports.AdminProductFormDataModel = exports.AdminProductStockMovementsModel = exports.AdminSkuStockDetailModel = exports.AdminStockMovementModel = exports.AdminStockSkuModel = exports.AdminProductHeaderModel = exports.AdminLaneOptionModel = exports.AdminCountryOptionModel = exports.AdminActivityActorModel = exports.AdminOptionModel = exports.AdminMerchantOptionModel = exports.AdminProductFormModel = exports.AdminProductOfferModel = void 0;
const graphql_1 = require("@nestjs/graphql");
let PageInfoModel = class PageInfoModel {
    page;
    perPage;
    total;
    totalPages;
    from;
    to;
    clamped;
};
exports.PageInfoModel = PageInfoModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PageInfoModel.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PageInfoModel.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PageInfoModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PageInfoModel.prototype, "totalPages", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PageInfoModel.prototype, "from", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PageInfoModel.prototype, "to", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], PageInfoModel.prototype, "clamped", void 0);
exports.PageInfoModel = PageInfoModel = __decorate([
    (0, graphql_1.ObjectType)('AdminPageInfo')
], PageInfoModel);
let RoleChipModel = class RoleChipModel {
    id;
    key;
    name;
    scope;
};
exports.RoleChipModel = RoleChipModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RoleChipModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RoleChipModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RoleChipModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RoleChipModel.prototype, "scope", void 0);
exports.RoleChipModel = RoleChipModel = __decorate([
    (0, graphql_1.ObjectType)('AdminRoleChip')
], RoleChipModel);
let RoleOptionModel = class RoleOptionModel {
    id;
    key;
    name;
    scope;
    permissionIds;
};
exports.RoleOptionModel = RoleOptionModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RoleOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RoleOptionModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RoleOptionModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], RoleOptionModel.prototype, "scope", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    __metadata("design:type", Array)
], RoleOptionModel.prototype, "permissionIds", void 0);
exports.RoleOptionModel = RoleOptionModel = __decorate([
    (0, graphql_1.ObjectType)('AdminRoleOption')
], RoleOptionModel);
let AdminUserRowModel = class AdminUserRowModel {
    id;
    username;
    firstName;
    lastName;
    email;
    phone;
    avatar;
    countryCode;
    status;
    active;
    emailVerified;
    phoneVerified;
    twoFactorEmail;
    roles;
    overrideCount;
    storeName;
    accountManagerId;
    accountManagerLabel;
    createdAt;
    updatedAt;
};
exports.AdminUserRowModel = AdminUserRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "firstName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "lastName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "avatar", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminUserRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminUserRowModel.prototype, "emailVerified", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminUserRowModel.prototype, "phoneVerified", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminUserRowModel.prototype, "twoFactorEmail", void 0);
__decorate([
    (0, graphql_1.Field)(() => [RoleChipModel]),
    __metadata("design:type", Array)
], AdminUserRowModel.prototype, "roles", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminUserRowModel.prototype, "overrideCount", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "storeName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "accountManagerId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "accountManagerLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminUserRowModel.prototype, "updatedAt", void 0);
exports.AdminUserRowModel = AdminUserRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminUserRow')
], AdminUserRowModel);
let AdminMerchantStatsModel = class AdminMerchantStatsModel {
    merchantId;
    orders48h;
    orders30d;
    confirmDenom;
    confirmed;
    cancelled;
    shipDenom;
    delivered;
    returned;
};
exports.AdminMerchantStatsModel = AdminMerchantStatsModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminMerchantStatsModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminMerchantStatsModel.prototype, "orders48h", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminMerchantStatsModel.prototype, "orders30d", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminMerchantStatsModel.prototype, "confirmDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminMerchantStatsModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminMerchantStatsModel.prototype, "cancelled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminMerchantStatsModel.prototype, "shipDenom", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminMerchantStatsModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminMerchantStatsModel.prototype, "returned", void 0);
exports.AdminMerchantStatsModel = AdminMerchantStatsModel = __decorate([
    (0, graphql_1.ObjectType)('AdminMerchantStats')
], AdminMerchantStatsModel);
let AccountManagerOptionModel = class AccountManagerOptionModel {
    id;
    label;
};
exports.AccountManagerOptionModel = AccountManagerOptionModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AccountManagerOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AccountManagerOptionModel.prototype, "label", void 0);
exports.AccountManagerOptionModel = AccountManagerOptionModel = __decorate([
    (0, graphql_1.ObjectType)('AccountManagerOption')
], AccountManagerOptionModel);
let AdminUserPageModel = class AdminUserPageModel {
    rows;
    pageInfo;
};
exports.AdminUserPageModel = AdminUserPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminUserRowModel]),
    __metadata("design:type", Array)
], AdminUserPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminUserPageModel.prototype, "pageInfo", void 0);
exports.AdminUserPageModel = AdminUserPageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminUserPage')
], AdminUserPageModel);
let AdminTraderRowModel = class AdminTraderRowModel {
    id;
    name;
    code;
    active;
    createdAt;
    updatedAt;
};
exports.AdminTraderRowModel = AdminTraderRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminTraderRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminTraderRowModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminTraderRowModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminTraderRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminTraderRowModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminTraderRowModel.prototype, "updatedAt", void 0);
exports.AdminTraderRowModel = AdminTraderRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminTraderRow')
], AdminTraderRowModel);
let AdminTraderPageModel = class AdminTraderPageModel {
    rows;
    pageInfo;
};
exports.AdminTraderPageModel = AdminTraderPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminTraderRowModel]),
    __metadata("design:type", Array)
], AdminTraderPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminTraderPageModel.prototype, "pageInfo", void 0);
exports.AdminTraderPageModel = AdminTraderPageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminTraderPage')
], AdminTraderPageModel);
let AdminTraderOptionModel = class AdminTraderOptionModel {
    id;
    name;
    code;
};
exports.AdminTraderOptionModel = AdminTraderOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminTraderOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminTraderOptionModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminTraderOptionModel.prototype, "code", void 0);
exports.AdminTraderOptionModel = AdminTraderOptionModel = __decorate([
    (0, graphql_1.ObjectType)('AdminTraderOption')
], AdminTraderOptionModel);
let AdminProductMarketModel = class AdminProductMarketModel {
    code;
    name;
    flagSvg;
};
exports.AdminProductMarketModel = AdminProductMarketModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductMarketModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductMarketModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductMarketModel.prototype, "flagSvg", void 0);
exports.AdminProductMarketModel = AdminProductMarketModel = __decorate([
    (0, graphql_1.ObjectType)('AdminProductMarket')
], AdminProductMarketModel);
let AdminProductRowModel = class AdminProductRowModel {
    id;
    slug;
    title;
    titleAr;
    thumbnail;
    categoryName;
    isDropshipping;
    isWholesale;
    availability;
    status;
    countryCodes;
    markets;
    traders;
    skuCount;
    availableUnits;
    fromPrice;
    currencyCode;
    currencySymbol;
    servicesUnits;
    servicesPrice;
    servicesCurrencySymbol;
    createdAt;
    updatedAt;
    createdById;
    createdByLabel;
    source;
    perishable;
};
exports.AdminProductRowModel = AdminProductRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "categoryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductRowModel.prototype, "isDropshipping", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductRowModel.prototype, "isWholesale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductRowModel.prototype, "availability", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], AdminProductRowModel.prototype, "countryCodes", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminProductMarketModel]),
    __metadata("design:type", Array)
], AdminProductRowModel.prototype, "markets", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminTraderOptionModel]),
    __metadata("design:type", Array)
], AdminProductRowModel.prototype, "traders", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductRowModel.prototype, "skuCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductRowModel.prototype, "availableUnits", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "fromPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Number)
], AdminProductRowModel.prototype, "servicesUnits", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "servicesPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "servicesCurrencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "createdById", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "createdByLabel", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductRowModel.prototype, "source", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", Boolean)
], AdminProductRowModel.prototype, "perishable", void 0);
exports.AdminProductRowModel = AdminProductRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminProductRow')
], AdminProductRowModel);
let AdminProductPageModel = class AdminProductPageModel {
    rows;
    pageInfo;
};
exports.AdminProductPageModel = AdminProductPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminProductRowModel]),
    __metadata("design:type", Array)
], AdminProductPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminProductPageModel.prototype, "pageInfo", void 0);
exports.AdminProductPageModel = AdminProductPageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminProductPage')
], AdminProductPageModel);
let AdminServiceRequestRowModel = class AdminServiceRequestRowModel {
    id;
    name;
    phone;
    email;
    wantsLogistics;
    wantsCallcenter;
    note;
    status;
    source;
    locale;
    productId;
    productTitle;
    productSlug;
    countryCode;
    countryName;
    userId;
    userLabel;
    createdAt;
    updatedAt;
};
exports.AdminServiceRequestRowModel = AdminServiceRequestRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminServiceRequestRowModel.prototype, "wantsLogistics", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminServiceRequestRowModel.prototype, "wantsCallcenter", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "source", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "locale", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "productTitle", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "productSlug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "userLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminServiceRequestRowModel.prototype, "updatedAt", void 0);
exports.AdminServiceRequestRowModel = AdminServiceRequestRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminServiceRequestRow')
], AdminServiceRequestRowModel);
let AdminServiceRequestPageModel = class AdminServiceRequestPageModel {
    rows;
    pageInfo;
};
exports.AdminServiceRequestPageModel = AdminServiceRequestPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminServiceRequestRowModel]),
    __metadata("design:type", Array)
], AdminServiceRequestPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminServiceRequestPageModel.prototype, "pageInfo", void 0);
exports.AdminServiceRequestPageModel = AdminServiceRequestPageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminServiceRequestPage')
], AdminServiceRequestPageModel);
let ExchangeRateHistoryRowModel = class ExchangeRateHistoryRowModel {
    id;
    countryId;
    countryName;
    countryCode;
    currencyCode;
    oldRate;
    newRate;
    source;
    provider;
    changedByName;
    changedAt;
};
exports.ExchangeRateHistoryRowModel = ExchangeRateHistoryRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExchangeRateHistoryRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ExchangeRateHistoryRowModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExchangeRateHistoryRowModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExchangeRateHistoryRowModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExchangeRateHistoryRowModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExchangeRateHistoryRowModel.prototype, "oldRate", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExchangeRateHistoryRowModel.prototype, "newRate", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExchangeRateHistoryRowModel.prototype, "source", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ExchangeRateHistoryRowModel.prototype, "provider", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ExchangeRateHistoryRowModel.prototype, "changedByName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExchangeRateHistoryRowModel.prototype, "changedAt", void 0);
exports.ExchangeRateHistoryRowModel = ExchangeRateHistoryRowModel = __decorate([
    (0, graphql_1.ObjectType)('ExchangeRateHistoryRow')
], ExchangeRateHistoryRowModel);
let ExchangeRateSyncResultModel = class ExchangeRateSyncResultModel {
    ok;
    provider;
    updated;
    unchanged;
    notes;
    message;
};
exports.ExchangeRateSyncResultModel = ExchangeRateSyncResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ExchangeRateSyncResultModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ExchangeRateSyncResultModel.prototype, "provider", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ExchangeRateSyncResultModel.prototype, "updated", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ExchangeRateSyncResultModel.prototype, "unchanged", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], ExchangeRateSyncResultModel.prototype, "notes", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExchangeRateSyncResultModel.prototype, "message", void 0);
exports.ExchangeRateSyncResultModel = ExchangeRateSyncResultModel = __decorate([
    (0, graphql_1.ObjectType)('ExchangeRateSyncResult')
], ExchangeRateSyncResultModel);
let AdminCountryRowModel = class AdminCountryRowModel {
    id;
    rateUpdatedAt;
    code;
    name;
    nameAr;
    flagSvg;
    image;
    sortOrder;
    currencyCode;
    currencySymbol;
    exchangeRate;
    usdPerUnit;
    active;
    productsCount;
    inboundLanes;
    citiesCount;
    areasCount;
    fulfillmentFee;
    deliveryFee;
    rtoFee;
    callcenterFee;
};
exports.AdminCountryRowModel = AdminCountryRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "rateUpdatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCountryRowModel.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "exchangeRate", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "usdPerUnit", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminCountryRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCountryRowModel.prototype, "productsCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCountryRowModel.prototype, "inboundLanes", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCountryRowModel.prototype, "citiesCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCountryRowModel.prototype, "areasCount", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "fulfillmentFee", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "deliveryFee", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "rtoFee", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryRowModel.prototype, "callcenterFee", void 0);
exports.AdminCountryRowModel = AdminCountryRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminCountryRow')
], AdminCountryRowModel);
let AdminCountryDetailModel = class AdminCountryDetailModel {
    id;
    nameAr;
    nameEn;
    nameRu;
    code;
    flagSvg;
    image;
    active;
    sortOrder;
    currencyCode;
    currencySymbol;
    exchangeRate;
    deliveryFee;
    rtoFee;
    callcenterFee;
};
exports.AdminCountryDetailModel = AdminCountryDetailModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "nameRu", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminCountryDetailModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCountryDetailModel.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "exchangeRate", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "deliveryFee", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "rtoFee", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryDetailModel.prototype, "callcenterFee", void 0);
exports.AdminCountryDetailModel = AdminCountryDetailModel = __decorate([
    (0, graphql_1.ObjectType)('AdminCountryDetail')
], AdminCountryDetailModel);
let AdminCountryPageModel = class AdminCountryPageModel {
    rows;
    pageInfo;
};
exports.AdminCountryPageModel = AdminCountryPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminCountryRowModel]),
    __metadata("design:type", Array)
], AdminCountryPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminCountryPageModel.prototype, "pageInfo", void 0);
exports.AdminCountryPageModel = AdminCountryPageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminCountryPage')
], AdminCountryPageModel);
let AdminCityRowModel = class AdminCityRowModel {
    id;
    nameEn;
    nameAr;
    countryId;
    countryName;
    countryCode;
    flagSvg;
    active;
    sortOrder;
    areasCount;
};
exports.AdminCityRowModel = AdminCityRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCityRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCityRowModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCityRowModel.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCityRowModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCityRowModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCityRowModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCityRowModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminCityRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCityRowModel.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCityRowModel.prototype, "areasCount", void 0);
exports.AdminCityRowModel = AdminCityRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminCityRow')
], AdminCityRowModel);
let AdminCityPageModel = class AdminCityPageModel {
    rows;
    pageInfo;
};
exports.AdminCityPageModel = AdminCityPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminCityRowModel]),
    __metadata("design:type", Array)
], AdminCityPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminCityPageModel.prototype, "pageInfo", void 0);
exports.AdminCityPageModel = AdminCityPageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminCityPage')
], AdminCityPageModel);
let AdminAreaRowModel = class AdminAreaRowModel {
    id;
    nameEn;
    nameAr;
    cityId;
    cityName;
    countryId;
    countryName;
    active;
    sortOrder;
};
exports.AdminAreaRowModel = AdminAreaRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAreaRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAreaRowModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAreaRowModel.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAreaRowModel.prototype, "cityId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAreaRowModel.prototype, "cityName", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminAreaRowModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminAreaRowModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminAreaRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminAreaRowModel.prototype, "sortOrder", void 0);
exports.AdminAreaRowModel = AdminAreaRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminAreaRow')
], AdminAreaRowModel);
let AdminAreaPageModel = class AdminAreaPageModel {
    rows;
    pageInfo;
};
exports.AdminAreaPageModel = AdminAreaPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminAreaRowModel]),
    __metadata("design:type", Array)
], AdminAreaPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminAreaPageModel.prototype, "pageInfo", void 0);
exports.AdminAreaPageModel = AdminAreaPageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminAreaPage')
], AdminAreaPageModel);
let AdminLaneOriginModel = class AdminLaneOriginModel {
    id;
    fromCountryId;
    code;
    name;
    flagSvg;
    dispatchDays;
    deliveryDays;
    dispatchMinDays;
    dispatchMaxDays;
    deliveryMinDays;
    deliveryMaxDays;
    active;
    domestic;
    skuCount;
};
exports.AdminLaneOriginModel = AdminLaneOriginModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminLaneOriginModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminLaneOriginModel.prototype, "fromCountryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminLaneOriginModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminLaneOriginModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminLaneOriginModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminLaneOriginModel.prototype, "dispatchDays", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminLaneOriginModel.prototype, "deliveryDays", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminLaneOriginModel.prototype, "dispatchMinDays", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminLaneOriginModel.prototype, "dispatchMaxDays", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminLaneOriginModel.prototype, "deliveryMinDays", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminLaneOriginModel.prototype, "deliveryMaxDays", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminLaneOriginModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminLaneOriginModel.prototype, "domestic", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminLaneOriginModel.prototype, "skuCount", void 0);
exports.AdminLaneOriginModel = AdminLaneOriginModel = __decorate([
    (0, graphql_1.ObjectType)('AdminLaneOrigin')
], AdminLaneOriginModel);
let AdminLaneRowModel = class AdminLaneRowModel {
    countryId;
    countryCode;
    countryName;
    flagSvg;
    origins;
    originCount;
    unreachable;
    domesticMissing;
};
exports.AdminLaneRowModel = AdminLaneRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminLaneRowModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminLaneRowModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminLaneRowModel.prototype, "countryName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminLaneRowModel.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminLaneOriginModel]),
    __metadata("design:type", Array)
], AdminLaneRowModel.prototype, "origins", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminLaneRowModel.prototype, "originCount", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminLaneRowModel.prototype, "unreachable", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminLaneRowModel.prototype, "domesticMissing", void 0);
exports.AdminLaneRowModel = AdminLaneRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminLaneRow')
], AdminLaneRowModel);
let AdminLanePageModel = class AdminLanePageModel {
    rows;
    pageInfo;
};
exports.AdminLanePageModel = AdminLanePageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminLaneRowModel]),
    __metadata("design:type", Array)
], AdminLanePageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminLanePageModel.prototype, "pageInfo", void 0);
exports.AdminLanePageModel = AdminLanePageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminLanePage')
], AdminLanePageModel);
let AdminRoleRowModel = class AdminRoleRowModel {
    id;
    key;
    name;
    scope;
    description;
    isSystem;
    userCount;
    permissionCount;
    permissionGroups;
    permissionIds;
    createdAt;
};
exports.AdminRoleRowModel = AdminRoleRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminRoleRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminRoleRowModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminRoleRowModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminRoleRowModel.prototype, "scope", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminRoleRowModel.prototype, "description", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminRoleRowModel.prototype, "isSystem", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminRoleRowModel.prototype, "userCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminRoleRowModel.prototype, "permissionCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], AdminRoleRowModel.prototype, "permissionGroups", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], AdminRoleRowModel.prototype, "permissionIds", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminRoleRowModel.prototype, "createdAt", void 0);
exports.AdminRoleRowModel = AdminRoleRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminRoleRow')
], AdminRoleRowModel);
let AdminRolePageModel = class AdminRolePageModel {
    rows;
    pageInfo;
};
exports.AdminRolePageModel = AdminRolePageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminRoleRowModel]),
    __metadata("design:type", Array)
], AdminRolePageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminRolePageModel.prototype, "pageInfo", void 0);
exports.AdminRolePageModel = AdminRolePageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminRolePage')
], AdminRolePageModel);
let AdminPermissionRowModel = class AdminPermissionRowModel {
    id;
    key;
    group;
    description;
    roleCount;
    allowCount;
    denyCount;
    orphaned;
    createdAt;
};
exports.AdminPermissionRowModel = AdminPermissionRowModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminPermissionRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminPermissionRowModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminPermissionRowModel.prototype, "group", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminPermissionRowModel.prototype, "description", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminPermissionRowModel.prototype, "roleCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminPermissionRowModel.prototype, "allowCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminPermissionRowModel.prototype, "denyCount", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminPermissionRowModel.prototype, "orphaned", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminPermissionRowModel.prototype, "createdAt", void 0);
exports.AdminPermissionRowModel = AdminPermissionRowModel = __decorate([
    (0, graphql_1.ObjectType)('AdminPermissionRow')
], AdminPermissionRowModel);
let AdminPermissionPageModel = class AdminPermissionPageModel {
    rows;
    pageInfo;
};
exports.AdminPermissionPageModel = AdminPermissionPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminPermissionRowModel]),
    __metadata("design:type", Array)
], AdminPermissionPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminPermissionPageModel.prototype, "pageInfo", void 0);
exports.AdminPermissionPageModel = AdminPermissionPageModel = __decorate([
    (0, graphql_1.ObjectType)('AdminPermissionPage')
], AdminPermissionPageModel);
let ExportJobModel = class ExportJobModel {
    id;
    status;
    percent;
    rowsDone;
    rowsTotal;
    filename;
    downloadUrl;
    error;
    windowLabel;
};
exports.ExportJobModel = ExportJobModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExportJobModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ExportJobModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ExportJobModel.prototype, "percent", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ExportJobModel.prototype, "rowsDone", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ExportJobModel.prototype, "rowsTotal", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ExportJobModel.prototype, "filename", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ExportJobModel.prototype, "downloadUrl", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ExportJobModel.prototype, "error", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], ExportJobModel.prototype, "windowLabel", void 0);
exports.ExportJobModel = ExportJobModel = __decorate([
    (0, graphql_1.ObjectType)('ExportJob')
], ExportJobModel);
let StepCountModel = class StepCountModel {
    table;
    label;
    count;
};
exports.StepCountModel = StepCountModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StepCountModel.prototype, "table", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StepCountModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StepCountModel.prototype, "count", void 0);
exports.StepCountModel = StepCountModel = __decorate([
    (0, graphql_1.ObjectType)()
], StepCountModel);
let DeletePreviewModel = class DeletePreviewModel {
    entity;
    id;
    label;
    steps;
    total;
    blocked;
};
exports.DeletePreviewModel = DeletePreviewModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], DeletePreviewModel.prototype, "entity", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], DeletePreviewModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], DeletePreviewModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StepCountModel]),
    __metadata("design:type", Array)
], DeletePreviewModel.prototype, "steps", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], DeletePreviewModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], DeletePreviewModel.prototype, "blocked", void 0);
exports.DeletePreviewModel = DeletePreviewModel = __decorate([
    (0, graphql_1.ObjectType)()
], DeletePreviewModel);
let ArchiveResultModel = class ArchiveResultModel {
    batchId;
    total;
    drift;
};
exports.ArchiveResultModel = ArchiveResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ArchiveResultModel.prototype, "batchId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ArchiveResultModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], ArchiveResultModel.prototype, "drift", void 0);
exports.ArchiveResultModel = ArchiveResultModel = __decorate([
    (0, graphql_1.ObjectType)()
], ArchiveResultModel);
let ArchiveBatchModel = class ArchiveBatchModel {
    id;
    rootType;
    rootId;
    rootLabel;
    steps;
    totalRows;
    actorName;
    createdAt;
    restoredAt;
    purgedAt;
    purgedRows;
};
exports.ArchiveBatchModel = ArchiveBatchModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ArchiveBatchModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ArchiveBatchModel.prototype, "rootType", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ArchiveBatchModel.prototype, "rootId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ArchiveBatchModel.prototype, "rootLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StepCountModel]),
    __metadata("design:type", Array)
], ArchiveBatchModel.prototype, "steps", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ArchiveBatchModel.prototype, "totalRows", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ArchiveBatchModel.prototype, "actorName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ArchiveBatchModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ArchiveBatchModel.prototype, "restoredAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ArchiveBatchModel.prototype, "purgedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ArchiveBatchModel.prototype, "purgedRows", void 0);
exports.ArchiveBatchModel = ArchiveBatchModel = __decorate([
    (0, graphql_1.ObjectType)()
], ArchiveBatchModel);
let PurgeBlockerModel = class PurgeBlockerModel {
    message;
    table;
    column;
    count;
};
exports.PurgeBlockerModel = PurgeBlockerModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PurgeBlockerModel.prototype, "message", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PurgeBlockerModel.prototype, "table", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PurgeBlockerModel.prototype, "column", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PurgeBlockerModel.prototype, "count", void 0);
exports.PurgeBlockerModel = PurgeBlockerModel = __decorate([
    (0, graphql_1.ObjectType)()
], PurgeBlockerModel);
let PurgePreviewModel = class PurgePreviewModel {
    batchId;
    rootLabel;
    rootType;
    steps;
    total;
    collateral;
    blockers;
};
exports.PurgePreviewModel = PurgePreviewModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PurgePreviewModel.prototype, "batchId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], PurgePreviewModel.prototype, "rootLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], PurgePreviewModel.prototype, "rootType", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StepCountModel]),
    __metadata("design:type", Array)
], PurgePreviewModel.prototype, "steps", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], PurgePreviewModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => [StepCountModel]),
    __metadata("design:type", Array)
], PurgePreviewModel.prototype, "collateral", void 0);
__decorate([
    (0, graphql_1.Field)(() => [PurgeBlockerModel]),
    __metadata("design:type", Array)
], PurgePreviewModel.prototype, "blockers", void 0);
exports.PurgePreviewModel = PurgePreviewModel = __decorate([
    (0, graphql_1.ObjectType)()
], PurgePreviewModel);
let AdminArchivePageModel = class AdminArchivePageModel {
    rows;
    pageInfo;
};
exports.AdminArchivePageModel = AdminArchivePageModel;
__decorate([
    (0, graphql_1.Field)(() => [ArchiveBatchModel]),
    __metadata("design:type", Array)
], AdminArchivePageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminArchivePageModel.prototype, "pageInfo", void 0);
exports.AdminArchivePageModel = AdminArchivePageModel = __decorate([
    (0, graphql_1.ObjectType)()
], AdminArchivePageModel);
let BulkArchiveOpResultModel = class BulkArchiveOpResultModel {
    batchId;
    ok;
    total;
    drift;
    error;
};
exports.BulkArchiveOpResultModel = BulkArchiveOpResultModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], BulkArchiveOpResultModel.prototype, "batchId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], BulkArchiveOpResultModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkArchiveOpResultModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], BulkArchiveOpResultModel.prototype, "drift", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], BulkArchiveOpResultModel.prototype, "error", void 0);
exports.BulkArchiveOpResultModel = BulkArchiveOpResultModel = __decorate([
    (0, graphql_1.ObjectType)()
], BulkArchiveOpResultModel);
let BulkArchiveOpSummaryModel = class BulkArchiveOpSummaryModel {
    results;
    ok;
    failed;
    totalRows;
};
exports.BulkArchiveOpSummaryModel = BulkArchiveOpSummaryModel;
__decorate([
    (0, graphql_1.Field)(() => [BulkArchiveOpResultModel]),
    __metadata("design:type", Array)
], BulkArchiveOpSummaryModel.prototype, "results", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkArchiveOpSummaryModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkArchiveOpSummaryModel.prototype, "failed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], BulkArchiveOpSummaryModel.prototype, "totalRows", void 0);
exports.BulkArchiveOpSummaryModel = BulkArchiveOpSummaryModel = __decorate([
    (0, graphql_1.ObjectType)()
], BulkArchiveOpSummaryModel);
let AdminCategoryRowModel = class AdminCategoryRowModel {
    id;
    nameAr;
    nameEn;
    nameRu;
    slug;
    image;
    icon;
    active;
    sortOrder;
    productsCount;
};
exports.AdminCategoryRowModel = AdminCategoryRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AdminCategoryRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCategoryRowModel.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCategoryRowModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCategoryRowModel.prototype, "nameRu", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCategoryRowModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminCategoryRowModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminCategoryRowModel.prototype, "icon", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminCategoryRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCategoryRowModel.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCategoryRowModel.prototype, "productsCount", void 0);
exports.AdminCategoryRowModel = AdminCategoryRowModel = __decorate([
    (0, graphql_1.ObjectType)()
], AdminCategoryRowModel);
let AdminCategoryPageModel = class AdminCategoryPageModel {
    rows;
    pageInfo;
};
exports.AdminCategoryPageModel = AdminCategoryPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminCategoryRowModel]),
    __metadata("design:type", Array)
], AdminCategoryPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminCategoryPageModel.prototype, "pageInfo", void 0);
exports.AdminCategoryPageModel = AdminCategoryPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], AdminCategoryPageModel);
let AdminCollectionRowModel = class AdminCollectionRowModel {
    id;
    nameAr;
    nameEn;
    nameRu;
    slug;
    image;
    active;
    sortOrder;
    productsCount;
};
exports.AdminCollectionRowModel = AdminCollectionRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AdminCollectionRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCollectionRowModel.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCollectionRowModel.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCollectionRowModel.prototype, "nameRu", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCollectionRowModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminCollectionRowModel.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminCollectionRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCollectionRowModel.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCollectionRowModel.prototype, "productsCount", void 0);
exports.AdminCollectionRowModel = AdminCollectionRowModel = __decorate([
    (0, graphql_1.ObjectType)()
], AdminCollectionRowModel);
let AdminCollectionPageModel = class AdminCollectionPageModel {
    rows;
    pageInfo;
};
exports.AdminCollectionPageModel = AdminCollectionPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminCollectionRowModel]),
    __metadata("design:type", Array)
], AdminCollectionPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminCollectionPageModel.prototype, "pageInfo", void 0);
exports.AdminCollectionPageModel = AdminCollectionPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], AdminCollectionPageModel);
let AdminBannerRowModel = class AdminBannerRowModel {
    id;
    altAr;
    altEn;
    altRu;
    imageAr;
    imageEn;
    imageRu;
    imageMobileAr;
    imageMobileEn;
    imageMobileRu;
    href;
    isExternal;
    active;
    sortOrder;
    startsAt;
    endsAt;
    live;
};
exports.AdminBannerRowModel = AdminBannerRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AdminBannerRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "altAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "altEn", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "altRu", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "imageAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "imageEn", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "imageRu", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "imageMobileAr", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "imageMobileEn", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "imageMobileRu", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "href", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminBannerRowModel.prototype, "isExternal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminBannerRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminBannerRowModel.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "startsAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], AdminBannerRowModel.prototype, "endsAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminBannerRowModel.prototype, "live", void 0);
exports.AdminBannerRowModel = AdminBannerRowModel = __decorate([
    (0, graphql_1.ObjectType)()
], AdminBannerRowModel);
let AdminBannerPageModel = class AdminBannerPageModel {
    rows;
    pageInfo;
};
exports.AdminBannerPageModel = AdminBannerPageModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminBannerRowModel]),
    __metadata("design:type", Array)
], AdminBannerPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminBannerPageModel.prototype, "pageInfo", void 0);
exports.AdminBannerPageModel = AdminBannerPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], AdminBannerPageModel);
let ProductTransitionModel = class ProductTransitionModel {
    to;
    label;
    kind;
};
exports.ProductTransitionModel = ProductTransitionModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductTransitionModel.prototype, "to", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductTransitionModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductTransitionModel.prototype, "kind", void 0);
exports.ProductTransitionModel = ProductTransitionModel = __decorate([
    (0, graphql_1.ObjectType)()
], ProductTransitionModel);
let ProductStatusModel = class ProductStatusModel {
    status;
    label;
    transitions;
};
exports.ProductStatusModel = ProductStatusModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductStatusModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ProductStatusModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ProductTransitionModel]),
    __metadata("design:type", Array)
], ProductStatusModel.prototype, "transitions", void 0);
exports.ProductStatusModel = ProductStatusModel = __decorate([
    (0, graphql_1.ObjectType)()
], ProductStatusModel);
let AdminProductSkuModel = class AdminProductSkuModel {
    id;
    code;
    varietyKey;
    traderPrice;
    stock;
    virtualStock;
    shippingLaneId;
    active;
    ownerSellerId;
    saleType;
    merchantId;
    merchantName;
    traderId;
};
exports.AdminProductSkuModel = AdminProductSkuModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AdminProductSkuModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductSkuModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductSkuModel.prototype, "varietyKey", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductSkuModel.prototype, "traderPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductSkuModel.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductSkuModel.prototype, "virtualStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Number)
], AdminProductSkuModel.prototype, "shippingLaneId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductSkuModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductSkuModel.prototype, "ownerSellerId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductSkuModel.prototype, "saleType", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductSkuModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductSkuModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Number)
], AdminProductSkuModel.prototype, "traderId", void 0);
exports.AdminProductSkuModel = AdminProductSkuModel = __decorate([
    (0, graphql_1.ObjectType)('AdminProductSku')
], AdminProductSkuModel);
let AdminProductOfferModel = class AdminProductOfferModel {
    id;
    countryId;
    countryCode;
    currencyCode;
    shipsFromCountryId;
    defaultTraderPrice;
    compareAtPrice;
    deliveryFeeOverride;
    rtoFeeOverride;
    callcenterFeeOverride;
    markupMinBp;
    markupMaxBp;
    active;
    sortOrder;
    skus;
};
exports.AdminProductOfferModel = AdminProductOfferModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Number)
], AdminProductOfferModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductOfferModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductOfferModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductOfferModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductOfferModel.prototype, "shipsFromCountryId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductOfferModel.prototype, "defaultTraderPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductOfferModel.prototype, "compareAtPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductOfferModel.prototype, "deliveryFeeOverride", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductOfferModel.prototype, "rtoFeeOverride", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductOfferModel.prototype, "callcenterFeeOverride", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Number)
], AdminProductOfferModel.prototype, "markupMinBp", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Number)
], AdminProductOfferModel.prototype, "markupMaxBp", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductOfferModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductOfferModel.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminProductSkuModel]),
    __metadata("design:type", Array)
], AdminProductOfferModel.prototype, "skus", void 0);
exports.AdminProductOfferModel = AdminProductOfferModel = __decorate([
    (0, graphql_1.ObjectType)('AdminProductOffer')
], AdminProductOfferModel);
let AdminProductFormModel = class AdminProductFormModel {
    id;
    titleAr;
    titleEn;
    titleRu;
    slug;
    descriptionAr;
    descriptionEn;
    descriptionRu;
    details;
    varieties;
    keywords;
    categoryId;
    thumbnail;
    images;
    video;
    badge;
    code;
    price;
    compareAtPrice;
    availability;
    isDropshipping;
    isWholesale;
    showPrice;
    showRequest;
    sortOrder;
    status;
    statusLabel;
    updatedAt;
    offers;
    traderIds;
};
exports.AdminProductFormModel = AdminProductFormModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductFormModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "titleEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "titleRu", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "descriptionAr", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "descriptionEn", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "descriptionRu", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "details", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "varieties", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "keywords", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Number)
], AdminProductFormModel.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    __metadata("design:type", Array)
], AdminProductFormModel.prototype, "images", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "video", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "price", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "compareAtPrice", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductFormModel.prototype, "availability", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductFormModel.prototype, "isDropshipping", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductFormModel.prototype, "isWholesale", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductFormModel.prototype, "showPrice", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductFormModel.prototype, "showRequest", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductFormModel.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "statusLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductFormModel.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminProductOfferModel]),
    __metadata("design:type", Array)
], AdminProductFormModel.prototype, "offers", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int]),
    __metadata("design:type", Array)
], AdminProductFormModel.prototype, "traderIds", void 0);
exports.AdminProductFormModel = AdminProductFormModel = __decorate([
    (0, graphql_1.ObjectType)('AdminProductForm')
], AdminProductFormModel);
let AdminMerchantOptionModel = class AdminMerchantOptionModel {
    id;
    label;
    username;
};
exports.AdminMerchantOptionModel = AdminMerchantOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AdminMerchantOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminMerchantOptionModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminMerchantOptionModel.prototype, "username", void 0);
exports.AdminMerchantOptionModel = AdminMerchantOptionModel = __decorate([
    (0, graphql_1.ObjectType)('AdminMerchantOption')
], AdminMerchantOptionModel);
let AdminOptionModel = class AdminOptionModel {
    id;
    label;
};
exports.AdminOptionModel = AdminOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminOptionModel.prototype, "label", void 0);
exports.AdminOptionModel = AdminOptionModel = __decorate([
    (0, graphql_1.ObjectType)('AdminOption')
], AdminOptionModel);
let AdminActivityActorModel = class AdminActivityActorModel {
    id;
    label;
};
exports.AdminActivityActorModel = AdminActivityActorModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AdminActivityActorModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminActivityActorModel.prototype, "label", void 0);
exports.AdminActivityActorModel = AdminActivityActorModel = __decorate([
    (0, graphql_1.ObjectType)('AdminActivityActor')
], AdminActivityActorModel);
let AdminCountryOptionModel = class AdminCountryOptionModel {
    id;
    code;
    name;
    currencyCode;
    currencySymbol;
};
exports.AdminCountryOptionModel = AdminCountryOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminCountryOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryOptionModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryOptionModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminCountryOptionModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminCountryOptionModel.prototype, "currencySymbol", void 0);
exports.AdminCountryOptionModel = AdminCountryOptionModel = __decorate([
    (0, graphql_1.ObjectType)('AdminCountryOption')
], AdminCountryOptionModel);
let AdminLaneOptionModel = class AdminLaneOptionModel {
    id;
    fromCountryId;
    toCountryId;
    label;
};
exports.AdminLaneOptionModel = AdminLaneOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminLaneOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminLaneOptionModel.prototype, "fromCountryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminLaneOptionModel.prototype, "toCountryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminLaneOptionModel.prototype, "label", void 0);
exports.AdminLaneOptionModel = AdminLaneOptionModel = __decorate([
    (0, graphql_1.ObjectType)('AdminLaneOption')
], AdminLaneOptionModel);
let AdminProductHeaderModel = class AdminProductHeaderModel {
    id;
    titleEn;
    titleAr;
    slug;
    thumbnail;
    categoryName;
    status;
    statusLabel;
    availability;
    isDropshipping;
    isWholesale;
    marketCount;
    skuCount;
    totalStock;
    fromPrice;
    currencyCode;
    currencySymbol;
    createdAt;
    updatedAt;
    perishable;
};
exports.AdminProductHeaderModel = AdminProductHeaderModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductHeaderModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "titleEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "categoryName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "statusLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductHeaderModel.prototype, "availability", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductHeaderModel.prototype, "isDropshipping", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminProductHeaderModel.prototype, "isWholesale", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductHeaderModel.prototype, "marketCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductHeaderModel.prototype, "skuCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminProductHeaderModel.prototype, "totalStock", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "fromPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminProductHeaderModel.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", Boolean)
], AdminProductHeaderModel.prototype, "perishable", void 0);
exports.AdminProductHeaderModel = AdminProductHeaderModel = __decorate([
    (0, graphql_1.ObjectType)('AdminProductHeader')
], AdminProductHeaderModel);
let AdminStockSkuModel = class AdminStockSkuModel {
    id;
    code;
    varietyKey;
    varietyJson;
    countryId;
    countryCode;
    stock;
    virtualStock;
    expiredStock;
    onRequest;
    active;
    ownerSellerId;
    saleType;
    merchantId;
    merchantName;
    updatedAt;
};
exports.AdminStockSkuModel = AdminStockSkuModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AdminStockSkuModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminStockSkuModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminStockSkuModel.prototype, "varietyKey", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminStockSkuModel.prototype, "varietyJson", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminStockSkuModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminStockSkuModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminStockSkuModel.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminStockSkuModel.prototype, "virtualStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminStockSkuModel.prototype, "expiredStock", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminStockSkuModel.prototype, "onRequest", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminStockSkuModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminStockSkuModel.prototype, "ownerSellerId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminStockSkuModel.prototype, "saleType", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminStockSkuModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminStockSkuModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminStockSkuModel.prototype, "updatedAt", void 0);
exports.AdminStockSkuModel = AdminStockSkuModel = __decorate([
    (0, graphql_1.ObjectType)('AdminStockSku')
], AdminStockSkuModel);
let AdminStockMovementModel = class AdminStockMovementModel {
    id;
    delta;
    balance;
    kind;
    summary;
    actorLabel;
    at;
    prototype;
    skuId;
    skuCode;
    saleType;
    merchantName;
};
exports.AdminStockMovementModel = AdminStockMovementModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AdminStockMovementModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminStockMovementModel.prototype, "delta", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], AdminStockMovementModel.prototype, "balance", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminStockMovementModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminStockMovementModel.prototype, "summary", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminStockMovementModel.prototype, "actorLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminStockMovementModel.prototype, "at", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], AdminStockMovementModel.prototype, "prototype", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AdminStockMovementModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminStockMovementModel.prototype, "skuCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AdminStockMovementModel.prototype, "saleType", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AdminStockMovementModel.prototype, "merchantName", void 0);
exports.AdminStockMovementModel = AdminStockMovementModel = __decorate([
    (0, graphql_1.ObjectType)('AdminStockMovement')
], AdminStockMovementModel);
let AdminSkuStockDetailModel = class AdminSkuStockDetailModel {
    sku;
    movements;
    hasMore;
};
exports.AdminSkuStockDetailModel = AdminSkuStockDetailModel;
__decorate([
    (0, graphql_1.Field)(() => AdminStockSkuModel),
    __metadata("design:type", AdminStockSkuModel)
], AdminSkuStockDetailModel.prototype, "sku", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminStockMovementModel]),
    __metadata("design:type", Array)
], AdminSkuStockDetailModel.prototype, "movements", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'There are older movements than the ones returned — the caller may ask for a larger `limit`.',
    }),
    __metadata("design:type", Boolean)
], AdminSkuStockDetailModel.prototype, "hasMore", void 0);
exports.AdminSkuStockDetailModel = AdminSkuStockDetailModel = __decorate([
    (0, graphql_1.ObjectType)('AdminSkuStockDetail')
], AdminSkuStockDetailModel);
let AdminProductStockMovementsModel = class AdminProductStockMovementsModel {
    movements;
    hasMore;
};
exports.AdminProductStockMovementsModel = AdminProductStockMovementsModel;
__decorate([
    (0, graphql_1.Field)(() => [AdminStockMovementModel]),
    __metadata("design:type", Array)
], AdminProductStockMovementsModel.prototype, "movements", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'There are older movements than the ones returned — the caller may ask for a larger `limit`.',
    }),
    __metadata("design:type", Boolean)
], AdminProductStockMovementsModel.prototype, "hasMore", void 0);
exports.AdminProductStockMovementsModel = AdminProductStockMovementsModel = __decorate([
    (0, graphql_1.ObjectType)('AdminProductStockMovements')
], AdminProductStockMovementsModel);
let AdminProductFormDataModel = class AdminProductFormDataModel {
    product;
    categories;
    countries;
    lanes;
    merchants;
    traders;
};
exports.AdminProductFormDataModel = AdminProductFormDataModel;
__decorate([
    (0, graphql_1.Field)(() => AdminProductFormModel, { nullable: true }),
    __metadata("design:type", AdminProductFormModel)
], AdminProductFormDataModel.prototype, "product", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminOptionModel]),
    __metadata("design:type", Array)
], AdminProductFormDataModel.prototype, "categories", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminCountryOptionModel]),
    __metadata("design:type", Array)
], AdminProductFormDataModel.prototype, "countries", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminLaneOptionModel]),
    __metadata("design:type", Array)
], AdminProductFormDataModel.prototype, "lanes", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminMerchantOptionModel]),
    __metadata("design:type", Array)
], AdminProductFormDataModel.prototype, "merchants", void 0);
__decorate([
    (0, graphql_1.Field)(() => [AdminTraderOptionModel]),
    __metadata("design:type", Array)
], AdminProductFormDataModel.prototype, "traders", void 0);
exports.AdminProductFormDataModel = AdminProductFormDataModel = __decorate([
    (0, graphql_1.ObjectType)('AdminProductFormData')
], AdminProductFormDataModel);
let ActivityLogRowModel = class ActivityLogRowModel {
    id;
    eventId;
    occurredAt;
    actorId;
    actorLabel;
    action;
    section;
    entityId;
    entityLabel;
    summary;
    diff;
    ip;
    requestId;
};
exports.ActivityLogRowModel = ActivityLogRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ActivityLogRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ActivityLogRowModel.prototype, "eventId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ActivityLogRowModel.prototype, "occurredAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ActivityLogRowModel.prototype, "actorId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ActivityLogRowModel.prototype, "actorLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ActivityLogRowModel.prototype, "action", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ActivityLogRowModel.prototype, "section", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ActivityLogRowModel.prototype, "entityId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ActivityLogRowModel.prototype, "entityLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ActivityLogRowModel.prototype, "summary", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ActivityLogRowModel.prototype, "diff", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ActivityLogRowModel.prototype, "ip", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ActivityLogRowModel.prototype, "requestId", void 0);
exports.ActivityLogRowModel = ActivityLogRowModel = __decorate([
    (0, graphql_1.ObjectType)('ActivityLogRow')
], ActivityLogRowModel);
let AdminActivityPageModel = class AdminActivityPageModel {
    rows;
    pageInfo;
};
exports.AdminActivityPageModel = AdminActivityPageModel;
__decorate([
    (0, graphql_1.Field)(() => [ActivityLogRowModel]),
    __metadata("design:type", Array)
], AdminActivityPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => PageInfoModel),
    __metadata("design:type", PageInfoModel)
], AdminActivityPageModel.prototype, "pageInfo", void 0);
exports.AdminActivityPageModel = AdminActivityPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], AdminActivityPageModel);
//# sourceMappingURL=admin.models.js.map