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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SettingsResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const runtime_flags_1 = require("../common/runtime-flags");
const settings_inputs_1 = require("./dto/settings.inputs");
const in_house_merchants_input_1 = require("./dto/in-house-merchants.input");
const settings_models_1 = require("./settings.models");
const settings_service_1 = require("./settings.service");
const in_house_merchants_service_1 = require("./in-house-merchants.service");
function toModel(row) {
    return {
        id: row.id.toString(),
        key: row.key,
        value: JSON.stringify(row.value),
        description: row.description ?? undefined,
        updatedById: row.updatedById?.toString(),
        updatedAt: row.updatedAt,
    };
}
let SettingsResolver = class SettingsResolver {
    settings;
    inHouse;
    constructor(settings, inHouse) {
        this.settings = settings;
        this.inHouse = inHouse;
    }
    clientConfig() {
        return {
            debugMode: runtime_flags_1.runtimeFlags.debugMode,
            diagnosticsMode: runtime_flags_1.runtimeFlags.diagnosticsMode,
            perfLogMode: runtime_flags_1.runtimeFlags.perfLogMode,
        };
    }
    async appSettings() {
        return (await this.settings.list()).map(toModel);
    }
    async updateAppSetting(input, user) {
        const row = await this.settings.update(input.key, input.value, user.id);
        return toModel(row);
    }
    async inHouseMerchants() {
        return { ids: (await this.inHouse.ids()).map(String) };
    }
    async setInHouseMerchants(input, user) {
        const ids = await this.inHouse.set(input.ids, user.id);
        return { ids: ids.map(String) };
    }
};
exports.SettingsResolver = SettingsResolver;
__decorate([
    (0, graphql_1.Query)(() => settings_models_1.ClientConfig),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", settings_models_1.ClientConfig)
], SettingsResolver.prototype, "clientConfig", null);
__decorate([
    (0, graphql_1.Query)(() => [settings_models_1.AppSettingModel]),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('settings.manage'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], SettingsResolver.prototype, "appSettings", null);
__decorate([
    (0, graphql_1.Mutation)(() => settings_models_1.AppSettingModel),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('settings.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [settings_inputs_1.UpdateAppSettingInput, Object]),
    __metadata("design:returntype", Promise)
], SettingsResolver.prototype, "updateAppSetting", null);
__decorate([
    (0, graphql_1.Query)(() => settings_models_1.InHouseMerchantsModel, {
        description: 'The company’s own merchant accounts. Their orders live under Cold Orders.',
    }),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('settings.manage'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], SettingsResolver.prototype, "inHouseMerchants", null);
__decorate([
    (0, graphql_1.Mutation)(() => settings_models_1.InHouseMerchantsModel, {
        description: 'Replace the in-house merchant list from text like "5212,5921,5485". Validated; the cache is invalidated in the same call.',
    }),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('settings.manage'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [in_house_merchants_input_1.SetInHouseMerchantsInput, Object]),
    __metadata("design:returntype", Promise)
], SettingsResolver.prototype, "setInHouseMerchants", null);
exports.SettingsResolver = SettingsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    __metadata("design:paramtypes", [settings_service_1.SettingsService,
        in_house_merchants_service_1.InHouseMerchantsService])
], SettingsResolver);
//# sourceMappingURL=settings.resolver.js.map