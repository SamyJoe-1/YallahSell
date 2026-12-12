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
var ShopifyAppService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ShopifyAppService = exports.SHOPIFY_API_VERSION = void 0;
exports.normalizeShop = normalizeShop;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const cache_service_1 = require("../cache/cache.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const app_exception_1 = require("../common/errors/app.exception");
const secret_box_1 = require("../common/crypto/secret-box");
const integrations_service_1 = require("./integrations.service");
const integrations_models_1 = require("./integrations.models");
exports.SHOPIFY_API_VERSION = '2026-10';
const SHOP_RE = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;
const STATE_TTL_SEC = 10 * 60;
const GRANT_TTL_SEC = 30 * 60;
const MAX_QUERY_AGE_SEC = 10 * 60;
const REFRESH_SKEW_MS = 2 * 60 * 1000;
const HTTP_TIMEOUT_MS = 15_000;
const DEFAULT_SCOPES = 'read_orders,read_products';
const CREATE_WEBHOOK = `mutation($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
  webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) {
    webhookSubscription { id }
    userErrors { field message }
  }
}`;
function normalizeShop(raw) {
    if (typeof raw !== 'string')
        return null;
    const s = raw.trim().toLowerCase();
    return s.length <= 255 && SHOP_RE.test(s) ? s : null;
}
function safeEqual(a, b) {
    const x = Buffer.from(a, 'utf8');
    const y = Buffer.from(b, 'utf8');
    return x.length === y.length && (0, node_crypto_1.timingSafeEqual)(x, y);
}
let ShopifyAppService = class ShopifyAppService {
    static { ShopifyAppService_1 = this; }
    db;
    cache;
    integrations;
    static logger = new common_1.Logger(ShopifyAppService_1.name);
    constructor(db, cache, integrations) {
        this.db = db;
        this.cache = cache;
        this.integrations = integrations;
    }
    get configured() {
        return (!!process.env.SHOPIFY_APP_CLIENT_ID?.trim() &&
            !!process.env.SHOPIFY_APP_CLIENT_SECRET?.trim() &&
            !!process.env.SHOPIFY_APP_REDIRECT_URI?.trim());
    }
    get clientId() {
        return process.env.SHOPIFY_APP_CLIENT_ID.trim();
    }
    get clientSecret() {
        return process.env.SHOPIFY_APP_CLIENT_SECRET.trim();
    }
    get scopes() {
        return process.env.SHOPIFY_APP_SCOPES?.trim() || DEFAULT_SCOPES;
    }
    static stateKey(state) {
        return `shopify:state:${state}`;
    }
    static grantKey(grant) {
        return `shopify:grant:${grant}`;
    }
    async installUrl(shopRaw) {
        const shop = normalizeShop(shopRaw);
        if (!this.configured || !shop)
            return null;
        const state = (0, node_crypto_1.randomBytes)(24).toString('base64url');
        await this.cache.setNx(ShopifyAppService_1.stateKey(state), shop, STATE_TTL_SEC);
        const q = new URLSearchParams({
            client_id: this.clientId,
            scope: this.scopes,
            redirect_uri: process.env.SHOPIFY_APP_REDIRECT_URI.trim(),
            state,
        });
        return `https://${shop}/admin/oauth/authorize?${q.toString()}`;
    }
    verifyQueryHmac(rawQuery) {
        if (!this.configured)
            return false;
        const pairs = rawQuery
            .replace(/^\?/, '')
            .split('&')
            .filter(Boolean)
            .map((p) => {
            const i = p.indexOf('=');
            return i < 0 ? [p, ''] : [p.slice(0, i), p.slice(i + 1)];
        });
        const sent = pairs.find(([k]) => k === 'hmac')?.[1];
        if (!sent)
            return false;
        const rest = pairs.filter(([k]) => k !== 'hmac');
        const dec = (s) => {
            try {
                return decodeURIComponent(s.replace(/\+/g, ' '));
            }
            catch {
                return s;
            }
        };
        const build = (f) => rest
            .map(([k, v]) => `${f(k)}=${f(v)}`)
            .sort()
            .join('&');
        const mac = (msg) => (0, node_crypto_1.createHmac)('sha256', this.clientSecret).update(msg).digest('hex');
        const want = sent.toLowerCase();
        return safeEqual(want, mac(build(dec))) || safeEqual(want, mac(build((s) => s)));
    }
    async handleCallback(rawQuery, query) {
        if (!this.configured) {
            throw app_exception_1.AppException.validation('The Shopify app is not configured on the server.');
        }
        const shop = normalizeShop(query.shop);
        const code = typeof query.code === 'string' ? query.code : '';
        const state = typeof query.state === 'string' ? query.state : '';
        const ts = Number(query.timestamp);
        if (!shop || !code || code.length > 512 || !state || state.length > 128) {
            throw app_exception_1.AppException.validation('Shopify sent an incomplete install request.');
        }
        if (!this.verifyQueryHmac(rawQuery)) {
            throw app_exception_1.AppException.validation('Shopify install signature is invalid.');
        }
        if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > MAX_QUERY_AGE_SEC) {
            throw app_exception_1.AppException.validation('This Shopify install link expired. Install again.');
        }
        const bound = await this.cache.getDel(ShopifyAppService_1.stateKey(state));
        if (!bound || bound !== shop) {
            throw app_exception_1.AppException.validation('This Shopify install link expired. Install again.');
        }
        const tok = await this.tokenRequest(shop, {
            client_id: this.clientId,
            client_secret: this.clientSecret,
            code,
            expiring: '1',
        });
        const grantId = (0, node_crypto_1.randomBytes)(24).toString('base64url');
        await this.stash(grantId, tok.grant(shop));
        return grantId;
    }
    async tokenRequest(shop, form) {
        let res;
        try {
            res = await fetch(`https://${shop}/admin/oauth/access_token`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                    Accept: 'application/json',
                },
                body: new URLSearchParams(form),
                signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
            });
        }
        catch {
            throw app_exception_1.AppException.validation('Could not reach Shopify. Try installing again.');
        }
        const b = (await res.json().catch(() => null));
        if (!res.ok || typeof b?.access_token !== 'string' || !b.access_token) {
            ShopifyAppService_1.logger.warn(`token request refused for ${shop}: HTTP ${res.status}`);
            throw app_exception_1.AppException.validation('Shopify rejected the authorization. Try installing again.');
        }
        const now = Date.now();
        const expiresIn = Number(b.expires_in);
        const refreshIn = Number(b.refresh_token_expires_in);
        return {
            grant: (s) => ({
                shop: s,
                accessToken: b.access_token,
                refreshToken: typeof b.refresh_token === 'string' && b.refresh_token ? b.refresh_token : null,
                expiresAt: Number.isFinite(expiresIn) && expiresIn > 0 ? now + expiresIn * 1000 : now + 3600_000,
                refreshExpiresAt: Number.isFinite(refreshIn) && refreshIn > 0 ? now + refreshIn * 1000 : null,
                scope: typeof b.scope === 'string' ? b.scope : '',
            }),
        };
    }
    async stash(grantId, g) {
        await this.cache.setNx(ShopifyAppService_1.grantKey(grantId), (0, secret_box_1.seal)(JSON.stringify(g)).toString('base64'), GRANT_TTL_SEC);
    }
    async connect(args, actorId) {
        const raw = await this.cache.getDel(ShopifyAppService_1.grantKey(args.grant));
        if (!raw) {
            throw app_exception_1.AppException.validation('This install link expired. Install the app again from Shopify.');
        }
        const g = JSON.parse((0, secret_box_1.open)(Buffer.from(raw, 'base64')));
        const taken = await this.db.integrationShopify.findUnique({
            where: { shopDomain: g.shop },
            select: { id: true },
        });
        if (taken) {
            await this.stash(args.grant, g).catch(() => undefined);
            throw app_exception_1.AppException.validation('This Shopify store is already connected. Disconnect the existing connection first.');
        }
        let createdTargetId = null;
        try {
            const target = {
                shopDomain: g.shop,
                adminTokenEnc: new Uint8Array((0, secret_box_1.seal)(g.accessToken)),
                refreshTokenEnc: g.refreshToken ? new Uint8Array((0, secret_box_1.seal)(g.refreshToken)) : null,
                tokenExpiresAt: new Date(g.expiresAt),
                refreshExpiresAt: g.refreshExpiresAt ? new Date(g.refreshExpiresAt) : null,
                scopes: g.scope.slice(0, 512),
            };
            const input = Object.assign(new integrations_models_1.SaveIntegrationInput(), {
                type: integrations_models_1.IntegrationTypeGql.shopify,
                storeName: args.storeName,
                storefrontUrl: `https://${g.shop}`,
                countryId: args.countryId,
                market: args.market,
                feeProfileId: args.feeProfileId,
                skuIds: args.skuIds,
            });
            const saved = await this.integrations.save(input, actorId, { shopifyApp: target });
            createdTargetId =
                (await this.db.integration.findUnique({
                    where: { id: saved.id },
                    select: { shopifyId: true },
                }))?.shopifyId ?? null;
            await this.subscribe(g.shop, g.accessToken, 'ORDERS_CREATE', saved.webhookUrl);
            await this.subscribe(g.shop, g.accessToken, 'APP_UNINSTALLED', `${saved.webhookUrl}&e=uninstall`);
            return saved.id;
        }
        catch (e) {
            if (createdTargetId != null) {
                await this.db.integrationShopify.delete({ where: { id: createdTargetId } }).catch(() => undefined);
                await this.cache.bumpVersion(integrations_service_1.IntegrationsService.NS);
            }
            await this.stash(args.grant, g).catch(() => undefined);
            throw e;
        }
    }
    async subscribe(shop, token, topic, uri) {
        let res;
        try {
            res = await fetch(`https://${shop}/admin/api/${exports.SHOPIFY_API_VERSION}/graphql.json`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Shopify-Access-Token': token },
                body: JSON.stringify({ query: CREATE_WEBHOOK, variables: { topic, sub: { uri } } }),
                signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
            });
        }
        catch {
            throw app_exception_1.AppException.validation('Could not reach Shopify. Press Connect again.');
        }
        const body = (await res.json().catch(() => null));
        const userErrors = body?.data?.webhookSubscriptionCreate?.userErrors ?? [];
        if (!res.ok || body?.errors || userErrors.length) {
            ShopifyAppService_1.logger.error(`webhookSubscriptionCreate(${topic}) failed for ${shop}: HTTP ${res.status} ${JSON.stringify(body?.errors ?? userErrors).slice(0, 500)}`);
            throw app_exception_1.AppException.validation('Shopify would not let us subscribe to your orders. Check the app has the orders permission, then press Connect again.');
        }
    }
    async accessToken(shopifyRowId) {
        return this.db.$transaction(async (tx) => {
            const rows = await tx.$queryRaw `SELECT shop_domain, admin_token_enc, refresh_token_enc, token_expires_at, app_managed
          FROM integration_shopify WHERE id = ${shopifyRowId} FOR UPDATE`;
            const r = rows[0];
            if (!r || !Number(r.app_managed) || !r.shop_domain || !r.admin_token_enc) {
                throw app_exception_1.AppException.validation('This Shopify store is not connected through the app.');
            }
            if (r.token_expires_at && r.token_expires_at.getTime() - Date.now() > REFRESH_SKEW_MS) {
                return (0, secret_box_1.open)(r.admin_token_enc);
            }
            if (!r.refresh_token_enc) {
                throw app_exception_1.AppException.validation('Shopify access expired. Reinstall the app.');
            }
            const tok = await this.tokenRequest(r.shop_domain, {
                client_id: this.clientId,
                client_secret: this.clientSecret,
                grant_type: 'refresh_token',
                refresh_token: (0, secret_box_1.open)(r.refresh_token_enc),
            });
            const g = tok.grant(r.shop_domain);
            await tx.integrationShopify.update({
                where: { id: shopifyRowId },
                data: {
                    adminTokenEnc: new Uint8Array((0, secret_box_1.seal)(g.accessToken)),
                    refreshTokenEnc: g.refreshToken ? new Uint8Array((0, secret_box_1.seal)(g.refreshToken)) : null,
                    tokenExpiresAt: new Date(g.expiresAt),
                    refreshExpiresAt: g.refreshExpiresAt ? new Date(g.refreshExpiresAt) : null,
                },
            });
            return g.accessToken;
        });
    }
    verifyWebhookHmac(header, raw) {
        if (!this.configured || !header)
            return false;
        const expected = (0, node_crypto_1.createHmac)('sha256', this.clientSecret).update(raw).digest('base64');
        return safeEqual(header.trim(), expected);
    }
    async handleCompliance(topic, raw) {
        let shop = null;
        try {
            shop = normalizeShop(JSON.parse(raw.toString('utf8')).shop_domain);
        }
        catch {
            shop = null;
        }
        ShopifyAppService_1.logger.log(`compliance ${topic ?? '?'} for ${shop ?? 'unknown shop'}`);
        if (topic === 'shop/redact' && shop) {
            await this.db.integrationShopify.updateMany({
                where: { shopDomain: shop, appManaged: true },
                data: { adminTokenEnc: null, refreshTokenEnc: null, tokenExpiresAt: null, refreshExpiresAt: null },
            });
        }
    }
};
exports.ShopifyAppService = ShopifyAppService;
exports.ShopifyAppService = ShopifyAppService = ShopifyAppService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        integrations_service_1.IntegrationsService])
], ShopifyAppService);
//# sourceMappingURL=shopify-app.service.js.map