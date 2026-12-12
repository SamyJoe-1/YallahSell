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
exports.ApiManagerService = exports.TEST_COOLDOWN_SEC = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const app_exception_1 = require("../common/errors/app.exception");
const authz_service_1 = require("../authz/authz.service");
const cache_service_1 = require("../cache/cache.service");
const catalog_models_1 = require("../catalog/catalog.models");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const api_access_service_1 = require("../api-access/api-access.service");
const custom_platform_service_1 = require("../custom-platform/custom-platform.service");
const custom_platform_hooks_1 = require("../custom-platform/custom-platform.hooks");
const integrations_service_1 = require("../integrations/integrations.service");
exports.TEST_COOLDOWN_SEC = 60;
let ApiManagerService = class ApiManagerService {
    db;
    cache;
    authz;
    access;
    platforms;
    hooks;
    integrations;
    constructor(db, cache, authz, access, platforms, hooks, integrations) {
        this.db = db;
        this.cache = cache;
        this.authz = authz;
        this.access = access;
        this.platforms = platforms;
        this.hooks = hooks;
        this.integrations = integrations;
    }
    async isStaff(me) {
        return this.authz.hasAll(me, ['api-access.manage']);
    }
    async keyId(me) {
        const r = await this.db.$queryRaw `
      SELECT id FROM api_access_keys WHERE merchant_id = ${me} AND deleted_at IS NULL LIMIT 1`;
        return r[0]?.id ?? null;
    }
    async myStoreId(me) {
        const r = await this.db.$queryRaw `
      SELECT id FROM custom_platforms WHERE marketer_id = ${me} AND deleted_at IS NULL ORDER BY id LIMIT 1`;
        return r[0] ? Number(r[0].id) : null;
    }
    async assertMine(me, platformId) {
        const r = await this.db.$queryRaw `
      SELECT id FROM custom_platforms
       WHERE id = ${platformId} AND marketer_id = ${me} AND deleted_at IS NULL`;
        if (!r[0])
            throw app_exception_1.AppException.notFound('Platform not found');
    }
    async cooldown(me, kind, scopeId) {
        if (await this.isStaff(me))
            return;
        const ok = await this.cache.setNx(`apimgr:test:${kind}:${scopeId}`, '1', exports.TEST_COOLDOWN_SEC);
        if (!ok) {
            throw app_exception_1.AppException.validation(`You can send one test request per minute. Please wait ${exports.TEST_COOLDOWN_SEC} seconds and try again.`);
        }
    }
    async overview(me) {
        const id = await this.keyId(me);
        const page = id
            ? await this.access.list({ page: 1, perPage: 5, search: String(me), dir: 'desc' })
            : null;
        const key = page?.rows.find((r) => r.merchantId === String(me)) ?? null;
        const storeId = await this.myStoreId(me);
        const store = storeId ? await this.platforms.get(storeId) : null;
        return { key, store };
    }
    async regenerateKey(me) {
        const id = await this.keyId(me);
        if (!id)
            throw app_exception_1.AppException.notFound('You have no API key.');
        return this.access.regenerate(id, me);
    }
    async logs(me, page, perPage, status) {
        const id = await this.keyId(me);
        if (!id)
            throw app_exception_1.AppException.notFound('You have no API key.');
        return this.access.logs(id, page, perPage, status);
    }
    async deleteKey(me) {
        const id = await this.keyId(me);
        if (!id)
            throw app_exception_1.AppException.notFound('You have no API key.');
        await this.access.remove(id, me);
    }
    async saveStore(me, i) {
        const lock = await this.cache.setNx(`apimgr:create:${me}`, '1', 10);
        if (!lock)
            throw app_exception_1.AppException.conflict('Your store is already being saved. Wait a moment.');
        const existing = await this.myStoreId(me);
        const keep = existing ? (await this.platforms.get(existing)).locale : catalog_models_1.Locale.en;
        return this.platforms.save({
            id: existing ?? undefined,
            name: i.name,
            baseUrl: i.baseUrl,
            locale: keep,
            marketerId: String(me),
            headers: i.headers,
        }, me);
    }
    async deleteStore(me, platformId) {
        await this.assertMine(me, platformId);
        await this.platforms.remove(platformId);
    }
    async signingSecret(me, platformId) {
        await this.assertMine(me, platformId);
        return this.platforms.signingSecret(platformId);
    }
    async feed(me, platformId) {
        await this.assertMine(me, platformId);
        return this.platforms.feed(platformId, 'products');
    }
    async testProducts(me, platformId) {
        await this.assertMine(me, platformId);
        await this.cooldown(me, 'products', platformId);
        return this.platforms.test(platformId);
    }
    async saveFeed(me, platformId, i) {
        await this.assertMine(me, platformId);
        return this.platforms.saveFeed(platformId, 'products', i);
    }
    async preview(me, platformId) {
        await this.assertMine(me, platformId);
        return this.platforms.preview(platformId);
    }
    async runs(me, platformId, limit) {
        await this.assertMine(me, platformId);
        const f = await this.platforms.feed(platformId, 'products');
        return this.platforms.runs(f.id, limit);
    }
    async saveHook(me, platformId, i) {
        await this.assertMine(me, platformId);
        return this.hooks.save(platformId, i);
    }
    async hook(me, platformId) {
        await this.assertMine(me, platformId);
        return this.hooks.get(platformId);
    }
    async testHook(me, platformId) {
        await this.assertMine(me, platformId);
        await this.cooldown(me, 'status', platformId);
        return this.hooks.test(platformId);
    }
    async deliveries(me, platformId, limit) {
        await this.assertMine(me, platformId);
        return this.hooks.deliveries(platformId, limit);
    }
    async sendTestOrder(me, a) {
        const d = await this.integrations.detail(a.integrationId, me);
        if (String(d.integration.type) !== 'custom') {
            throw app_exception_1.AppException.validation('Only Custom integrations can receive an API test order.');
        }
        let body;
        try {
            body = JSON.stringify(JSON.parse(a.bodyJson));
        }
        catch {
            throw app_exception_1.AppException.validation('The payload is not valid JSON.');
        }
        if (body.length > 100_000)
            throw app_exception_1.AppException.validation('The payload is too large.');
        if (!/^[A-Za-z0-9_-]{8,200}$/.test(a.token))
            throw app_exception_1.AppException.validation('The token looks invalid.');
        await this.cooldown(me, 'order', a.integrationId);
        const headers = { 'Content-Type': 'application/json' };
        if (a.signingSecret) {
            const ts = String(Math.floor(Date.now() / 1000));
            headers['X-Timestamp'] = ts;
            headers['X-Signature'] = (0, node_crypto_1.createHmac)('sha256', a.signingSecret).update(`${ts}.${body}`).digest('hex');
        }
        const port = process.env.PORT ?? '4000';
        const url = `http://127.0.0.1:${port}/webhook/custom/${encodeURIComponent(a.integrationId)}?t=${encodeURIComponent(a.token)}`;
        try {
            const res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(15_000) });
            const text = (await res.text()).slice(0, 2000);
            return { ok: res.ok, httpStatus: res.status, response: text, error: res.ok ? null : `HTTP ${res.status}` };
        }
        catch (e) {
            return { ok: false, httpStatus: null, response: null, error: e.message };
        }
    }
};
exports.ApiManagerService = ApiManagerService;
exports.ApiManagerService = ApiManagerService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService,
        api_access_service_1.ApiAccessService,
        custom_platform_service_1.CustomPlatformService,
        custom_platform_hooks_1.CustomPlatformHooks,
        integrations_service_1.IntegrationsService])
], ApiManagerService);
//# sourceMappingURL=api-manager.service.js.map