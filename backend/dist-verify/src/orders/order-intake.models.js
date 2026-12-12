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
exports.OrderImportColumnModel = exports.OrderImportResultModel = exports.OrderImportOutcomeModel = exports.ImportOrdersInput = exports.OrderImportGroupInput = exports.OrderImportRowInput = exports.OrderPlanModel = exports.OrderPlanRowModel = exports.PlanOrderImportInput = exports.OrderPlanRowInput = exports.OrderImportScopeInput = exports.OrderFeeProfileScopeModel = exports.OrderFeeProfileOptionModel = exports.CreatedOrderModel = exports.CreateOrderInputGql = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const class_transformer_1 = require("class-transformer");
const orders_models_1 = require("./orders.models");
const order_import_constants_1 = require("./order-import.constants");
let CreateOrderInputGql = class CreateOrderInputGql {
    type;
    merchantId;
    countryId;
    feeProfileId;
    dropProfileId;
    clientName;
    phoneCode;
    phone;
    cityId;
    areaId;
    lat;
    lng;
    address;
    nationalAddress;
};
exports.CreateOrderInputGql = CreateOrderInputGql;
__decorate([
    (0, graphql_1.Field)(() => orders_models_1.OrderTypeGql, {
        description: 'Frozen at creation. It decides where the order starts, which stock pool it may draw from, and whether we hold its goods and money.',
    }),
    (0, class_validator_1.IsEnum)(orders_models_1.OrderTypeGql),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, {
        description: 'Who owns the order — the marketer on drop-shipping, the merchant on every other type.',
    }),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateOrderInputGql.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, {
        nullable: true,
        description: 'REQUIRED for call_center / logistic / full_operation and refused on drop_shipping — ck_orders_profile and ck_orders_dropship. It is the price list the work is billed against, and on logistic/full_operation it also decides whether stock and finance are ours.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], CreateOrderInputGql.prototype, "feeProfileId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, {
        nullable: true,
        description: '098. OPTIONAL private drop-shipping profile (drop_shipping orders only). Leave empty for the default product — nothing changes for those orders.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], CreateOrderInputGql.prototype, "dropProfileId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "clientName", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'The dial prefix chosen in the form, digits only. A HINT: a prefix pasted into `phone` overrides it, because an agent who pastes a Kuwaiti number into a Saudi form has a Kuwaiti customer.',
    }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(6),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "phoneCode", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'Whatever was typed or pasted. Normalised SERVER-SIDE — `clients.phone_e164` is UNIQUE and that only holds while one code path produces the value.',
    }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "cityId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "areaId", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true, description: 'Decimal degrees. Stored only with lng.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "lat", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true, description: 'Decimal degrees. Stored only with lat.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "lng", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "address", void 0);
__decorate([
    (0, graphql_1.Field)({
        nullable: true,
        description: 'Short national address (e.g. Saudi "Wasel" code). Stored on the client and snapshotted onto the order. `clients.national_address` is VARCHAR(190).',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(190),
    __metadata("design:type", String)
], CreateOrderInputGql.prototype, "nationalAddress", void 0);
exports.CreateOrderInputGql = CreateOrderInputGql = __decorate([
    (0, graphql_1.InputType)()
], CreateOrderInputGql);
let CreatedOrderModel = class CreatedOrderModel {
    id;
};
exports.CreatedOrderModel = CreatedOrderModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], CreatedOrderModel.prototype, "id", void 0);
exports.CreatedOrderModel = CreatedOrderModel = __decorate([
    (0, graphql_1.ObjectType)('CreatedOrder')
], CreatedOrderModel);
let OrderFeeProfileOptionModel = class OrderFeeProfileOptionModel {
    id;
    name;
    isPublic;
    inventory;
    payment;
};
exports.OrderFeeProfileOptionModel = OrderFeeProfileOptionModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderFeeProfileOptionModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderFeeProfileOptionModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'TRUE = a standard price list; FALSE = negotiated.' }),
    __metadata("design:type", Boolean)
], OrderFeeProfileOptionModel.prototype, "isPublic", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'Do WE hold the goods under this contract?' }),
    __metadata("design:type", Boolean)
], OrderFeeProfileOptionModel.prototype, "inventory", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'Do WE hold the money under this contract?' }),
    __metadata("design:type", Boolean)
], OrderFeeProfileOptionModel.prototype, "payment", void 0);
exports.OrderFeeProfileOptionModel = OrderFeeProfileOptionModel = __decorate([
    (0, graphql_1.ObjectType)('OrderFeeProfileOption')
], OrderFeeProfileOptionModel);
let OrderFeeProfileScopeModel = class OrderFeeProfileScopeModel {
    id;
    countryId;
    operation;
    coldName;
};
exports.OrderFeeProfileScopeModel = OrderFeeProfileScopeModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderFeeProfileScopeModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderFeeProfileScopeModel.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'call_center | logistic | full_operation' }),
    __metadata("design:type", String)
], OrderFeeProfileScopeModel.prototype, "operation", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Cold Orders only: the profile NAME (env COLD_FEE_PROFILE_NAME, default "Cold Sales") looked up in whichever country the agent switches to.',
    }),
    __metadata("design:type", String)
], OrderFeeProfileScopeModel.prototype, "coldName", void 0);
exports.OrderFeeProfileScopeModel = OrderFeeProfileScopeModel = __decorate([
    (0, graphql_1.ObjectType)('OrderFeeProfileScope')
], OrderFeeProfileScopeModel);
let OrderImportScopeInput = class OrderImportScopeInput {
    type;
    merchantId;
    countryId;
    feeProfileId;
    dropProfileId;
};
exports.OrderImportScopeInput = OrderImportScopeInput;
__decorate([
    (0, graphql_1.Field)(() => orders_models_1.OrderTypeGql),
    (0, class_validator_1.IsEnum)(orders_models_1.OrderTypeGql),
    __metadata("design:type", String)
], OrderImportScopeInput.prototype, "type", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    (0, class_validator_1.IsNumberString)(),
    __metadata("design:type", String)
], OrderImportScopeInput.prototype, "merchantId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], OrderImportScopeInput.prototype, "countryId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], OrderImportScopeInput.prototype, "feeProfileId", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], OrderImportScopeInput.prototype, "dropProfileId", void 0);
exports.OrderImportScopeInput = OrderImportScopeInput = __decorate([
    (0, graphql_1.InputType)()
], OrderImportScopeInput);
let OrderPlanRowInput = class OrderPlanRowInput {
    row;
    mobile;
    reference;
};
exports.OrderPlanRowInput = OrderPlanRowInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { description: '1-based row number in the operator’s own sheet.' }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], OrderPlanRowInput.prototype, "row", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], OrderPlanRowInput.prototype, "mobile", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], OrderPlanRowInput.prototype, "reference", void 0);
exports.OrderPlanRowInput = OrderPlanRowInput = __decorate([
    (0, graphql_1.InputType)()
], OrderPlanRowInput);
let PlanOrderImportInput = class PlanOrderImportInput {
    scope;
    rows;
};
exports.PlanOrderImportInput = PlanOrderImportInput;
__decorate([
    (0, graphql_1.Field)(() => OrderImportScopeInput),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => OrderImportScopeInput),
    __metadata("design:type", OrderImportScopeInput)
], PlanOrderImportInput.prototype, "scope", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderPlanRowInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(order_import_constants_1.IMPORT_MAX_ROWS),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => OrderPlanRowInput),
    __metadata("design:type", Array)
], PlanOrderImportInput.prototype, "rows", void 0);
exports.PlanOrderImportInput = PlanOrderImportInput = __decorate([
    (0, graphql_1.InputType)()
], PlanOrderImportInput);
let OrderPlanRowModel = class OrderPlanRowModel {
    row;
    groupKey;
    phoneE164;
    error;
};
exports.OrderPlanRowModel = OrderPlanRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderPlanRowModel.prototype, "row", void 0);
__decorate([
    (0, graphql_1.Field)({
        description: 'The order this row belongs to. Rows sharing a key are ONE order and must be sent in the same chunk.',
    }),
    __metadata("design:type", String)
], OrderPlanRowModel.prototype, "groupKey", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderPlanRowModel.prototype, "phoneE164", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, { nullable: true }),
    __metadata("design:type", Object)
], OrderPlanRowModel.prototype, "error", void 0);
exports.OrderPlanRowModel = OrderPlanRowModel = __decorate([
    (0, graphql_1.ObjectType)('OrderPlanRow')
], OrderPlanRowModel);
let OrderPlanModel = class OrderPlanModel {
    totalRows;
    groupCount;
    rows;
};
exports.OrderPlanModel = OrderPlanModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderPlanModel.prototype, "totalRows", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { description: 'How many ORDERS the sheet will produce.' }),
    __metadata("design:type", Number)
], OrderPlanModel.prototype, "groupCount", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderPlanRowModel]),
    __metadata("design:type", Array)
], OrderPlanModel.prototype, "rows", void 0);
exports.OrderPlanModel = OrderPlanModel = __decorate([
    (0, graphql_1.ObjectType)('OrderPlan')
], OrderPlanModel);
let OrderImportRowInput = class OrderImportRowInput {
    row;
    product;
    name;
    mobile;
    address;
    quantity;
    codAmount;
    reference;
    city;
    area;
    note;
    lat;
    lng;
    nationalAddress;
};
exports.OrderImportRowInput = OrderImportRowInput;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], OrderImportRowInput.prototype, "row", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "product", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(64),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "mobile", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(600),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "address", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'Whole number as text — the sheet may hand us "3.0".' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(16),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "quantity", void 0);
__decorate([
    (0, graphql_1.Field)({ description: 'Decimal as text. The WHOLE order’s price, repeated per row.' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(24),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "codAmount", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "reference", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "city", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "area", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1200),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "note", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(24),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "lat", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(24),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "lng", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], OrderImportRowInput.prototype, "nationalAddress", void 0);
exports.OrderImportRowInput = OrderImportRowInput = __decorate([
    (0, graphql_1.InputType)()
], OrderImportRowInput);
let OrderImportGroupInput = class OrderImportGroupInput {
    key;
    rows;
};
exports.OrderImportGroupInput = OrderImportGroupInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(160),
    __metadata("design:type", String)
], OrderImportGroupInput.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderImportRowInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(200),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => OrderImportRowInput),
    __metadata("design:type", Array)
], OrderImportGroupInput.prototype, "rows", void 0);
exports.OrderImportGroupInput = OrderImportGroupInput = __decorate([
    (0, graphql_1.InputType)()
], OrderImportGroupInput);
let ImportOrdersInput = class ImportOrdersInput {
    scope;
    groups;
    seenPhones;
};
exports.ImportOrdersInput = ImportOrdersInput;
__decorate([
    (0, graphql_1.Field)(() => OrderImportScopeInput),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => OrderImportScopeInput),
    __metadata("design:type", OrderImportScopeInput)
], ImportOrdersInput.prototype, "scope", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderImportGroupInput]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(600),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => OrderImportGroupInput),
    __metadata("design:type", Array)
], ImportOrdersInput.prototype, "groups", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], {
        nullable: true,
        description: 'Phones (E.164) imported by EARLIER chunks of this same file. Echoed back from each chunk’s `importedPhones` — this is what makes the in-file duplicate check work across a chunk boundary with no server-side session.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(order_import_constants_1.IMPORT_MAX_ROWS),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], ImportOrdersInput.prototype, "seenPhones", void 0);
exports.ImportOrdersInput = ImportOrdersInput = __decorate([
    (0, graphql_1.InputType)()
], ImportOrdersInput);
let OrderImportOutcomeModel = class OrderImportOutcomeModel {
    row;
    groupKey;
    ok;
    reason;
    message;
    orderId;
    clientName;
    phone;
    products;
};
exports.OrderImportOutcomeModel = OrderImportOutcomeModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { description: 'The FIRST sheet row of this order.' }),
    __metadata("design:type", Number)
], OrderImportOutcomeModel.prototype, "row", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderImportOutcomeModel.prototype, "groupKey", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderImportOutcomeModel.prototype, "ok", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'Machine code — missing_field, duplicated, …',
    }),
    __metadata("design:type", Object)
], OrderImportOutcomeModel.prototype, "reason", void 0);
__decorate([
    (0, graphql_1.Field)(() => String, {
        nullable: true,
        description: 'The sentence shown to the operator.',
    }),
    __metadata("design:type", Object)
], OrderImportOutcomeModel.prototype, "message", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID, { nullable: true }),
    __metadata("design:type", Object)
], OrderImportOutcomeModel.prototype, "orderId", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderImportOutcomeModel.prototype, "clientName", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderImportOutcomeModel.prototype, "phone", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderImportOutcomeModel.prototype, "products", void 0);
exports.OrderImportOutcomeModel = OrderImportOutcomeModel = __decorate([
    (0, graphql_1.ObjectType)('OrderImportOutcome')
], OrderImportOutcomeModel);
let OrderImportResultModel = class OrderImportResultModel {
    created;
    skipped;
    outcomes;
    importedPhones;
};
exports.OrderImportResultModel = OrderImportResultModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderImportResultModel.prototype, "created", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], OrderImportResultModel.prototype, "skipped", void 0);
__decorate([
    (0, graphql_1.Field)(() => [OrderImportOutcomeModel]),
    __metadata("design:type", Array)
], OrderImportResultModel.prototype, "outcomes", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], {
        description: 'Accumulate these and send them as `seenPhones` on the next chunk.',
    }),
    __metadata("design:type", Array)
], OrderImportResultModel.prototype, "importedPhones", void 0);
exports.OrderImportResultModel = OrderImportResultModel = __decorate([
    (0, graphql_1.ObjectType)('OrderImportResult')
], OrderImportResultModel);
let OrderImportColumnModel = class OrderImportColumnModel {
    key;
    label;
    required;
    hint;
    aliases;
};
exports.OrderImportColumnModel = OrderImportColumnModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderImportColumnModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderImportColumnModel.prototype, "label", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], OrderImportColumnModel.prototype, "required", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], OrderImportColumnModel.prototype, "hint", void 0);
__decorate([
    (0, graphql_1.Field)(() => [String], {
        description: 'Header fragments that identify this field in SOMEONE ELSE’S sheet. The client’s auto-mapper scores against these.',
    }),
    __metadata("design:type", Array)
], OrderImportColumnModel.prototype, "aliases", void 0);
exports.OrderImportColumnModel = OrderImportColumnModel = __decorate([
    (0, graphql_1.ObjectType)('OrderImportColumn')
], OrderImportColumnModel);
//# sourceMappingURL=order-intake.models.js.map