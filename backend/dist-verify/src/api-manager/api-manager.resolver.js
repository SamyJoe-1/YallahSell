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
exports.ApiManagerResolver = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const api_access_models_1 = require("../api-access/api-access.models");
const custom_platform_models_1 = require("../custom-platform/custom-platform.models");
const app_exception_1 = require("../common/errors/app.exception");
const custom_platform_resolver_1 = require("../custom-platform/custom-platform.resolver");
const api_manager_models_1 = require("./api-manager.models");
const api_manager_service_1 = require("./api-manager.service");
let ApiManagerResolver = class ApiManagerResolver {
    svc;
    constructor(svc) {
        this.svc = svc;
    }
    apiManagerOverview(me) {
        return this.svc.overview(me.id);
    }
    apiManagerLogs(a, me) {
        return this.svc.logs(me.id, a.page, a.perPage, a.status);
    }
    apiManagerRegenerateKey(me) {
        return this.svc.regenerateKey(me.id);
    }
    async apiManagerDeleteKey(me) {
        await this.svc.deleteKey(me.id);
        return true;
    }
    apiManagerSaveStore(i, me) {
        return this.svc.saveStore(me.id, i);
    }
    async apiManagerDeleteStore(a, me) {
        await this.svc.deleteStore(me.id, a.platformId);
        return true;
    }
    apiManagerSigningSecret(a, me) {
        return this.svc.signingSecret(me.id, a.platformId);
    }
    async apiManagerProductsFeed(a, me) {
        return (0, custom_platform_resolver_1.feedModel)(await this.svc.feed(me.id, a.platformId));
    }
    async apiManagerTestProducts(a, me) {
        const r = await this.svc.testProducts(me.id, a.platformId);
        return { run: (0, custom_platform_resolver_1.runModel)(r.run), feed: (0, custom_platform_resolver_1.feedModel)(r.feed) };
    }
    async apiManagerSaveProductsFeed(i, me) {
        let mapping;
        try {
            mapping = JSON.parse(i.mappingJson);
        }
        catch {
            throw app_exception_1.AppException.validation('Mapping is not valid JSON.');
        }
        return (0, custom_platform_resolver_1.feedModel)(await this.svc.saveFeed(me.id, i.platformId, { method: i.method, path: i.path, mapping }));
    }
    async apiManagerProductsPreview(a, me) {
        const p = await this.svc.preview(me.id, a.platformId);
        return {
            productJson: p.product ? JSON.stringify(p.product) : null,
            bodyJson: p.body ? JSON.stringify(p.body) : null,
        };
    }
    async apiManagerProductsRuns(a, me) {
        return (await this.svc.runs(me.id, a.platformId, Math.min(a.limit ?? 50, 100))).map(custom_platform_resolver_1.runModel);
    }
    async apiManagerSaveHook(i, me) {
        return (0, custom_platform_resolver_1.hookModel)(await this.svc.saveHook(me.id, i.platformId, { method: i.method, path: i.path }));
    }
    async apiManagerHook(a, me) {
        return (0, custom_platform_resolver_1.hookModel)(await this.svc.hook(me.id, a.platformId));
    }
    async apiManagerTestHook(a, me) {
        const r = await this.svc.testHook(me.id, a.platformId);
        return {
            hook: (0, custom_platform_resolver_1.hookModel)(r.hook),
            ok: r.result.ok,
            httpStatus: r.result.status,
            durationMs: r.result.durationMs,
            responseExcerpt: r.result.excerpt,
            error: r.result.error,
        };
    }
    apiManagerHookDeliveries(a, me) {
        return this.svc.deliveries(me.id, a.platformId, Math.min(a.limit ?? 50, 100));
    }
    apiManagerSendTestOrder(a, me) {
        return this.svc.sendTestOrder(me.id, a);
    }
};
exports.ApiManagerResolver = ApiManagerResolver;
__decorate([
    (0, graphql_1.Query)(() => api_manager_models_1.ApiManagerOverviewModel),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerOverview", null);
__decorate([
    (0, graphql_1.Query)(() => api_access_models_1.ApiAccessLogPageModel),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_manager_models_1.ApiManagerLogsArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerLogs", null);
__decorate([
    (0, graphql_1.Mutation)(() => api_access_models_1.ApiAccessSecretModel, { description: 'New key; the old one stops. Plaintext returned ONCE.' }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerRegenerateKey", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerDeleteKey", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformModel, { description: 'Create (first time) or edit MY one store.' }),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_manager_models_1.ApiManagerStoreInput, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerSaveStore", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_manager_models_1.ApiManagerPlatformArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerDeleteStore", null);
__decorate([
    (0, graphql_1.Query)(() => String),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_manager_models_1.ApiManagerPlatformArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerSigningSecret", null);
__decorate([
    (0, graphql_1.Query)(() => custom_platform_models_1.CustomPlatformFeedModel),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_manager_models_1.ApiManagerPlatformArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerProductsFeed", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformTestResultModel),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_manager_models_1.ApiManagerPlatformArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerTestProducts", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformFeedModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformFeedInput, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerSaveProductsFeed", null);
__decorate([
    (0, graphql_1.Query)(() => custom_platform_models_1.CustomPlatformPreviewModel),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_manager_models_1.ApiManagerPlatformArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerProductsPreview", null);
__decorate([
    (0, graphql_1.Query)(() => [custom_platform_models_1.CustomPlatformRunModel]),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformRunsArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerProductsRuns", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformHookModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformHookInput, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerSaveHook", null);
__decorate([
    (0, graphql_1.Query)(() => custom_platform_models_1.CustomPlatformHookModel),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_manager_models_1.ApiManagerPlatformArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerHook", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformHookTestModel),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_manager_models_1.ApiManagerPlatformArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerTestHook", null);
__decorate([
    (0, graphql_1.Query)(() => [custom_platform_models_1.CustomPlatformDeliveryModel]),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformRunsArgs, Object]),
    __metadata("design:returntype", void 0)
], ApiManagerResolver.prototype, "apiManagerHookDeliveries", null);
__decorate([
    (0, graphql_1.Mutation)(() => api_manager_models_1.ApiManagerTestOrderResultModel),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [api_manager_models_1.ApiManagerTestOrderArgs, Object]),
    __metadata("design:returntype", Promise)
], ApiManagerResolver.prototype, "apiManagerSendTestOrder", null);
exports.ApiManagerResolver = ApiManagerResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)('api-manager.view'),
    __metadata("design:paramtypes", [api_manager_service_1.ApiManagerService])
], ApiManagerResolver);
//# sourceMappingURL=api-manager.resolver.js.map