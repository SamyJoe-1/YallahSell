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
var LightfunnelsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LightfunnelsService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const cache_service_1 = require("../cache/cache.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const app_exception_1 = require("../common/errors/app.exception");
const secret_box_1 = require("../common/crypto/secret-box");
const integrations_service_1 = require("./integrations.service");
const integrations_models_1 = require("./integrations.models");
const TOKEN_URL = 'https://api.lightfunnels.com/api/v3/access_token';
const GRAPHQL_URL = 'https://services.lightfunnels.com/api/v2';
const GRANT_TTL_SEC = 30 * 60;
const HTTP_TIMEOUT_MS = 15_000;
const CREATE_WEBHOOK = `mutation CreateWebhookMutation($node: WebhookInput!) {
  createWebhook(node: $node) { type settings url }
}`;
let LightfunnelsService = class LightfunnelsService {
    static { LightfunnelsService_1 = this; }
    db;
    cache;
    integrations;
    static logger = new common_1.Logger(LightfunnelsService_1.name);
    constructor(db, cache, integrations) {
        this.db = db;
        this.cache = cache;
        this.integrations = integrations;
    }
    static grantKey(grant) {
        return `lf:grant:${grant}`;
    }
    get configured() {
        return (!!process.env.LIGHTFUNNELS_CLIENT_ID?.trim() &&
            !!process.env.LIGHTFUNNELS_CLIENT_SECRET?.trim() &&
            !!process.env.LIGHTFUNNELS_REDIRECT_URI?.trim());
    }
    async handleCallback(code) {
        if (!this.configured) {
            throw app_exception_1.AppException.validation('The Lightfunnels app is not configured on the server.');
        }
        if (!code || code.length > 512) {
            throw app_exception_1.AppException.validation('Lightfunnels sent no authorization code.');
        }
        let res;
        try {
            res = await fetch(TOKEN_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    grant_type: 'authorization_code',
                    code,
                    redirect_uri: process.env.LIGHTFUNNELS_REDIRECT_URI.trim(),
                    client_id: process.env.LIGHTFUNNELS_CLIENT_ID.trim(),
                    client_secret: process.env.LIGHTFUNNELS_CLIENT_SECRET.trim(),
                }),
                signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
            });
        }
        catch {
            throw app_exception_1.AppException.validation('Could not reach Lightfunnels. Try installing again.');
        }
        const body = (await res.json().catch(() => null));
        if (!res.ok || typeof body?.access_token !== 'string' || !body.access_token) {
            LightfunnelsService_1.logger.warn(`token exchange refused: HTTP ${res.status}`);
            throw app_exception_1.AppException.validation('Lightfunnels rejected the authorization. Try installing again.');
        }
        const grant = (0, node_crypto_1.randomBytes)(24).toString('base64url');
        await this.stash(grant, body.access_token);
        return grant;
    }
    async stash(grant, accessToken) {
        await this.cache.setNx(LightfunnelsService_1.grantKey(grant), (0, secret_box_1.seal)(accessToken).toString('base64'), GRANT_TTL_SEC);
    }
    async connect(args, actorId) {
        const raw = await this.cache.getDel(LightfunnelsService_1.grantKey(args.grant));
        if (!raw) {
            throw app_exception_1.AppException.validation('This install link expired. Install the app again from Lightfunnels.');
        }
        const accessToken = (0, secret_box_1.open)(Buffer.from(raw, 'base64'));
        let createdTargetId = null;
        try {
            const input = Object.assign(new integrations_models_1.SaveIntegrationInput(), {
                type: integrations_models_1.IntegrationTypeGql.lightfunnels,
                storeName: args.storeName,
                countryId: args.countryId,
                market: args.market,
                feeProfileId: args.feeProfileId,
                skuIds: args.skuIds,
                userId: args.userId,
            });
            const saved = await this.integrations.save(input, actorId, { lightfunnelsInstall: true });
            createdTargetId =
                (await this.db.integration.findUnique({
                    where: { id: saved.id },
                    select: { lightfunnelsId: true },
                }))?.lightfunnelsId ?? null;
            await this.registerWebhook(accessToken, 'order/confirmed', saved.webhookUrl);
            await this.registerWebhook(accessToken, 'app/uninstalled', `${saved.webhookUrl}&e=uninstall`);
            return saved.id;
        }
        catch (e) {
            if (createdTargetId != null) {
                await this.db.integrationLightfunnels
                    .delete({ where: { id: createdTargetId } })
                    .catch(() => undefined);
                await this.cache.bumpVersion(integrations_service_1.IntegrationsService.NS);
            }
            await this.stash(args.grant, accessToken).catch(() => undefined);
            throw e;
        }
    }
    async registerWebhook(accessToken, type, url) {
        let res;
        try {
            res = await fetch(GRAPHQL_URL, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({
                    query: CREATE_WEBHOOK,
                    variables: { node: { type, url, settings: {} } },
                }),
                signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
            });
        }
        catch {
            throw app_exception_1.AppException.validation('Could not reach Lightfunnels. Press Connect again.');
        }
        const body = (await res.json().catch(() => null));
        if (!res.ok || body?.errors?.length) {
            LightfunnelsService_1.logger.error(`createWebhook(${type}) failed: HTTP ${res.status} ${JSON.stringify(body?.errors ?? null).slice(0, 500)}`);
            throw app_exception_1.AppException.validation('Lightfunnels would not let us subscribe to your orders. Check the app has the orders permission, then press Connect again.');
        }
    }
};
exports.LightfunnelsService = LightfunnelsService;
exports.LightfunnelsService = LightfunnelsService = LightfunnelsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        integrations_service_1.IntegrationsService])
], LightfunnelsService);
//# sourceMappingURL=lightfunnels.service.js.map