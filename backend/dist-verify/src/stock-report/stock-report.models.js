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
exports.StockSkuQueryArgs = exports.StockMovementQueryArgs = exports.STOCK_PAGE_DEFAULT = exports.STOCK_PAGE_MAX = exports.StockSkuPageModel = exports.StockProductOptionModel = exports.StockSkuOptionModel = exports.StockSkuRowModel = exports.StockMovementPageModel = exports.StockMovementRowModel = exports.StockReportFilterInput = exports.StockExportFormat = exports.StockExportTable = exports.StockSortDir = exports.StockSkuSortField = exports.StockMoveSortField = exports.StockSaleTypeFilter = exports.StockLevelFilter = exports.StockBandGql = exports.StockMoveStatus = exports.StockChangeKind = exports.StockOwnership = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
var StockOwnership;
(function (StockOwnership) {
    StockOwnership["MARKETPLACE"] = "MARKETPLACE";
    StockOwnership["MERCHANT"] = "MERCHANT";
})(StockOwnership || (exports.StockOwnership = StockOwnership = {}));
(0, graphql_1.registerEnumType)(StockOwnership, { name: 'StockOwnership' });
var StockChangeKind;
(function (StockChangeKind) {
    StockChangeKind["INC"] = "INC";
    StockChangeKind["DEC"] = "DEC";
})(StockChangeKind || (exports.StockChangeKind = StockChangeKind = {}));
(0, graphql_1.registerEnumType)(StockChangeKind, { name: 'StockChangeKind' });
var StockMoveStatus;
(function (StockMoveStatus) {
    StockMoveStatus["WFD"] = "WFD";
    StockMoveStatus["RETURNED"] = "RETURNED";
    StockMoveStatus["PENDING"] = "PENDING";
    StockMoveStatus["ARCHIVED"] = "ARCHIVED";
    StockMoveStatus["MANUAL"] = "MANUAL";
})(StockMoveStatus || (exports.StockMoveStatus = StockMoveStatus = {}));
(0, graphql_1.registerEnumType)(StockMoveStatus, { name: 'StockMoveStatus' });
var StockBandGql;
(function (StockBandGql) {
    StockBandGql["OUT"] = "OUT";
    StockBandGql["CRITICAL"] = "CRITICAL";
    StockBandGql["LOW"] = "LOW";
    StockBandGql["OK"] = "OK";
})(StockBandGql || (exports.StockBandGql = StockBandGql = {}));
(0, graphql_1.registerEnumType)(StockBandGql, { name: 'StockBandGql' });
var StockLevelFilter;
(function (StockLevelFilter) {
    StockLevelFilter["ALL"] = "ALL";
    StockLevelFilter["OUT"] = "OUT";
    StockLevelFilter["GT0"] = "GT0";
    StockLevelFilter["LT15"] = "LT15";
    StockLevelFilter["LT30"] = "LT30";
    StockLevelFilter["LT50"] = "LT50";
    StockLevelFilter["GT100"] = "GT100";
})(StockLevelFilter || (exports.StockLevelFilter = StockLevelFilter = {}));
(0, graphql_1.registerEnumType)(StockLevelFilter, { name: 'StockLevelFilter' });
var StockSaleTypeFilter;
(function (StockSaleTypeFilter) {
    StockSaleTypeFilter["DROPSHIPPING"] = "DROPSHIPPING";
    StockSaleTypeFilter["SERVICES"] = "SERVICES";
})(StockSaleTypeFilter || (exports.StockSaleTypeFilter = StockSaleTypeFilter = {}));
(0, graphql_1.registerEnumType)(StockSaleTypeFilter, { name: 'StockSaleTypeFilter' });
var StockMoveSortField;
(function (StockMoveSortField) {
    StockMoveSortField["AT"] = "AT";
    StockMoveSortField["SKU"] = "SKU";
    StockMoveSortField["PRODUCT"] = "PRODUCT";
    StockMoveSortField["OWNERSHIP"] = "OWNERSHIP";
    StockMoveSortField["STATUS"] = "STATUS";
    StockMoveSortField["QTY"] = "QTY";
    StockMoveSortField["STOCK_AFTER"] = "STOCK_AFTER";
})(StockMoveSortField || (exports.StockMoveSortField = StockMoveSortField = {}));
(0, graphql_1.registerEnumType)(StockMoveSortField, { name: 'StockMoveSortField' });
var StockSkuSortField;
(function (StockSkuSortField) {
    StockSkuSortField["SKU"] = "SKU";
    StockSkuSortField["PRODUCT"] = "PRODUCT";
    StockSkuSortField["OWNERSHIP"] = "OWNERSHIP";
    StockSkuSortField["STOCK"] = "STOCK";
    StockSkuSortField["BAND"] = "BAND";
    StockSkuSortField["COUNTRY"] = "COUNTRY";
})(StockSkuSortField || (exports.StockSkuSortField = StockSkuSortField = {}));
(0, graphql_1.registerEnumType)(StockSkuSortField, { name: 'StockSkuSortField' });
var StockSortDir;
(function (StockSortDir) {
    StockSortDir["ASC"] = "ASC";
    StockSortDir["DESC"] = "DESC";
})(StockSortDir || (exports.StockSortDir = StockSortDir = {}));
(0, graphql_1.registerEnumType)(StockSortDir, { name: 'StockSortDir' });
var StockExportTable;
(function (StockExportTable) {
    StockExportTable["MOVEMENTS"] = "MOVEMENTS";
    StockExportTable["SKUS"] = "SKUS";
    StockExportTable["BOTH"] = "BOTH";
})(StockExportTable || (exports.StockExportTable = StockExportTable = {}));
(0, graphql_1.registerEnumType)(StockExportTable, { name: 'StockExportTable' });
var StockExportFormat;
(function (StockExportFormat) {
    StockExportFormat["XLSX"] = "XLSX";
    StockExportFormat["PDF"] = "PDF";
})(StockExportFormat || (exports.StockExportFormat = StockExportFormat = {}));
(0, graphql_1.registerEnumType)(StockExportFormat, { name: 'StockExportFormat' });
let StockReportFilterInput = class StockReportFilterInput {
    agencyScope;
    from;
    to;
    countryIds;
    merchantId;
    agencyId;
    productId;
    skuIds;
    orderIds;
    saleType;
    stockLevel = StockLevelFilter.ALL;
};
exports.StockReportFilterInput = StockReportFilterInput;
__decorate([
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], StockReportFilterInput.prototype, "agencyScope", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, { message: 'from must be a date' }),
    __metadata("design:type", String)
], StockReportFilterInput.prototype, "from", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}([T ].*)?$/, { message: 'to must be a date' }),
    __metadata("design:type", String)
], StockReportFilterInput.prototype, "to", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], StockReportFilterInput.prototype, "countryIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], StockReportFilterInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(/^\d{1,18}$/),
    __metadata("design:type", String)
], StockReportFilterInput.prototype, "agencyId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], StockReportFilterInput.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], StockReportFilterInput.prototype, "skuIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsInt)({ each: true }),
    __metadata("design:type", Array)
], StockReportFilterInput.prototype, "orderIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockSaleTypeFilter, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(Object.values(StockSaleTypeFilter)),
    __metadata("design:type", String)
], StockReportFilterInput.prototype, "saleType", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockLevelFilter, { defaultValue: StockLevelFilter.ALL }),
    (0, class_validator_1.IsIn)(Object.values(StockLevelFilter)),
    __metadata("design:type", String)
], StockReportFilterInput.prototype, "stockLevel", void 0);
exports.StockReportFilterInput = StockReportFilterInput = __decorate([
    (0, graphql_1.InputType)()
], StockReportFilterInput);
let StockMovementRowModel = class StockMovementRowModel {
    id;
    at;
    skuId;
    skuCode;
    variety;
    countryCode;
    productId;
    productTitle;
    ownership;
    ownerName;
    orderId;
    byName;
    statusAtMove;
    changeKind;
    qty;
    stockAfter;
};
exports.StockMovementRowModel = StockMovementRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "at", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "skuCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "variety", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "productTitle", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockOwnership),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "ownership", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "ownerName", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "byName", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockMoveStatus),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "statusAtMove", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockChangeKind),
    __metadata("design:type", String)
], StockMovementRowModel.prototype, "changeKind", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockMovementRowModel.prototype, "qty", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockMovementRowModel.prototype, "stockAfter", void 0);
exports.StockMovementRowModel = StockMovementRowModel = __decorate([
    (0, graphql_1.ObjectType)()
], StockMovementRowModel);
let StockMovementPageModel = class StockMovementPageModel {
    rows;
    total;
    page;
    pageSize;
    capped;
    unitsIn;
    unitsOut;
};
exports.StockMovementPageModel = StockMovementPageModel;
__decorate([
    (0, graphql_1.Field)(() => [StockMovementRowModel]),
    __metadata("design:type", Array)
], StockMovementPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockMovementPageModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockMovementPageModel.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockMovementPageModel.prototype, "pageSize", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], StockMovementPageModel.prototype, "capped", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockMovementPageModel.prototype, "unitsIn", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockMovementPageModel.prototype, "unitsOut", void 0);
exports.StockMovementPageModel = StockMovementPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], StockMovementPageModel);
let StockSkuRowModel = class StockSkuRowModel {
    skuId;
    skuCode;
    variety;
    countryCode;
    productId;
    productTitle;
    productThumbnail;
    productSlug;
    productStorefront;
    ownership;
    ownerName;
    stock;
    virtualStock;
    band;
    accountId;
    accountLabel;
    skuListId;
};
exports.StockSkuRowModel = StockSkuRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "skuId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "skuCode", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "variety", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "countryCode", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "productId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "productTitle", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "productThumbnail", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "productSlug", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "productStorefront", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockOwnership),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "ownership", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "ownerName", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockSkuRowModel.prototype, "stock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockSkuRowModel.prototype, "virtualStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockBandGql),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "band", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Number)
], StockSkuRowModel.prototype, "accountId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "accountLabel", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", String)
], StockSkuRowModel.prototype, "skuListId", void 0);
exports.StockSkuRowModel = StockSkuRowModel = __decorate([
    (0, graphql_1.ObjectType)()
], StockSkuRowModel);
let StockSkuOptionModel = class StockSkuOptionModel {
    id;
    code;
    productTitle;
    variety;
};
exports.StockSkuOptionModel = StockSkuOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], StockSkuOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StockSkuOptionModel.prototype, "code", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StockSkuOptionModel.prototype, "productTitle", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], StockSkuOptionModel.prototype, "variety", void 0);
exports.StockSkuOptionModel = StockSkuOptionModel = __decorate([
    (0, graphql_1.ObjectType)()
], StockSkuOptionModel);
let StockProductOptionModel = class StockProductOptionModel {
    id;
    title;
};
exports.StockProductOptionModel = StockProductOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], StockProductOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], StockProductOptionModel.prototype, "title", void 0);
exports.StockProductOptionModel = StockProductOptionModel = __decorate([
    (0, graphql_1.ObjectType)()
], StockProductOptionModel);
let StockSkuPageModel = class StockSkuPageModel {
    rows;
    total;
    page;
    pageSize;
    totalSkus;
    outOfStock;
    lowStock;
    totalStock;
};
exports.StockSkuPageModel = StockSkuPageModel;
__decorate([
    (0, graphql_1.Field)(() => [StockSkuRowModel]),
    __metadata("design:type", Array)
], StockSkuPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockSkuPageModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockSkuPageModel.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockSkuPageModel.prototype, "pageSize", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockSkuPageModel.prototype, "totalSkus", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockSkuPageModel.prototype, "outOfStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockSkuPageModel.prototype, "lowStock", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], StockSkuPageModel.prototype, "totalStock", void 0);
exports.StockSkuPageModel = StockSkuPageModel = __decorate([
    (0, graphql_1.ObjectType)()
], StockSkuPageModel);
exports.STOCK_PAGE_MAX = 200;
exports.STOCK_PAGE_DEFAULT = 25;
let StockMovementQueryArgs = class StockMovementQueryArgs {
    page = 1;
    pageSize = exports.STOCK_PAGE_DEFAULT;
    sortField = StockMoveSortField.AT;
    sortDir = StockSortDir.DESC;
};
exports.StockMovementQueryArgs = StockMovementQueryArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Object)
], StockMovementQueryArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: exports.STOCK_PAGE_DEFAULT }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(exports.STOCK_PAGE_MAX),
    __metadata("design:type", Object)
], StockMovementQueryArgs.prototype, "pageSize", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockMoveSortField, { defaultValue: StockMoveSortField.AT }),
    (0, class_validator_1.IsIn)(Object.values(StockMoveSortField)),
    __metadata("design:type", String)
], StockMovementQueryArgs.prototype, "sortField", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockSortDir, { defaultValue: StockSortDir.DESC }),
    (0, class_validator_1.IsIn)(Object.values(StockSortDir)),
    __metadata("design:type", String)
], StockMovementQueryArgs.prototype, "sortDir", void 0);
exports.StockMovementQueryArgs = StockMovementQueryArgs = __decorate([
    (0, graphql_1.InputType)()
], StockMovementQueryArgs);
let StockSkuQueryArgs = class StockSkuQueryArgs {
    page = 1;
    pageSize = exports.STOCK_PAGE_DEFAULT;
    sortField = StockSkuSortField.STOCK;
    sortDir = StockSortDir.ASC;
};
exports.StockSkuQueryArgs = StockSkuQueryArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Object)
], StockSkuQueryArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: exports.STOCK_PAGE_DEFAULT }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(exports.STOCK_PAGE_MAX),
    __metadata("design:type", Object)
], StockSkuQueryArgs.prototype, "pageSize", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockSkuSortField, { defaultValue: StockSkuSortField.STOCK }),
    (0, class_validator_1.IsIn)(Object.values(StockSkuSortField)),
    __metadata("design:type", String)
], StockSkuQueryArgs.prototype, "sortField", void 0);
__decorate([
    (0, graphql_1.Field)(() => StockSortDir, { defaultValue: StockSortDir.ASC }),
    (0, class_validator_1.IsIn)(Object.values(StockSortDir)),
    __metadata("design:type", String)
], StockSkuQueryArgs.prototype, "sortDir", void 0);
exports.StockSkuQueryArgs = StockSkuQueryArgs = __decorate([
    (0, graphql_1.InputType)()
], StockSkuQueryArgs);
//# sourceMappingURL=stock-report.models.js.map