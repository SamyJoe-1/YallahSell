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
exports.ImportClientsResultModel = exports.ImportClientRowResultModel = exports.ImportClientsInput = exports.ImportClientRowInput = exports.CreateClientInput = exports.ClientOrderDefaultsModel = exports.ClientOrderCreatedModel = exports.CreateClientOrderInput = exports.ClientOrderType = exports.ClientOrderOutcome = exports.ClientProfileModel = exports.ClientOrderModel = exports.ClientOrderLineModel = exports.ClientPartnerModel = exports.ClientTabCountsModel = exports.ClientPageModel = exports.ClientRowModel = exports.ClientLastOrderModel = exports.ClientExportArgs = exports.ClientListArgs = exports.ClientTab = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const admin_models_1 = require("../admin/admin.models");
const admin_args_1 = require("../admin/admin.args");
const client_groups_models_1 = require("./client-groups.models");
var ClientTab;
(function (ClientTab) {
    ClientTab["all"] = "all";
    ClientTab["active"] = "active";
    ClientTab["junk"] = "junk";
    ClientTab["hidden"] = "hidden";
    ClientTab["fresh"] = "fresh";
})(ClientTab || (exports.ClientTab = ClientTab = {}));
(0, graphql_1.registerEnumType)(ClientTab, { name: 'ClientTab' });
let ClientListArgs = class ClientListArgs {
    page = 1;
    perPage = 25;
    tab = ClientTab.all;
    search;
    datePreset = admin_args_1.DatePreset.all;
    dateFrom;
    dateTo;
    statuses;
    merchantIds;
    productIds;
    groupIds;
    sort;
    dir = admin_args_1.SortDir.desc;
};
exports.ClientListArgs = ClientListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100_000),
    __metadata("design:type", Number)
], ClientListArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], ClientListArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)(() => ClientTab, { defaultValue: ClientTab.all }),
    (0, class_validator_1.IsEnum)(ClientTab),
    __metadata("design:type", String)
], ClientListArgs.prototype, "tab", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], ClientListArgs.prototype, "search", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_args_1.DatePreset, { defaultValue: admin_args_1.DatePreset.all }),
    (0, class_validator_1.IsIn)(Object.values(admin_args_1.DatePreset)),
    __metadata("design:type", String)
], ClientListArgs.prototype, "datePreset", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(16),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/),
    __metadata("design:type", String)
], ClientListArgs.prototype, "dateFrom", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(16),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/),
    __metadata("design:type", String)
], ClientListArgs.prototype, "dateTo", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(20),
    (0, class_validator_1.IsIn)(['pending', 'processing', 'no_answer', 'cancelled', 'confirmed', 'wfd', 'dip', 'delivered', 'returned', 'delayed'], { each: true }),
    __metadata("design:type", Array)
], ClientListArgs.prototype, "statuses", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.Matches)(/^\d{1,20}$/, { each: true }),
    __metadata("design:type", Array)
], ClientListArgs.prototype, "merchantIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.Matches)(/^\d{1,10}$/, { each: true }),
    __metadata("design:type", Array)
], ClientListArgs.prototype, "productIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.Matches)(/^\d{1,10}$/, { each: true }),
    __metadata("design:type", Array)
], ClientListArgs.prototype, "groupIds", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(['lastOrder', 'id', 'cod', 'cancelled', 'confirmed', 'delivered', 'returned']),
    __metadata("design:type", String)
], ClientListArgs.prototype, "sort", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_args_1.SortDir, { defaultValue: admin_args_1.SortDir.desc }),
    (0, class_validator_1.IsIn)(Object.values(admin_args_1.SortDir)),
    __metadata("design:type", String)
], ClientListArgs.prototype, "dir", void 0);
exports.ClientListArgs = ClientListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ClientListArgs);
let ClientExportArgs = class ClientExportArgs extends admin_args_1.AdminListArgs {
    tab = ClientTab.all;
    statuses;
    merchantIds;
    productIds;
    groupIds;
    columns;
};
exports.ClientExportArgs = ClientExportArgs;
__decorate([
    (0, graphql_1.Field)(() => ClientTab, { defaultValue: ClientTab.all }),
    (0, class_validator_1.IsEnum)(ClientTab),
    __metadata("design:type", String)
], ClientExportArgs.prototype, "tab", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(20),
    (0, class_validator_1.IsIn)(['pending', 'processing', 'no_answer', 'cancelled', 'confirmed', 'wfd', 'dip', 'delivered', 'returned', 'delayed'], { each: true }),
    __metadata("design:type", Array)
], ClientExportArgs.prototype, "statuses", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.Matches)(/^\d{1,20}$/, { each: true }),
    __metadata("design:type", Array)
], ClientExportArgs.prototype, "merchantIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.Matches)(/^\d{1,10}$/, { each: true }),
    __metadata("design:type", Array)
], ClientExportArgs.prototype, "productIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.Matches)(/^\d{1,10}$/, { each: true }),
    __metadata("design:type", Array)
], ClientExportArgs.prototype, "groupIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(32),
    (0, class_validator_1.IsString)({ each: true }),
    (0, class_validator_1.MaxLength)(40, { each: true }),
    __metadata("design:type", Array)
], ClientExportArgs.prototype, "columns", void 0);
exports.ClientExportArgs = ClientExportArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ClientExportArgs);
let ClientLastOrderModel = class ClientLastOrderModel {
    id;
    idLabel;
    type;
    status;
    createdAt;
    finishedAt;
};
exports.ClientLastOrderModel = ClientLastOrderModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ClientLastOrderModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientLastOrderModel.prototype, "idLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientLastOrderModel.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientLastOrderModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], ClientLastOrderModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], ClientLastOrderModel.prototype, "finishedAt", void 0);
exports.ClientLastOrderModel = ClientLastOrderModel = __decorate([
    (0, graphql_1.ObjectType)('ClientLastOrder')
], ClientLastOrderModel);
let ClientRowModel = class ClientRowModel {
    id;
    name;
    phoneCode;
    phoneNational;
    countryId;
    createdAt;
    hidden;
    total;
    confirmed;
    cancelled;
    delivered;
    returned;
    active;
    codUsd;
    salesUsd;
    codLocal;
    salesLocal;
    currencySymbol;
    lastOrder;
    allOrders;
    groups;
};
exports.ClientRowModel = ClientRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ClientRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientRowModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientRowModel.prototype, "phoneCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientRowModel.prototype, "phoneNational", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], ClientRowModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], ClientRowModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ClientRowModel.prototype, "hidden", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientRowModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientRowModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientRowModel.prototype, "cancelled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientRowModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientRowModel.prototype, "returned", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientRowModel.prototype, "codUsd", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientRowModel.prototype, "salesUsd", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientRowModel.prototype, "codLocal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientRowModel.prototype, "salesLocal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientRowModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(() => ClientLastOrderModel, { nullable: true }),
    __metadata("design:type", Object)
], ClientRowModel.prototype, "lastOrder", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], ClientRowModel.prototype, "allOrders", void 0);
__decorate([
    (0, graphql_1.Field)(() => [client_groups_models_1.ClientGroupRefModel]),
    __metadata("design:type", Array)
], ClientRowModel.prototype, "groups", void 0);
exports.ClientRowModel = ClientRowModel = __decorate([
    (0, graphql_1.ObjectType)('ClientRow')
], ClientRowModel);
let ClientPageModel = class ClientPageModel {
    rows;
    pageInfo;
    indexing;
};
exports.ClientPageModel = ClientPageModel;
__decorate([
    (0, graphql_1.Field)(() => [ClientRowModel]),
    __metadata("design:type", Array)
], ClientPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], ClientPageModel.prototype, "pageInfo", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ClientPageModel.prototype, "indexing", void 0);
exports.ClientPageModel = ClientPageModel = __decorate([
    (0, graphql_1.ObjectType)('ClientPage')
], ClientPageModel);
let ClientTabCountsModel = class ClientTabCountsModel {
    all;
    active;
    junk;
    hidden;
    fresh;
};
exports.ClientTabCountsModel = ClientTabCountsModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientTabCountsModel.prototype, "all", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientTabCountsModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientTabCountsModel.prototype, "junk", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientTabCountsModel.prototype, "hidden", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientTabCountsModel.prototype, "fresh", void 0);
exports.ClientTabCountsModel = ClientTabCountsModel = __decorate([
    (0, graphql_1.ObjectType)('ClientTabCounts')
], ClientTabCountsModel);
let ClientPartnerModel = class ClientPartnerModel {
    id;
    name;
    username;
    avatar;
    total;
    confirmed;
    cancelled;
    delivered;
    returned;
    active;
    codUsd;
    salesUsd;
    codLocal;
    salesLocal;
    currencySymbol;
};
exports.ClientPartnerModel = ClientPartnerModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ClientPartnerModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientPartnerModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ClientPartnerModel.prototype, "username", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ClientPartnerModel.prototype, "avatar", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientPartnerModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientPartnerModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientPartnerModel.prototype, "cancelled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientPartnerModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientPartnerModel.prototype, "returned", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientPartnerModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientPartnerModel.prototype, "codUsd", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientPartnerModel.prototype, "salesUsd", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientPartnerModel.prototype, "codLocal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientPartnerModel.prototype, "salesLocal", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientPartnerModel.prototype, "currencySymbol", void 0);
exports.ClientPartnerModel = ClientPartnerModel = __decorate([
    (0, graphql_1.ObjectType)('ClientPartner')
], ClientPartnerModel);
let ClientOrderLineModel = class ClientOrderLineModel {
    title;
    titleAr;
    kind;
    qty;
};
exports.ClientOrderLineModel = ClientOrderLineModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientOrderLineModel.prototype, "title", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ClientOrderLineModel.prototype, "titleAr", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientOrderLineModel.prototype, "kind", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientOrderLineModel.prototype, "qty", void 0);
exports.ClientOrderLineModel = ClientOrderLineModel = __decorate([
    (0, graphql_1.ObjectType)('ClientOrderLine')
], ClientOrderLineModel);
let ClientOrderModel = class ClientOrderModel {
    id;
    idLabel;
    type;
    status;
    createdAt;
    finishedAt;
    payable;
    currencySymbol;
    lines;
};
exports.ClientOrderModel = ClientOrderModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ClientOrderModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientOrderModel.prototype, "idLabel", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientOrderModel.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientOrderModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], ClientOrderModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => Date, { nullable: true }),
    __metadata("design:type", Object)
], ClientOrderModel.prototype, "finishedAt", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientOrderModel.prototype, "payable", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientOrderModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ClientOrderLineModel]),
    __metadata("design:type", Array)
], ClientOrderModel.prototype, "lines", void 0);
exports.ClientOrderModel = ClientOrderModel = __decorate([
    (0, graphql_1.ObjectType)('ClientOrder')
], ClientOrderModel);
let ClientProfileModel = class ClientProfileModel {
    id;
    name;
    phoneCode;
    phoneNational;
    countryId;
};
exports.ClientProfileModel = ClientProfileModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ClientProfileModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientProfileModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientProfileModel.prototype, "phoneCode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientProfileModel.prototype, "phoneNational", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], ClientProfileModel.prototype, "countryId", void 0);
exports.ClientProfileModel = ClientProfileModel = __decorate([
    (0, graphql_1.ObjectType)('ClientProfile')
], ClientProfileModel);
var ClientOrderOutcome;
(function (ClientOrderOutcome) {
    ClientOrderOutcome["processing"] = "processing";
    ClientOrderOutcome["cancelled"] = "cancelled";
    ClientOrderOutcome["no_answer"] = "no_answer";
})(ClientOrderOutcome || (exports.ClientOrderOutcome = ClientOrderOutcome = {}));
(0, graphql_1.registerEnumType)(ClientOrderOutcome, { name: 'ClientOrderOutcome' });
var ClientOrderType;
(function (ClientOrderType) {
    ClientOrderType["drop_shipping"] = "drop_shipping";
    ClientOrderType["call_center"] = "call_center";
    ClientOrderType["full_operation"] = "full_operation";
})(ClientOrderType || (exports.ClientOrderType = ClientOrderType = {}));
(0, graphql_1.registerEnumType)(ClientOrderType, { name: 'ClientOrderType' });
let CreateClientOrderInput = class CreateClientOrderInput {
    clientId;
    merchantId;
    type;
    profileId;
    agentId;
    outcome;
    cancelReasonId;
};
exports.CreateClientOrderInput = CreateClientOrderInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], CreateClientOrderInput.prototype, "clientId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], CreateClientOrderInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => ClientOrderType),
    (0, class_validator_1.IsEnum)(ClientOrderType),
    __metadata("design:type", String)
], CreateClientOrderInput.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateClientOrderInput.prototype, "profileId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], CreateClientOrderInput.prototype, "agentId", void 0);
__decorate([
    (0, graphql_1.Field)(() => ClientOrderOutcome),
    (0, class_validator_1.IsEnum)(ClientOrderOutcome),
    __metadata("design:type", String)
], CreateClientOrderInput.prototype, "outcome", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateClientOrderInput.prototype, "cancelReasonId", void 0);
exports.CreateClientOrderInput = CreateClientOrderInput = __decorate([
    (0, graphql_1.InputType)()
], CreateClientOrderInput);
let ClientOrderCreatedModel = class ClientOrderCreatedModel {
    orderId;
    status;
};
exports.ClientOrderCreatedModel = ClientOrderCreatedModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ClientOrderCreatedModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientOrderCreatedModel.prototype, "status", void 0);
exports.ClientOrderCreatedModel = ClientOrderCreatedModel = __decorate([
    (0, graphql_1.ObjectType)('ClientOrderCreated')
], ClientOrderCreatedModel);
let ClientOrderDefaultsModel = class ClientOrderDefaultsModel {
    merchantId;
    merchantName;
    type;
    profileId;
    countryId;
};
exports.ClientOrderDefaultsModel = ClientOrderDefaultsModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], ClientOrderDefaultsModel.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ClientOrderDefaultsModel.prototype, "merchantName", void 0);
__decorate([
    (0, graphql_1.Field)(() => ClientOrderType, { nullable: true }),
    __metadata("design:type", Object)
], ClientOrderDefaultsModel.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], ClientOrderDefaultsModel.prototype, "profileId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    __metadata("design:type", Object)
], ClientOrderDefaultsModel.prototype, "countryId", void 0);
exports.ClientOrderDefaultsModel = ClientOrderDefaultsModel = __decorate([
    (0, graphql_1.ObjectType)('ClientOrderDefaults')
], ClientOrderDefaultsModel);
let CreateClientInput = class CreateClientInput {
    name;
    phone;
    countryId;
    cityId;
    areaId;
    address;
    note;
};
exports.CreateClientInput = CreateClientInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CreateClientInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], CreateClientInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateClientInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], CreateClientInput.prototype, "cityId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], CreateClientInput.prototype, "areaId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], CreateClientInput.prototype, "address", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    __metadata("design:type", String)
], CreateClientInput.prototype, "note", void 0);
exports.CreateClientInput = CreateClientInput = __decorate([
    (0, graphql_1.InputType)()
], CreateClientInput);
let ImportClientRowInput = class ImportClientRowInput {
    row;
    name;
    phone;
    country;
    city;
    area;
    address;
    note;
};
exports.ImportClientRowInput = ImportClientRowInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ImportClientRowInput.prototype, "row", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], ImportClientRowInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], ImportClientRowInput.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], ImportClientRowInput.prototype, "country", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], ImportClientRowInput.prototype, "city", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], ImportClientRowInput.prototype, "area", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(600),
    __metadata("design:type", String)
], ImportClientRowInput.prototype, "address", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1100),
    __metadata("design:type", String)
], ImportClientRowInput.prototype, "note", void 0);
exports.ImportClientRowInput = ImportClientRowInput = __decorate([
    (0, graphql_1.InputType)()
], ImportClientRowInput);
let ImportClientsInput = class ImportClientsInput {
    rows;
};
exports.ImportClientsInput = ImportClientsInput;
__decorate([
    (0, graphql_1.Field)(() => [ImportClientRowInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ImportClientRowInput),
    __metadata("design:type", Array)
], ImportClientsInput.prototype, "rows", void 0);
exports.ImportClientsInput = ImportClientsInput = __decorate([
    (0, graphql_1.InputType)()
], ImportClientsInput);
let ImportClientRowResultModel = class ImportClientRowResultModel {
    row;
    status;
    reason;
    detail;
    clientId;
};
exports.ImportClientRowResultModel = ImportClientRowResultModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ImportClientRowResultModel.prototype, "row", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ImportClientRowResultModel.prototype, "status", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ImportClientRowResultModel.prototype, "reason", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], ImportClientRowResultModel.prototype, "detail", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], ImportClientRowResultModel.prototype, "clientId", void 0);
exports.ImportClientRowResultModel = ImportClientRowResultModel = __decorate([
    (0, graphql_1.ObjectType)('ImportClientRowResult')
], ImportClientRowResultModel);
let ImportClientsResultModel = class ImportClientsResultModel {
    created;
    skipped;
    failed;
    rows;
};
exports.ImportClientsResultModel = ImportClientsResultModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ImportClientsResultModel.prototype, "created", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ImportClientsResultModel.prototype, "skipped", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ImportClientsResultModel.prototype, "failed", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ImportClientRowResultModel]),
    __metadata("design:type", Array)
], ImportClientsResultModel.prototype, "rows", void 0);
exports.ImportClientsResultModel = ImportClientsResultModel = __decorate([
    (0, graphql_1.ObjectType)('ImportClientsResult')
], ImportClientsResultModel);
//# sourceMappingURL=clients.models.js.map