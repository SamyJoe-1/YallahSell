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
exports.CustomPlatformResolver = exports.hookModel = exports.runModel = exports.feedModel = void 0;
const common_1 = require("@nestjs/common");
const graphql_1 = require("@nestjs/graphql");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const app_exception_1 = require("../common/errors/app.exception");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const permissions_guard_1 = require("../authz/permissions.guard");
const custom_platform_hooks_1 = require("./custom-platform.hooks");
const custom_platform_service_1 = require("./custom-platform.service");
const custom_platform_models_1 = require("./custom-platform.models");
const ACCESS = 'custom-platform.access';
const feedModel = (f) => ({
    id: f.id,
    platformId: f.platformId,
    kind: f.kind,
    method: f.method,
    path: f.path,
    url: f.url,
    mappingJson: JSON.stringify(f.mapping),
    enabled: f.enabled,
    tested: f.tested,
    testedAt: f.testedAt,
    lastRunAt: f.lastRunAt,
    lastRunOk: f.lastRunOk,
});
exports.feedModel = feedModel;
const runModel = (r) => ({ ...r });
exports.runModel = runModel;
const hookModel = (h) => ({
    platformId: h.platformId,
    marketerId: h.marketerId,
    method: h.method,
    path: h.path,
    url: h.url,
    enabled: h.enabled,
    tested: h.tested,
    testedAt: h.testedAt,
    pending: h.pending,
    dead: h.dead,
    sampleJson: JSON.stringify(h.sample),
});
exports.hookModel = hookModel;
let CustomPlatformResolver = class CustomPlatformResolver {
    svc;
    hooks;
    constructor(svc, hooks) {
        this.svc = svc;
        this.hooks = hooks;
    }
    async customPlatformHook(a) {
        return (0, exports.hookModel)(await this.hooks.get(a.platformId));
    }
    async customPlatformSaveHook(i) {
        return (0, exports.hookModel)(await this.hooks.save(i.platformId, { method: i.method, path: i.path }));
    }
    async customPlatformTestHook(a) {
        const r = await this.hooks.test(a.platformId);
        return {
            hook: (0, exports.hookModel)(r.hook),
            ok: r.result.ok,
            httpStatus: r.result.status,
            durationMs: r.result.durationMs,
            responseExcerpt: r.result.excerpt,
            error: r.result.error,
        };
    }
    async customPlatformSetHookEnabled(a) {
        return (0, exports.hookModel)(await this.hooks.setEnabled(a.platformId, a.enabled));
    }
    customPlatformHookDeliveries(a) {
        return this.hooks.deliveries(a.platformId, a.limit ?? 50);
    }
    customPlatforms() {
        return this.svc.list();
    }
    customPlatform(a) {
        return this.svc.get(a.platformId);
    }
    customPlatformSave(i, me) {
        return this.svc.save(i, BigInt(me.id));
    }
    customPlatformSigningSecret(a) {
        return this.svc.signingSecret(a.platformId);
    }
    async customPlatformDelete(a) {
        await this.svc.remove(a.platformId);
        return true;
    }
    async customPlatformProductsFeed(a) {
        return (0, exports.feedModel)(await this.svc.feed(a.platformId, 'products'));
    }
    async customPlatformSaveProductsFeed(i) {
        let mapping;
        try {
            mapping = JSON.parse(i.mappingJson);
        }
        catch {
            throw app_exception_1.AppException.validation('Mapping is not valid JSON.');
        }
        return (0, exports.feedModel)(await this.svc.saveFeed(i.platformId, 'products', { method: i.method, path: i.path, mapping }));
    }
    async customPlatformSetProductsEnabled(a) {
        return (0, exports.feedModel)(await this.svc.setEnabled(a.platformId, 'products', a.enabled));
    }
    async customPlatformProductsPreview(a) {
        const p = await this.svc.preview(a.platformId);
        return {
            productJson: p.product ? JSON.stringify(p.product) : null,
            bodyJson: p.body ? JSON.stringify(p.body) : null,
        };
    }
    async customPlatformTestProducts(a) {
        const r = await this.svc.test(a.platformId);
        return { run: (0, exports.runModel)(r.run), feed: (0, exports.feedModel)(r.feed) };
    }
    async customPlatformPushProductsNow(a) {
        await this.svc.pushNow(a.platformId);
        return true;
    }
    async customPlatformProductsPushing(a) {
        return this.svc.isPushing((await this.svc.feed(a.platformId, 'products')).id);
    }
    async customPlatformProductsRuns(a) {
        const f = await this.svc.feed(a.platformId, 'products');
        return (await this.svc.runs(f.id, a.limit ?? 50)).map(exports.runModel);
    }
};
exports.CustomPlatformResolver = CustomPlatformResolver;
__decorate([
    (0, graphql_1.Query)(() => custom_platform_models_1.CustomPlatformHookModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformIdArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformHook", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformHookModel),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformHookInput]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformSaveHook", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformHookTestModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformIdArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformTestHook", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformHookModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformEnabledArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformSetHookEnabled", null);
__decorate([
    (0, graphql_1.Query)(() => [custom_platform_models_1.CustomPlatformDeliveryModel]),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformRunsArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformHookDeliveries", null);
__decorate([
    (0, graphql_1.Query)(() => [custom_platform_models_1.CustomPlatformModel]),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatforms", null);
__decorate([
    (0, graphql_1.Query)(() => custom_platform_models_1.CustomPlatformModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformIdArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatform", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformInput, Object]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformSave", null);
__decorate([
    (0, graphql_1.Query)(() => String),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformIdArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformSigningSecret", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformIdArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformDelete", null);
__decorate([
    (0, graphql_1.Query)(() => custom_platform_models_1.CustomPlatformFeedModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformIdArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformProductsFeed", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformFeedModel),
    __param(0, (0, graphql_1.Args)('input')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformFeedInput]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformSaveProductsFeed", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformFeedModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformEnabledArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformSetProductsEnabled", null);
__decorate([
    (0, graphql_1.Query)(() => custom_platform_models_1.CustomPlatformPreviewModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformIdArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformProductsPreview", null);
__decorate([
    (0, graphql_1.Mutation)(() => custom_platform_models_1.CustomPlatformTestResultModel),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformIdArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformTestProducts", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformIdArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformPushProductsNow", null);
__decorate([
    (0, graphql_1.Query)(() => Boolean),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformIdArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformProductsPushing", null);
__decorate([
    (0, graphql_1.Query)(() => [custom_platform_models_1.CustomPlatformRunModel]),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [custom_platform_models_1.CustomPlatformRunsArgs]),
    __metadata("design:returntype", Promise)
], CustomPlatformResolver.prototype, "customPlatformProductsRuns", null);
exports.CustomPlatformResolver = CustomPlatformResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    (0, permissions_decorator_1.Permissions)(ACCESS),
    __metadata("design:paramtypes", [custom_platform_service_1.CustomPlatformService,
        custom_platform_hooks_1.CustomPlatformHooks])
], CustomPlatformResolver);
//# sourceMappingURL=custom-platform.resolver.js.map