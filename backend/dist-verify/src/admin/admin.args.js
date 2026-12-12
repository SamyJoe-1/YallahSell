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
exports.AdminSetPasswordInput = exports.SkuStockInput = exports.ProductMarketsInput = exports.ProductMarketOfferInput = exports.ProductMarketSkuInput = exports.ProductContentInput = exports.ProductInput = exports.ProductOfferInput = exports.ProductSkuInput = exports.ProductTransitionInput = exports.ServiceRequestUpdateInput = exports.AdminServiceRequestsArgs = exports.AdminContentArgs = exports.AdminActivityArgs = exports.AdminArchiveArgs = exports.ArchiveManyInput = exports.ArchiveInput = exports.UserInput = exports.PermissionInput = exports.RoleInput = exports.LaneInput = exports.BannerInput = exports.CollectionInput = exports.CategoryInput = exports.AreaInput = exports.CityInput = exports.CountryInput = exports.TraderInput = exports.AssignAccountManagerInput = exports.SetUserRolesInput = exports.UpsertLaneInput = exports.UpdateCountryFeesInput = exports.UpdateCountryCurrencyInput = exports.AdminPermissionsArgs = exports.AdminRolesArgs = exports.AdminLanesArgs = exports.AdminTradersArgs = exports.AdminAreasArgs = exports.AdminCitiesArgs = exports.AdminCountriesArgs = exports.AdminProductsArgs = exports.AdminUsersArgs = exports.AdminExportArgs = exports.AdminListArgs = exports.DEFAULT_PER_PAGE = exports.MAX_PAGE = exports.MAX_PER_PAGE = exports.SortDir = exports.DatePreset = void 0;
const shopify_export_1 = require("./shopify-export");
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
var DatePreset;
(function (DatePreset) {
    DatePreset["today"] = "today";
    DatePreset["yesterday"] = "yesterday";
    DatePreset["this_week"] = "this_week";
    DatePreset["this_month"] = "this_month";
    DatePreset["this_year"] = "this_year";
    DatePreset["custom_date"] = "custom_date";
    DatePreset["custom"] = "custom";
    DatePreset["all"] = "all";
})(DatePreset || (exports.DatePreset = DatePreset = {}));
(0, graphql_1.registerEnumType)(DatePreset, { name: 'DatePreset' });
var SortDir;
(function (SortDir) {
    SortDir["asc"] = "asc";
    SortDir["desc"] = "desc";
})(SortDir || (exports.SortDir = SortDir = {}));
(0, graphql_1.registerEnumType)(SortDir, { name: 'SortDir' });
exports.MAX_PER_PAGE = 200;
exports.MAX_PAGE = 10_000;
exports.DEFAULT_PER_PAGE = 25;
let AdminListArgs = class AdminListArgs {
    page = 1;
    perPage = exports.DEFAULT_PER_PAGE;
    search;
    sort;
    dir = SortDir.desc;
    datePreset = DatePreset.all;
    dateFrom;
    dateTo;
    ids;
};
exports.AdminListArgs = AdminListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(exports.MAX_PAGE),
    __metadata("design:type", Number)
], AdminListArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: exports.DEFAULT_PER_PAGE }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(exports.MAX_PER_PAGE),
    __metadata("design:type", Number)
], AdminListArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20000),
    __metadata("design:type", String)
], AdminListArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], AdminListArgs.prototype, "sort", void 0);
__decorate([
    (0, graphql_1.Field)(() => SortDir, { defaultValue: SortDir.desc }),
    (0, class_validator_1.IsIn)(Object.values(SortDir)),
    __metadata("design:type", String)
], AdminListArgs.prototype, "dir", void 0);
__decorate([
    (0, graphql_1.Field)(() => DatePreset, { defaultValue: DatePreset.all }),
    (0, class_validator_1.IsIn)(Object.values(DatePreset)),
    __metadata("design:type", String)
], AdminListArgs.prototype, "datePreset", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(16),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/),
    __metadata("design:type", String)
], AdminListArgs.prototype, "dateFrom", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(16),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/),
    __metadata("design:type", String)
], AdminListArgs.prototype, "dateTo", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(1000),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.MaxLength)(20, { each: true }),
    __metadata("design:type", Array)
], AdminListArgs.prototype, "ids", void 0);
exports.AdminListArgs = AdminListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminListArgs);
let AdminExportArgs = class AdminExportArgs extends AdminListArgs {
    kind;
    format;
    categoryId;
    categoryIds;
    availability;
    inStock;
    merchantId;
    saleType;
    traderIds;
    countryCode;
    roleKeys;
    verified;
    active;
    toCountryCode;
    scope;
    group;
    status;
    service;
    hasAccount;
    txnStatus;
    txnKind;
    docType;
    orderRef;
    category;
    currencyCode;
    minAmount;
    maxAmount;
    orderIds;
    countryIds;
    userId;
};
exports.AdminExportArgs = AdminExportArgs;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(shopify_export_1.SHOPIFY_FORMATS),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "format", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], AdminExportArgs.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], AdminExportArgs.prototype, "categoryIds", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminExportArgs.prototype, "availability", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminExportArgs.prototype, "inStock", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['dropshipping', 'wholesale']),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "saleType", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], AdminExportArgs.prototype, "traderIds", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], AdminExportArgs.prototype, "roleKeys", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminExportArgs.prototype, "verified", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminExportArgs.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "toCountryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(10),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "scope", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "group", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['logistics', 'callcenter', 'full']),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "service", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminExportArgs.prototype, "hasAccount", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "txnStatus", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "txnKind", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "docType", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "orderRef", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['delivered', 'returned', 'refunded', 'other_order', 'withdrawal', 'invoice_payment', 'adjustment', 'payout']),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "category", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(3),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "minAmount", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "maxAmount", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.MaxLength)(40, { each: true }),
    __metadata("design:type", Array)
], AdminExportArgs.prototype, "orderIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], AdminExportArgs.prototype, "countryIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], AdminExportArgs.prototype, "userId", void 0);
exports.AdminExportArgs = AdminExportArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminExportArgs);
let AdminUsersArgs = class AdminUsersArgs extends AdminListArgs {
    roleKeys;
    status;
    active;
    countryCode;
    verified;
    referredBy;
    agencyId;
    accountManagerId;
};
exports.AdminUsersArgs = AdminUsersArgs;
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], AdminUsersArgs.prototype, "roleKeys", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], AdminUsersArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminUsersArgs.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2),
    __metadata("design:type", String)
], AdminUsersArgs.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminUsersArgs.prototype, "verified", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], AdminUsersArgs.prototype, "referredBy", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], AdminUsersArgs.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], AdminUsersArgs.prototype, "accountManagerId", void 0);
exports.AdminUsersArgs = AdminUsersArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminUsersArgs);
let AdminProductsArgs = class AdminProductsArgs extends AdminListArgs {
    agencyMerchantIds;
    savedByMerchantId;
    categoryId;
    categoryIds;
    countryCode;
    availability;
    status;
    inStock;
    merchantId;
    saleType;
    traderIds;
};
exports.AdminProductsArgs = AdminProductsArgs;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], AdminProductsArgs.prototype, "agencyMerchantIds", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AdminProductsArgs.prototype, "savedByMerchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], AdminProductsArgs.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], AdminProductsArgs.prototype, "categoryIds", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2),
    __metadata("design:type", String)
], AdminProductsArgs.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminProductsArgs.prototype, "availability", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], AdminProductsArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminProductsArgs.prototype, "inStock", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AdminProductsArgs.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['dropshipping', 'wholesale']),
    __metadata("design:type", String)
], AdminProductsArgs.prototype, "saleType", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(100),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], AdminProductsArgs.prototype, "traderIds", void 0);
exports.AdminProductsArgs = AdminProductsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminProductsArgs);
let AdminCountriesArgs = class AdminCountriesArgs extends AdminListArgs {
    active;
};
exports.AdminCountriesArgs = AdminCountriesArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminCountriesArgs.prototype, "active", void 0);
exports.AdminCountriesArgs = AdminCountriesArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminCountriesArgs);
let AdminCitiesArgs = class AdminCitiesArgs extends AdminListArgs {
    active;
    countryId;
};
exports.AdminCitiesArgs = AdminCitiesArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminCitiesArgs.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], AdminCitiesArgs.prototype, "countryId", void 0);
exports.AdminCitiesArgs = AdminCitiesArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminCitiesArgs);
let AdminAreasArgs = class AdminAreasArgs extends AdminListArgs {
    active;
    cityId;
    countryId;
};
exports.AdminAreasArgs = AdminAreasArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminAreasArgs.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AdminAreasArgs.prototype, "cityId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], AdminAreasArgs.prototype, "countryId", void 0);
exports.AdminAreasArgs = AdminAreasArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminAreasArgs);
let AdminTradersArgs = class AdminTradersArgs extends AdminListArgs {
    active;
};
exports.AdminTradersArgs = AdminTradersArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminTradersArgs.prototype, "active", void 0);
exports.AdminTradersArgs = AdminTradersArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminTradersArgs);
let AdminLanesArgs = class AdminLanesArgs extends AdminListArgs {
    toCountryCode;
    active;
};
exports.AdminLanesArgs = AdminLanesArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2),
    __metadata("design:type", String)
], AdminLanesArgs.prototype, "toCountryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminLanesArgs.prototype, "active", void 0);
exports.AdminLanesArgs = AdminLanesArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminLanesArgs);
let AdminRolesArgs = class AdminRolesArgs extends AdminListArgs {
    scope;
};
exports.AdminRolesArgs = AdminRolesArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(10),
    __metadata("design:type", String)
], AdminRolesArgs.prototype, "scope", void 0);
exports.AdminRolesArgs = AdminRolesArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminRolesArgs);
let AdminPermissionsArgs = class AdminPermissionsArgs extends AdminListArgs {
    group;
};
exports.AdminPermissionsArgs = AdminPermissionsArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], AdminPermissionsArgs.prototype, "group", void 0);
exports.AdminPermissionsArgs = AdminPermissionsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminPermissionsArgs);
let UpdateCountryCurrencyInput = class UpdateCountryCurrencyInput {
    id;
    currencyCode;
    currencySymbol;
    exchangeRate;
};
exports.UpdateCountryCurrencyInput = UpdateCountryCurrencyInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], UpdateCountryCurrencyInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(3),
    __metadata("design:type", String)
], UpdateCountryCurrencyInput.prototype, "currencyCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(8),
    __metadata("design:type", String)
], UpdateCountryCurrencyInput.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,6})?$/, { message: 'exchangeRate must be a positive decimal' }),
    __metadata("design:type", String)
], UpdateCountryCurrencyInput.prototype, "exchangeRate", void 0);
exports.UpdateCountryCurrencyInput = UpdateCountryCurrencyInput = __decorate([
    (0, graphql_1.InputType)()
], UpdateCountryCurrencyInput);
let UpdateCountryFeesInput = class UpdateCountryFeesInput {
    id;
    deliveryFee;
    rtoFee;
    callcenterFee;
};
exports.UpdateCountryFeesInput = UpdateCountryFeesInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], UpdateCountryFeesInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/, { message: 'deliveryFee must be a positive amount' }),
    __metadata("design:type", String)
], UpdateCountryFeesInput.prototype, "deliveryFee", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/, { message: 'rtoFee must be a positive amount' }),
    __metadata("design:type", String)
], UpdateCountryFeesInput.prototype, "rtoFee", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/, { message: 'callcenterFee must be a positive amount' }),
    __metadata("design:type", String)
], UpdateCountryFeesInput.prototype, "callcenterFee", void 0);
exports.UpdateCountryFeesInput = UpdateCountryFeesInput = __decorate([
    (0, graphql_1.InputType)()
], UpdateCountryFeesInput);
let UpsertLaneInput = class UpsertLaneInput {
    fromCountryId;
    toCountryId;
    dispatchMinDays;
    dispatchMaxDays;
    deliveryMinDays;
    deliveryMaxDays;
    active = true;
};
exports.UpsertLaneInput = UpsertLaneInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], UpsertLaneInput.prototype, "fromCountryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], UpsertLaneInput.prototype, "toCountryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(255),
    __metadata("design:type", Number)
], UpsertLaneInput.prototype, "dispatchMinDays", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(255),
    __metadata("design:type", Number)
], UpsertLaneInput.prototype, "dispatchMaxDays", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(255),
    __metadata("design:type", Number)
], UpsertLaneInput.prototype, "deliveryMinDays", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(255),
    __metadata("design:type", Number)
], UpsertLaneInput.prototype, "deliveryMaxDays", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UpsertLaneInput.prototype, "active", void 0);
exports.UpsertLaneInput = UpsertLaneInput = __decorate([
    (0, graphql_1.InputType)()
], UpsertLaneInput);
let SetUserRolesInput = class SetUserRolesInput {
    userId;
    roleIds;
    primaryRoleId;
};
exports.SetUserRolesInput = SetUserRolesInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SetUserRolesInput.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], SetUserRolesInput.prototype, "roleIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SetUserRolesInput.prototype, "primaryRoleId", void 0);
exports.SetUserRolesInput = SetUserRolesInput = __decorate([
    (0, graphql_1.InputType)()
], SetUserRolesInput);
let AssignAccountManagerInput = class AssignAccountManagerInput {
    userIds;
    managerId;
};
exports.AssignAccountManagerInput = AssignAccountManagerInput;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], AssignAccountManagerInput.prototype, "userIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", Object)
], AssignAccountManagerInput.prototype, "managerId", void 0);
exports.AssignAccountManagerInput = AssignAccountManagerInput = __decorate([
    (0, graphql_1.InputType)()
], AssignAccountManagerInput);
let TraderInput = class TraderInput {
    id;
    name;
    code;
    active = true;
};
exports.TraderInput = TraderInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], TraderInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], TraderInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^[A-Za-z]{1,3}$/, { message: 'code must be 1–3 letters' }),
    __metadata("design:type", String)
], TraderInput.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], TraderInput.prototype, "active", void 0);
exports.TraderInput = TraderInput = __decorate([
    (0, graphql_1.InputType)()
], TraderInput);
let CountryInput = class CountryInput {
    id;
    nameAr;
    nameEn;
    nameRu;
    code;
    flagSvg;
    image;
    active = true;
    sortOrder = 0;
};
exports.CountryInput = CountryInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], CountryInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CountryInput.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CountryInput.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CountryInput.prototype, "nameRu", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^[A-Za-z]{2}$/, { message: 'code must be 2 letters' }),
    __metadata("design:type", String)
], CountryInput.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], CountryInput.prototype, "flagSvg", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], CountryInput.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CountryInput.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], CountryInput.prototype, "sortOrder", void 0);
exports.CountryInput = CountryInput = __decorate([
    (0, graphql_1.InputType)()
], CountryInput);
let CityInput = class CityInput {
    id;
    countryId;
    nameEn;
    nameAr;
    active = true;
    sortOrder = 0;
};
exports.CityInput = CityInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], CityInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], CityInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(190),
    __metadata("design:type", String)
], CityInput.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(190),
    __metadata("design:type", String)
], CityInput.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CityInput.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(32767),
    __metadata("design:type", Number)
], CityInput.prototype, "sortOrder", void 0);
exports.CityInput = CityInput = __decorate([
    (0, graphql_1.InputType)()
], CityInput);
let AreaInput = class AreaInput {
    id;
    cityId;
    nameEn;
    nameAr;
    active = true;
    sortOrder = 0;
};
exports.AreaInput = AreaInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AreaInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], AreaInput.prototype, "cityId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(190),
    __metadata("design:type", String)
], AreaInput.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(190),
    __metadata("design:type", String)
], AreaInput.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AreaInput.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(32767),
    __metadata("design:type", Number)
], AreaInput.prototype, "sortOrder", void 0);
exports.AreaInput = AreaInput = __decorate([
    (0, graphql_1.InputType)()
], AreaInput);
let CategoryInput = class CategoryInput {
    id;
    nameAr;
    nameEn;
    nameRu;
    slug;
    descriptionAr;
    descriptionEn;
    descriptionRu;
    image;
    icon;
    active = true;
    sortOrder = 0;
};
exports.CategoryInput = CategoryInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], CategoryInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], CategoryInput.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], CategoryInput.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], CategoryInput.prototype, "nameRu", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], CategoryInput.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CategoryInput.prototype, "descriptionAr", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CategoryInput.prototype, "descriptionEn", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CategoryInput.prototype, "descriptionRu", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], CategoryInput.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], CategoryInput.prototype, "icon", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CategoryInput.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], CategoryInput.prototype, "sortOrder", void 0);
exports.CategoryInput = CategoryInput = __decorate([
    (0, graphql_1.InputType)()
], CategoryInput);
let CollectionInput = class CollectionInput {
    id;
    nameAr;
    nameEn;
    nameRu;
    slug;
    image;
    active = true;
    sortOrder = 0;
};
exports.CollectionInput = CollectionInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], CollectionInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], CollectionInput.prototype, "nameAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], CollectionInput.prototype, "nameEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], CollectionInput.prototype, "nameRu", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], CollectionInput.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], CollectionInput.prototype, "image", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CollectionInput.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], CollectionInput.prototype, "sortOrder", void 0);
exports.CollectionInput = CollectionInput = __decorate([
    (0, graphql_1.InputType)()
], CollectionInput);
let BannerInput = class BannerInput {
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
    isExternal = false;
    active = true;
    sortOrder = 0;
    startsAt;
    endsAt;
};
exports.BannerInput = BannerInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], BannerInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], BannerInput.prototype, "altAr", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], BannerInput.prototype, "altEn", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], BannerInput.prototype, "altRu", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], BannerInput.prototype, "imageAr", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], BannerInput.prototype, "imageEn", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], BannerInput.prototype, "imageRu", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], BannerInput.prototype, "imageMobileAr", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], BannerInput.prototype, "imageMobileEn", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], BannerInput.prototype, "imageMobileRu", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], BannerInput.prototype, "href", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], BannerInput.prototype, "isExternal", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], BannerInput.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], BannerInput.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], BannerInput.prototype, "startsAt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], BannerInput.prototype, "endsAt", void 0);
exports.BannerInput = BannerInput = __decorate([
    (0, graphql_1.InputType)()
], BannerInput);
let LaneInput = class LaneInput {
    id;
    fromCountryId;
    toCountryId;
    dispatchMinDays;
    dispatchMaxDays;
    deliveryMinDays;
    deliveryMaxDays;
    active = true;
};
exports.LaneInput = LaneInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], LaneInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], LaneInput.prototype, "fromCountryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], LaneInput.prototype, "toCountryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(255),
    __metadata("design:type", Number)
], LaneInput.prototype, "dispatchMinDays", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(255),
    __metadata("design:type", Number)
], LaneInput.prototype, "dispatchMaxDays", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(255),
    __metadata("design:type", Number)
], LaneInput.prototype, "deliveryMinDays", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(255),
    __metadata("design:type", Number)
], LaneInput.prototype, "deliveryMaxDays", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], LaneInput.prototype, "active", void 0);
exports.LaneInput = LaneInput = __decorate([
    (0, graphql_1.InputType)()
], LaneInput);
let RoleInput = class RoleInput {
    id;
    name;
    key;
    scope;
    description;
    permissionIds;
};
exports.RoleInput = RoleInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], RoleInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], RoleInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    (0, class_validator_1.Matches)(/^[a-z0-9-]+$/, { message: 'key must be lowercase letters, digits and dashes' }),
    __metadata("design:type", String)
], RoleInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(['admin', 'user']),
    __metadata("design:type", String)
], RoleInput.prototype, "scope", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], RoleInput.prototype, "description", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], RoleInput.prototype, "permissionIds", void 0);
exports.RoleInput = RoleInput = __decorate([
    (0, graphql_1.InputType)()
], RoleInput);
let PermissionInput = class PermissionInput {
    id;
    key;
    group;
    description;
};
exports.PermissionInput = PermissionInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], PermissionInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    (0, class_validator_1.Matches)(/^[a-z0-9-]+\.[a-z0-9-]+$/, {
        message: 'key must look like "section.action"',
    }),
    __metadata("design:type", String)
], PermissionInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], PermissionInput.prototype, "group", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], PermissionInput.prototype, "description", void 0);
exports.PermissionInput = PermissionInput = __decorate([
    (0, graphql_1.InputType)()
], PermissionInput);
let UserInput = class UserInput {
    id;
    firstName;
    lastName;
    username;
    email;
    phone;
    phoneDialCode;
    countryCode;
    status;
    twoFactorEmail = true;
    primaryRoleId;
    roleIds;
};
exports.UserInput = UserInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UserInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], UserInput.prototype, "firstName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], UserInput.prototype, "lastName", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], UserInput.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(191),
    __metadata("design:type", String)
], UserInput.prototype, "email", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(32),
    __metadata("design:type", String)
], UserInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(/^[0-9]{1,4}$/, { message: 'phoneDialCode must be 1-4 digits' }),
    __metadata("design:type", String)
], UserInput.prototype, "phoneDialCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2),
    __metadata("design:type", String)
], UserInput.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(['draft', 'active', 'suspended', 'banned']),
    __metadata("design:type", String)
], UserInput.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], UserInput.prototype, "twoFactorEmail", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UserInput.prototype, "primaryRoleId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], UserInput.prototype, "roleIds", void 0);
exports.UserInput = UserInput = __decorate([
    (0, graphql_1.InputType)()
], UserInput);
let ArchiveInput = class ArchiveInput {
    entity;
    id;
};
exports.ArchiveInput = ArchiveInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], ArchiveInput.prototype, "entity", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], ArchiveInput.prototype, "id", void 0);
exports.ArchiveInput = ArchiveInput = __decorate([
    (0, graphql_1.InputType)()
], ArchiveInput);
let ArchiveManyInput = class ArchiveManyInput {
    entity;
    ids;
};
exports.ArchiveManyInput = ArchiveManyInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], ArchiveManyInput.prototype, "entity", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.MaxLength)(64, { each: true }),
    __metadata("design:type", Array)
], ArchiveManyInput.prototype, "ids", void 0);
exports.ArchiveManyInput = ArchiveManyInput = __decorate([
    (0, graphql_1.InputType)()
], ArchiveManyInput);
let AdminArchiveArgs = class AdminArchiveArgs extends AdminListArgs {
    entity;
    restored;
    state;
};
exports.AdminArchiveArgs = AdminArchiveArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], AdminArchiveArgs.prototype, "entity", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminArchiveArgs.prototype, "restored", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(['archived', 'restored', 'purged', 'all']),
    __metadata("design:type", String)
], AdminArchiveArgs.prototype, "state", void 0);
exports.AdminArchiveArgs = AdminArchiveArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminArchiveArgs);
let AdminActivityArgs = class AdminActivityArgs extends AdminListArgs {
    section;
    action;
    actor;
};
exports.AdminActivityArgs = AdminActivityArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], AdminActivityArgs.prototype, "section", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], AdminActivityArgs.prototype, "action", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], AdminActivityArgs.prototype, "actor", void 0);
exports.AdminActivityArgs = AdminActivityArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminActivityArgs);
let AdminContentArgs = class AdminContentArgs extends AdminListArgs {
    active;
};
exports.AdminContentArgs = AdminContentArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminContentArgs.prototype, "active", void 0);
exports.AdminContentArgs = AdminContentArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminContentArgs);
let AdminServiceRequestsArgs = class AdminServiceRequestsArgs extends AdminListArgs {
    status;
    service;
    countryCode;
    hasAccount;
};
exports.AdminServiceRequestsArgs = AdminServiceRequestsArgs;
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['new', 'contacted', 'closed']),
    __metadata("design:type", String)
], AdminServiceRequestsArgs.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['logistics', 'callcenter', 'full']),
    __metadata("design:type", String)
], AdminServiceRequestsArgs.prototype, "service", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2),
    __metadata("design:type", String)
], AdminServiceRequestsArgs.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AdminServiceRequestsArgs.prototype, "hasAccount", void 0);
exports.AdminServiceRequestsArgs = AdminServiceRequestsArgs = __decorate([
    (0, graphql_1.ArgsType)()
], AdminServiceRequestsArgs);
let ServiceRequestUpdateInput = class ServiceRequestUpdateInput {
    id;
    status;
    note;
};
exports.ServiceRequestUpdateInput = ServiceRequestUpdateInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], ServiceRequestUpdateInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['new', 'contacted', 'closed']),
    __metadata("design:type", String)
], ServiceRequestUpdateInput.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    __metadata("design:type", String)
], ServiceRequestUpdateInput.prototype, "note", void 0);
exports.ServiceRequestUpdateInput = ServiceRequestUpdateInput = __decorate([
    (0, graphql_1.InputType)()
], ServiceRequestUpdateInput);
let ProductTransitionInput = class ProductTransitionInput {
    productId;
    to;
    note;
};
exports.ProductTransitionInput = ProductTransitionInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductTransitionInput.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], ProductTransitionInput.prototype, "to", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    __metadata("design:type", String)
], ProductTransitionInput.prototype, "note", void 0);
exports.ProductTransitionInput = ProductTransitionInput = __decorate([
    (0, graphql_1.InputType)()
], ProductTransitionInput);
let ProductSkuInput = class ProductSkuInput {
    id;
    code;
    saleType = 'dropshipping';
    merchantId;
    varietyKey = '';
    traderPrice;
    stock = 0;
    virtualStock = 0;
    shippingLaneId;
    active = true;
    traderId;
};
exports.ProductSkuInput = ProductSkuInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductSkuInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], ProductSkuInput.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: 'dropshipping' }),
    (0, class_validator_1.IsIn)(['dropshipping', 'wholesale']),
    __metadata("design:type", String)
], ProductSkuInput.prototype, "saleType", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], ProductSkuInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: '' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductSkuInput.prototype, "varietyKey", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/, { message: 'traderPrice must be an amount like 12.50' }),
    __metadata("design:type", String)
], ProductSkuInput.prototype, "traderPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ProductSkuInput.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ProductSkuInput.prototype, "virtualStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductSkuInput.prototype, "shippingLaneId", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductSkuInput.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductSkuInput.prototype, "traderId", void 0);
exports.ProductSkuInput = ProductSkuInput = __decorate([
    (0, graphql_1.InputType)()
], ProductSkuInput);
let ProductOfferInput = class ProductOfferInput {
    id;
    countryId;
    shipsFromCountryId;
    defaultTraderPrice;
    compareAtPrice;
    deliveryFeeOverride;
    rtoFeeOverride;
    callcenterFeeOverride;
    markupMinBp;
    markupMaxBp;
    active = true;
    sortOrder = 0;
    skus = [];
};
exports.ProductOfferInput = ProductOfferInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductOfferInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductOfferInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductOfferInput.prototype, "shipsFromCountryId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/),
    __metadata("design:type", String)
], ProductOfferInput.prototype, "defaultTraderPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/),
    __metadata("design:type", String)
], ProductOfferInput.prototype, "compareAtPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/),
    __metadata("design:type", String)
], ProductOfferInput.prototype, "deliveryFeeOverride", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/),
    __metadata("design:type", String)
], ProductOfferInput.prototype, "rtoFeeOverride", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/),
    __metadata("design:type", String)
], ProductOfferInput.prototype, "callcenterFeeOverride", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(65535),
    __metadata("design:type", Number)
], ProductOfferInput.prototype, "markupMinBp", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(65535),
    __metadata("design:type", Number)
], ProductOfferInput.prototype, "markupMaxBp", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductOfferInput.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductOfferInput.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ProductSkuInput], { defaultValue: [] }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Array)
], ProductOfferInput.prototype, "skus", void 0);
exports.ProductOfferInput = ProductOfferInput = __decorate([
    (0, graphql_1.InputType)()
], ProductOfferInput);
let ProductInput = class ProductInput {
    id;
    merchantId;
    updatedAt;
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
    images = [];
    video;
    badge;
    code;
    availability = true;
    isDropshipping = true;
    isWholesale = false;
    sortOrder = 0;
    offers = [];
    traderIds;
};
exports.ProductInput = ProductInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], ProductInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductInput.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductInput.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductInput.prototype, "titleEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductInput.prototype, "titleRu", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductInput.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductInput.prototype, "descriptionAr", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductInput.prototype, "descriptionEn", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductInput.prototype, "descriptionRu", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductInput.prototype, "details", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductInput.prototype, "varieties", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], ProductInput.prototype, "keywords", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductInput.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductInput.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { defaultValue: [] }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Array)
], ProductInput.prototype, "images", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductInput.prototype, "video", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], ProductInput.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductInput.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductInput.prototype, "availability", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductInput.prototype, "isDropshipping", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductInput.prototype, "isWholesale", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductInput.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ProductOfferInput], { defaultValue: [] }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Array)
], ProductInput.prototype, "offers", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], ProductInput.prototype, "traderIds", void 0);
exports.ProductInput = ProductInput = __decorate([
    (0, graphql_1.InputType)()
], ProductInput);
let ProductContentInput = class ProductContentInput {
    id;
    updatedAt;
    titleAr;
    titleEn;
    titleRu;
    slug;
    descriptionAr;
    descriptionEn;
    descriptionRu;
    categoryId;
    badge;
    thumbnail;
    images = [];
    video;
    keywords;
    isDropshipping = true;
    isWholesale = false;
    showPrice = true;
    showRequest = true;
    traderIds;
};
exports.ProductContentInput = ProductContentInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductContentInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductContentInput.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductContentInput.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductContentInput.prototype, "titleEn", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductContentInput.prototype, "titleRu", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductContentInput.prototype, "slug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductContentInput.prototype, "descriptionAr", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductContentInput.prototype, "descriptionEn", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductContentInput.prototype, "descriptionRu", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductContentInput.prototype, "categoryId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], ProductContentInput.prototype, "badge", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductContentInput.prototype, "thumbnail", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { defaultValue: [] }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Array)
], ProductContentInput.prototype, "images", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductContentInput.prototype, "video", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], ProductContentInput.prototype, "keywords", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductContentInput.prototype, "isDropshipping", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductContentInput.prototype, "isWholesale", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductContentInput.prototype, "showPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductContentInput.prototype, "showRequest", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], ProductContentInput.prototype, "traderIds", void 0);
exports.ProductContentInput = ProductContentInput = __decorate([
    (0, graphql_1.InputType)()
], ProductContentInput);
let ProductMarketSkuInput = class ProductMarketSkuInput {
    id;
    code;
    saleType = 'dropshipping';
    merchantId;
    varietyKey = '';
    traderPrice;
    shippingLaneId;
    active = true;
    stock;
    virtualStock;
    expiresAt;
    traderId;
};
exports.ProductMarketSkuInput = ProductMarketSkuInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductMarketSkuInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], ProductMarketSkuInput.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: 'dropshipping' }),
    (0, class_validator_1.IsIn)(['dropshipping', 'wholesale']),
    __metadata("design:type", String)
], ProductMarketSkuInput.prototype, "saleType", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], ProductMarketSkuInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: '' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], ProductMarketSkuInput.prototype, "varietyKey", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/, { message: 'traderPrice must be an amount like 12.50' }),
    __metadata("design:type", String)
], ProductMarketSkuInput.prototype, "traderPrice", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductMarketSkuInput.prototype, "shippingLaneId", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductMarketSkuInput.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ProductMarketSkuInput.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ProductMarketSkuInput.prototype, "virtualStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDate)(),
    __metadata("design:type", Object)
], ProductMarketSkuInput.prototype, "expiresAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductMarketSkuInput.prototype, "traderId", void 0);
exports.ProductMarketSkuInput = ProductMarketSkuInput = __decorate([
    (0, graphql_1.InputType)()
], ProductMarketSkuInput);
let ProductMarketOfferInput = class ProductMarketOfferInput {
    id;
    countryId;
    shipsFromCountryId;
    defaultTraderPrice;
    compareAtPrice;
    deliveryFeeOverride;
    rtoFeeOverride;
    callcenterFeeOverride;
    markupMinBp;
    markupMaxBp;
    active = true;
    sortOrder = 0;
    skus = [];
};
exports.ProductMarketOfferInput = ProductMarketOfferInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductMarketOfferInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductMarketOfferInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductMarketOfferInput.prototype, "shipsFromCountryId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/),
    __metadata("design:type", String)
], ProductMarketOfferInput.prototype, "defaultTraderPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/),
    __metadata("design:type", String)
], ProductMarketOfferInput.prototype, "compareAtPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/),
    __metadata("design:type", String)
], ProductMarketOfferInput.prototype, "deliveryFeeOverride", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/),
    __metadata("design:type", String)
], ProductMarketOfferInput.prototype, "rtoFeeOverride", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d+(\.\d{1,2})?$/),
    __metadata("design:type", String)
], ProductMarketOfferInput.prototype, "callcenterFeeOverride", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(65535),
    __metadata("design:type", Number)
], ProductMarketOfferInput.prototype, "markupMinBp", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(65535),
    __metadata("design:type", Number)
], ProductMarketOfferInput.prototype, "markupMaxBp", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductMarketOfferInput.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 0 }),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductMarketOfferInput.prototype, "sortOrder", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ProductMarketSkuInput], { defaultValue: [] }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Array)
], ProductMarketOfferInput.prototype, "skus", void 0);
exports.ProductMarketOfferInput = ProductMarketOfferInput = __decorate([
    (0, graphql_1.InputType)()
], ProductMarketOfferInput);
let ProductMarketsInput = class ProductMarketsInput {
    id;
    updatedAt;
    varieties;
    isDropshipping;
    isWholesale;
    showPrice = true;
    showRequest = true;
    offers = [];
};
exports.ProductMarketsInput = ProductMarketsInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], ProductMarketsInput.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductMarketsInput.prototype, "updatedAt", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductMarketsInput.prototype, "varieties", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductMarketsInput.prototype, "isDropshipping", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductMarketsInput.prototype, "isWholesale", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductMarketsInput.prototype, "showPrice", void 0);
__decorate([
    (0, graphql_1.Field)({ defaultValue: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductMarketsInput.prototype, "showRequest", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ProductMarketOfferInput], { defaultValue: [] }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Array)
], ProductMarketsInput.prototype, "offers", void 0);
exports.ProductMarketsInput = ProductMarketsInput = __decorate([
    (0, graphql_1.InputType)()
], ProductMarketsInput);
let SkuStockInput = class SkuStockInput {
    skuId;
    stock;
    virtualStock;
    expectedStock;
    reason;
    expiresAt;
};
exports.SkuStockInput = SkuStockInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SkuStockInput.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], SkuStockInput.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], SkuStockInput.prototype, "virtualStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], SkuStockInput.prototype, "expectedStock", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], SkuStockInput.prototype, "reason", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDate)(),
    __metadata("design:type", Object)
], SkuStockInput.prototype, "expiresAt", void 0);
exports.SkuStockInput = SkuStockInput = __decorate([
    (0, graphql_1.InputType)()
], SkuStockInput);
const PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
let AdminSetPasswordInput = class AdminSetPasswordInput {
    userId;
    newPassword;
};
exports.AdminSetPasswordInput = AdminSetPasswordInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], AdminSetPasswordInput.prototype, "userId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(PASSWORD_RULE, {
        message: 'Password must be at least 8 characters and include upper, lower and a number.',
    }),
    __metadata("design:type", String)
], AdminSetPasswordInput.prototype, "newPassword", void 0);
exports.AdminSetPasswordInput = AdminSetPasswordInput = __decorate([
    (0, graphql_1.InputType)()
], AdminSetPasswordInput);
//# sourceMappingURL=admin.args.js.map