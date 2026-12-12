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
exports.ClientConfig = exports.InHouseMerchantsModel = exports.AppSettingModel = void 0;
const graphql_1 = require("@nestjs/graphql");
let AppSettingModel = class AppSettingModel {
    id;
    key;
    value;
    description;
    updatedById;
    updatedAt;
};
exports.AppSettingModel = AppSettingModel;
__decorate([
    (0, graphql_1.Field)(() => graphql_1.ID),
    __metadata("design:type", String)
], AppSettingModel.prototype, "id", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AppSettingModel.prototype, "key", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], AppSettingModel.prototype, "value", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AppSettingModel.prototype, "description", void 0);
__decorate([
    (0, graphql_1.Field)({ nullable: true }),
    __metadata("design:type", String)
], AppSettingModel.prototype, "updatedById", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Date)
], AppSettingModel.prototype, "updatedAt", void 0);
exports.AppSettingModel = AppSettingModel = __decorate([
    (0, graphql_1.ObjectType)()
], AppSettingModel);
let InHouseMerchantsModel = class InHouseMerchantsModel {
    ids;
};
exports.InHouseMerchantsModel = InHouseMerchantsModel;
__decorate([
    (0, graphql_1.Field)(() => [graphql_1.ID]),
    __metadata("design:type", Array)
], InHouseMerchantsModel.prototype, "ids", void 0);
exports.InHouseMerchantsModel = InHouseMerchantsModel = __decorate([
    (0, graphql_1.ObjectType)()
], InHouseMerchantsModel);
let ClientConfig = class ClientConfig {
    debugMode;
    diagnosticsMode;
    perfLogMode;
};
exports.ClientConfig = ClientConfig;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ClientConfig.prototype, "debugMode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ClientConfig.prototype, "diagnosticsMode", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Boolean)
], ClientConfig.prototype, "perfLogMode", void 0);
exports.ClientConfig = ClientConfig = __decorate([
    (0, graphql_1.ObjectType)()
], ClientConfig);
//# sourceMappingURL=settings.models.js.map