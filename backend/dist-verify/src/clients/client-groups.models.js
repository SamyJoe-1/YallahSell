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
exports.SetClientGroupsInput = exports.ClientGroupMode = exports.SaveClientGroupInput = exports.ClientGroupPageModel = exports.ClientGroupRowModel = exports.ClientGroupAgentModel = exports.ClientGroupRefModel = exports.ClientGroupListArgs = void 0;
const graphql_1 = require("@nestjs/graphql");
const class_validator_1 = require("class-validator");
const admin_models_1 = require("../admin/admin.models");
let ClientGroupListArgs = class ClientGroupListArgs {
    page = 1;
    perPage = 25;
    search;
};
exports.ClientGroupListArgs = ClientGroupListArgs;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 1 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100_000),
    __metadata("design:type", Number)
], ClientGroupListArgs.prototype, "page", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int, { defaultValue: 25 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Number)
], ClientGroupListArgs.prototype, "perPage", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], ClientGroupListArgs.prototype, "search", void 0);
exports.ClientGroupListArgs = ClientGroupListArgs = __decorate([
    (0, graphql_1.ArgsType)()
], ClientGroupListArgs);
let ClientGroupRefModel = class ClientGroupRefModel {
    id;
    name;
};
exports.ClientGroupRefModel = ClientGroupRefModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientGroupRefModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientGroupRefModel.prototype, "name", void 0);
exports.ClientGroupRefModel = ClientGroupRefModel = __decorate([
    (0, graphql_1.ObjectType)('ClientGroupRef')
], ClientGroupRefModel);
let ClientGroupAgentModel = class ClientGroupAgentModel {
    id;
    name;
};
exports.ClientGroupAgentModel = ClientGroupAgentModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], ClientGroupAgentModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientGroupAgentModel.prototype, "name", void 0);
exports.ClientGroupAgentModel = ClientGroupAgentModel = __decorate([
    (0, graphql_1.ObjectType)('ClientGroupAgent')
], ClientGroupAgentModel);
let ClientGroupRowModel = class ClientGroupRowModel {
    id;
    name;
    createdAt;
    clients;
    total;
    confirmed;
    cancelled;
    delivered;
    returned;
    active;
    cod;
    sales;
    currencySymbol;
    agents;
};
exports.ClientGroupRowModel = ClientGroupRowModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientGroupRowModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientGroupRowModel.prototype, "name", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], ClientGroupRowModel.prototype, "createdAt", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientGroupRowModel.prototype, "clients", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientGroupRowModel.prototype, "total", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientGroupRowModel.prototype, "confirmed", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientGroupRowModel.prototype, "cancelled", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientGroupRowModel.prototype, "delivered", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientGroupRowModel.prototype, "returned", void 0);
__decorate([
    (0, graphql_1.Field)(() => graphql_1.Int),
    __metadata("design:type", Number)
], ClientGroupRowModel.prototype, "active", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientGroupRowModel.prototype, "cod", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientGroupRowModel.prototype, "sales", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], ClientGroupRowModel.prototype, "currencySymbol", void 0);
__decorate([
    (0, graphql_1.Field)(() => [ClientGroupAgentModel]),
    __metadata("design:type", Array)
], ClientGroupRowModel.prototype, "agents", void 0);
exports.ClientGroupRowModel = ClientGroupRowModel = __decorate([
    (0, graphql_1.ObjectType)('ClientGroupRow')
], ClientGroupRowModel);
let ClientGroupPageModel = class ClientGroupPageModel {
    rows;
    pageInfo;
};
exports.ClientGroupPageModel = ClientGroupPageModel;
__decorate([
    (0, graphql_1.Field)(() => [ClientGroupRowModel]),
    __metadata("design:type", Array)
], ClientGroupPageModel.prototype, "rows", void 0);
__decorate([
    (0, graphql_1.Field)(() => admin_models_1.PageInfoModel),
    __metadata("design:type", admin_models_1.PageInfoModel)
], ClientGroupPageModel.prototype, "pageInfo", void 0);
exports.ClientGroupPageModel = ClientGroupPageModel = __decorate([
    (0, graphql_1.ObjectType)('ClientGroupPage')
], ClientGroupPageModel);
let SaveClientGroupInput = class SaveClientGroupInput {
    name;
};
exports.SaveClientGroupInput = SaveClientGroupInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(1),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], SaveClientGroupInput.prototype, "name", void 0);
exports.SaveClientGroupInput = SaveClientGroupInput = __decorate([
    (0, graphql_1.InputType)()
], SaveClientGroupInput);
var ClientGroupMode;
(function (ClientGroupMode) {
    ClientGroupMode["add"] = "add";
    ClientGroupMode["remove"] = "remove";
})(ClientGroupMode || (exports.ClientGroupMode = ClientGroupMode = {}));
(0, graphql_1.registerEnumType)(ClientGroupMode, { name: 'ClientGroupMode' });
let SetClientGroupsInput = class SetClientGroupsInput {
    clientIds;
    groupIds;
    mode;
};
exports.SetClientGroupsInput = SetClientGroupsInput;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.IsNumberString)({ no_symbols: true }, { each: true }),
    __metadata("design:type", Array)
], SetClientGroupsInput.prototype, "clientIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.Int]),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ArrayMaxSize)(50),
    (0, class_validator_1.IsInt)({ each: true }),
    (0, class_validator_1.Min)(1, { each: true }),
    __metadata("design:type", Array)
], SetClientGroupsInput.prototype, "groupIds", void 0);
__decorate([
    (0, graphql_1.Field)(() => ClientGroupMode),
    (0, class_validator_1.IsEnum)(ClientGroupMode),
    __metadata("design:type", String)
], SetClientGroupsInput.prototype, "mode", void 0);
exports.SetClientGroupsInput = SetClientGroupsInput = __decorate([
    (0, graphql_1.InputType)()
], SetClientGroupsInput);
//# sourceMappingURL=client-groups.models.js.map