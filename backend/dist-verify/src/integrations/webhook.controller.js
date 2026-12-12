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
var WebhookController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebhookController = void 0;
const common_1 = require("@nestjs/common");
const client_ip_1 = require("../common/net/client-ip");
const webhook_shield_1 = require("./webhook.shield");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const secret_box_1 = require("../common/crypto/secret-box");
const integration_verify_service_1 = require("./integration-verify.service");
const integrations_service_1 = require("./integrations.service");
const integration_listen_1 = require("./integration-listen");
const intake_queue_service_1 = require("./intake-queue.service");
const intake_queue_consumer_1 = require("./intake-queue.consumer");
const adapters_1 = require("./adapters");
let WebhookController = class WebhookController {
    static { WebhookController_1 = this; }
    db;
    cache;
    verify;
    queue;
    consumer;
    shield;
    static logger = new common_1.Logger(WebhookController_1.name);
    static RATE_LIMIT = 600;
    static RATE_WINDOW_SEC = 60;
    static REPLAY_TTL_SEC = 172_800;
    static NOT_AUTHENTICATED = 'Not accepted: this webhook URL is not an active YallahSell integration, or the signature is invalid. Reinstall the app.';
    constructor(db, cache, verify, queue, consumer, shield) {
        this.db = db;
        this.cache = cache;
        this.verify = verify;
        this.queue = queue;
        this.consumer = consumer;
        this.shield = shield;
    }
    async receiveSallaApp(req) {
        const raw = Buffer.isBuffer(req.body)
            ? req.body
            : Buffer.from(String(req.body ?? ''));
        const appSecret = process.env.SALLA_WEBHOOK_SECRET?.trim();
        if (!appSecret) {
            WebhookController_1.logger.error('SALLA_WEBHOOK_SECRET is not set — rejecting the Salla app webhook.');
            return { status: 'rejected' };
        }
        if (!this.sallaSecretMatches(appSecret, req, raw)) {
            return this.reject('salla-app', 'Salla signature/token verification failed');
        }
        let parsed = null;
        try {
            const v = JSON.parse(raw.toString('utf8'));
            parsed =
                v && typeof v === 'object' && !Array.isArray(v)
                    ? v
                    : null;
        }
        catch {
            parsed = null;
        }
        if (!parsed)
            return this.reject('salla-app', 'body is not a JSON object');
        if (parsed.event !== 'order.created') {
            return { status: 'ignored', message: 'event not consumed' };
        }
        const merchant = String(parsed.merchant ?? '').replace(/[^0-9]/g, '');
        if (!merchant || merchant.length > 18) {
            return this.reject('salla-app', 'missing merchant id');
        }
        if (!(await this.underLimit(`salla:${merchant}`))) {
            return { status: 'rate_limited' };
        }
        const store = await this.db.integrationSalla.findUnique({
            where: { merchantId: BigInt(merchant) },
            select: { id: true },
        });
        const integration = store
            ? await this.db.integration.findFirst({
                where: { sallaId: store.id, deletedAt: null },
                orderBy: { createdAt: 'asc' },
                select: { id: true, status: true, verifiedAt: true },
            })
            : null;
        if (!integration) {
            WebhookController_1.logger.warn(`Salla app webhook: no integration linked to merchant ${merchant}`);
            return { status: 'ignored', message: 'store not connected' };
        }
        if (!integration.status && integration.verifiedAt) {
            return { status: 'ignored', message: 'integration is paused' };
        }
        const oid = parsed.data?.id;
        const eventId = typeof oid === 'number' || typeof oid === 'string'
            ? `order.created:${String(oid)}`.slice(0, 100)
            : (0, node_crypto_1.createHash)('sha256').update(raw).digest('hex');
        try {
            const firstTime = await this.cache.setNx(`int:seen:${integration.id}:${eventId}`, '1', WebhookController_1.REPLAY_TTL_SEC);
            if (!firstTime)
                return { status: 'ok', message: 'duplicate ignored' };
        }
        catch {
            WebhookController_1.logger.error('Redis unavailable — Salla replay guard OFF');
        }
        if (!integration.verifiedAt) {
            void this.verify.claimFromWebhook(integration.id, null, merchant);
        }
        const outcome = await this.queue.enqueue({
            integrationId: integration.id,
            source: 'salla',
            eventId,
            rawPayload: raw.toString('utf8'),
            headers: this.safeHeaders(req),
        });
        if (outcome === 'queued')
            this.consumer.kick();
        WebhookController_1.logger.log(`Salla app webhook ${outcome} merchant=${merchant} integration=${integration.id}`);
        return {
            status: 'ok',
            message: outcome === 'duplicate' ? 'duplicate ignored' : undefined,
        };
    }
    sallaSecretMatches(secret, req, raw) {
        const safeEq = (a, b) => {
            const x = Buffer.from(a, 'utf8');
            const y = Buffer.from(b, 'utf8');
            return x.length === y.length && (0, node_crypto_1.timingSafeEqual)(x, y);
        };
        const signature = req.get('X-Salla-Signature');
        if (signature) {
            const expected = (0, node_crypto_1.createHmac)('sha256', secret).update(raw).digest('hex');
            return safeEq(signature.trim().toLowerCase(), expected);
        }
        const auth = req.get('Authorization');
        if (auth)
            return safeEq(auth.replace(/^Bearer\s+/i, '').trim(), secret);
        return false;
    }
    async receive(type, id, token, req, event) {
        const started = Date.now();
        if (!(await this.underLimit(id))) {
            WebhookController_1.logger.warn(`Webhook rate limit hit for id=${id}`);
            return { status: 'rate_limited' };
        }
        if (type === 'shopify' && (await this.cache.get((0, integration_listen_1.listenKey)(id)))) {
            const captured = await this.verify.capture(id, token, req.get('X-Shopify-Hmac-Sha256'), this.shopDomainHeader(req), Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body ?? '')));
            if (captured)
                return { status: 'received' };
        }
        if (!token || token.length < 20 || token.length > 200) {
            return this.reject(id, 'missing or malformed token', WebhookController_1.NOT_AUTHENTICATED);
        }
        const secretHash = (0, node_crypto_1.createHash)('sha256').update(token).digest('hex');
        const integration = await this.db.integration.findFirst({
            where: { secretHash, deletedAt: null },
            include: { shopify: true, easyOrder: true, custom: true, salla: true, lightfunnels: true },
        });
        if (!integration || integration.id !== id) {
            if (!integration) {
                void this.shield.markDead(secretHash, 'rejected', webhook_shield_1.WebhookShield.UNKNOWN_TOKEN_TTL_SEC);
                void this.shield.strike((0, client_ip_1.clientIp)(req) ?? 'unknown');
            }
            return this.reject(id, 'unknown token', WebhookController_1.NOT_AUTHENTICATED);
        }
        if (integrations_service_1.TYPE_TO_URL[integration.type] !== type) {
            return this.reject(id, 'type mismatch', WebhookController_1.NOT_AUTHENTICATED);
        }
        if (integration.blockedAt) {
            void this.shield.markDead(secretHash, 'blocked', webhook_shield_1.WebhookShield.PAUSED_OR_ROTATED_TTL_SEC);
            return { status: 'rejected' };
        }
        if (integration.verifyPending) {
            return { status: 'ignored', message: 'integration is not verified yet' };
        }
        const raw = Buffer.isBuffer(req.body)
            ? req.body
            : Buffer.from(String(req.body ?? ''));
        if (type === 'shopify') {
            const verdict = this.verifyShopifyHmac(integration, req, raw);
            if (verdict === 'invalid') {
                return this.reject(id, 'HMAC verification failed');
            }
            if (event === 'uninstall' && integration.shopify?.appManaged) {
                const sentShop = req.get('X-Shopify-Shop-Domain')?.trim().toLowerCase();
                if (sentShop !== integration.shopify.shopDomain?.toLowerCase()) {
                    return this.reject(id, 'shop domain does not match this integration');
                }
                await this.db.integration.update({ where: { id }, data: { status: false } });
                await this.db.integrationShopify.update({
                    where: { id: integration.shopify.id },
                    data: { adminTokenEnc: null, refreshTokenEnc: null, tokenExpiresAt: null, refreshExpiresAt: null },
                });
                await this.cache.bumpVersion(integrations_service_1.IntegrationsService.NS);
                WebhookController_1.logger.log(`Shopify app uninstalled — integration ${id} paused.`);
                return { status: 'ok', message: 'uninstalled' };
            }
            const claimed = integration.shopify?.shopDomain?.toLowerCase();
            const sent = req.get('X-Shopify-Shop-Domain')?.trim().toLowerCase();
            if (claimed && sent !== claimed) {
                return this.reject(id, 'shop domain does not match this integration');
            }
            if (verdict === 'unconfigured' && !integration.verifiedAt && integration.shopify) {
                return this.reject(id, 'unsigned request cannot verify a Shopify integration');
            }
            if (verdict === 'unconfigured') {
                WebhookController_1.logger.warn(`Integration ${id}: accepted an unsigned Shopify webhook — no app secret configured.`);
            }
        }
        if (type === 'custom') {
            const verdict = this.verifyCustomSignature(integration, req, raw);
            if (verdict === 'invalid') {
                return this.reject(id, 'Custom signature verification failed');
            }
            if (verdict === 'unconfigured') {
                WebhookController_1.logger.warn(`Integration ${id}: accepted an unsigned Custom webhook — no signing secret configured.`);
            }
        }
        let sallaMerchant = null;
        let sallaEventId = null;
        if (type === 'salla') {
            const verdict = this.verifySallaAuth(integration, req, raw);
            if (verdict === 'invalid') {
                return this.reject(id, 'Salla signature/token verification failed');
            }
            if (verdict === 'unconfigured') {
                WebhookController_1.logger.warn(`Integration ${id}: accepted an unsigned Salla webhook — no signing secret configured.`);
            }
            let parsed = null;
            try {
                const v = JSON.parse(raw.toString('utf8'));
                parsed =
                    v && typeof v === 'object' && !Array.isArray(v)
                        ? v
                        : null;
            }
            catch {
                parsed = null;
            }
            if (!parsed)
                return this.reject(id, 'Salla body is not a JSON object');
            if (parsed.event !== 'order.created') {
                return { status: 'ignored', message: 'event not consumed' };
            }
            sallaMerchant =
                typeof parsed.merchant === 'number' || typeof parsed.merchant === 'string'
                    ? String(parsed.merchant).replace(/[^0-9]/g, '') || null
                    : null;
            const claimed = integration.salla?.merchantId;
            if (claimed && sallaMerchant && claimed.toString() !== sallaMerchant) {
                return this.reject(id, 'Salla merchant mismatch');
            }
            const oid = parsed.data?.id;
            if (typeof oid === 'number' || typeof oid === 'string') {
                sallaEventId = `order.created:${String(oid)}`.slice(0, 100);
            }
        }
        let lfEventId = null;
        if (type === 'lightfunnels') {
            const appSecret = process.env.LIGHTFUNNELS_CLIENT_SECRET?.trim();
            if (!appSecret) {
                WebhookController_1.logger.error('LIGHTFUNNELS_CLIENT_SECRET is not set — rejecting the Lightfunnels webhook.');
                return { status: 'rejected', message: 'Lightfunnels is not configured on YallahSell yet. Contact support.' };
            }
            if (!this.lightfunnelsHmacOk(appSecret, req, raw)) {
                return this.reject(id, 'Lightfunnels HMAC verification failed', WebhookController_1.NOT_AUTHENTICATED);
            }
            let node = null;
            try {
                const v = JSON.parse(raw.toString('utf8'));
                const n = v?.node;
                node = n && typeof n === 'object' && !Array.isArray(n) ? n : null;
            }
            catch {
                node = null;
            }
            if (!node) {
                return this.reject(id, 'Lightfunnels body has no node', 'The payload has no "node" object.');
            }
            const lf = integration.lightfunnels;
            const sentAccount = typeof node.account_id === 'string' ? node.account_id.slice(0, 64) : null;
            if (event === 'uninstall') {
                if (lf?.accountId && typeof node.id === 'string' && node.id !== lf.accountId) {
                    return this.reject(id, 'Lightfunnels uninstall for a different account', 'This uninstall is for a different Lightfunnels account than the one connected here.');
                }
                await this.db.integration.update({
                    where: { id },
                    data: { status: false },
                });
                await this.cache.bumpVersion(integrations_service_1.IntegrationsService.NS);
                WebhookController_1.logger.log(`Lightfunnels app uninstalled — integration ${id} paused.`);
                return { status: 'ok', message: 'uninstalled' };
            }
            if (lf?.accountId && sentAccount && lf.accountId !== sentAccount) {
                return this.reject(id, 'Lightfunnels account mismatch', 'This order belongs to a different Lightfunnels account than the one connected to this integration.');
            }
            if (lf && !lf.accountId && sentAccount) {
                if (!(await this.claimLightfunnelsAccount(lf.id, sentAccount))) {
                    return this.reject(id, 'Lightfunnels account is already connected elsewhere', 'This Lightfunnels account is already connected to another live YallahSell integration. Pause or delete that one, then place the order again.');
                }
            }
            if (typeof node.id === 'string') {
                lfEventId = `order/confirmed:${node.id}`.slice(0, 100);
            }
        }
        if (!integration.status && integration.verifiedAt) {
            return { status: 'ignored', message: 'integration is paused' };
        }
        const eventId = sallaEventId ?? lfEventId ?? this.eventId(req, raw);
        if (eventId) {
            const key = `int:seen:${id}:${eventId}`;
            let firstTime;
            try {
                firstTime = await this.cache.setNx(key, '1', WebhookController_1.REPLAY_TTL_SEC);
            }
            catch {
                WebhookController_1.logger.error(`Redis unavailable — webhook replay protection is OFF for id=${id}`);
                firstTime = true;
            }
            if (!firstTime) {
                return { status: 'ok', message: 'duplicate ignored' };
            }
        }
        if (!integration.verifiedAt) {
            void this.verify.claimFromWebhook(integration.id, this.shopDomainHeader(req), sallaMerchant);
        }
        const source = adapters_1.SOURCE_FROM_URL[type];
        if (!source)
            return this.reject(id, 'no adapter for type');
        const jobEventId = eventId ?? (0, node_crypto_1.createHash)('sha256').update(raw).digest('hex');
        let outcome;
        try {
            outcome = await this.queue.enqueue({
                integrationId: integration.id,
                source,
                eventId: jobEventId,
                rawPayload: raw.toString('utf8'),
                headers: this.safeHeaders(req),
            });
        }
        catch (e) {
            WebhookController_1.logger.error(`enqueue failed id=${id}: ${e instanceof Error ? e.message : String(e)}`);
            throw e;
        }
        if (outcome === 'queued')
            this.consumer.kick();
        WebhookController_1.logger.log(`Webhook ${outcome} id=${id} type=${type} bytes=${raw.length} in ${Date.now() - started}ms`);
        return {
            status: 'ok',
            message: outcome === 'duplicate' ? 'duplicate ignored' : undefined,
        };
    }
    async underLimit(id) {
        if (!this.cache.isUp)
            return true;
        const bucket = Math.floor(Date.now() / 1000 / WebhookController_1.RATE_WINDOW_SEC);
        const key = `int:rate:${id}:${bucket}`;
        try {
            const first = await this.cache.setNx(key, '1', WebhookController_1.RATE_WINDOW_SEC * 2);
            if (first)
                return true;
            const seen = Number((await this.cache.get(key)) ?? 0);
            await this.cache.set(key, String(seen + 1), WebhookController_1.RATE_WINDOW_SEC * 2);
            return seen + 1 <= WebhookController_1.RATE_LIMIT;
        }
        catch {
            return true;
        }
    }
    verifyShopifyHmac(integration, req, raw) {
        const appManaged = integration.shopify?.appManaged === true;
        const sealed = integration.shopify?.apiSecretEnc;
        if (!appManaged && !sealed)
            return 'unconfigured';
        const secret = appManaged
            ? process.env.SHOPIFY_APP_CLIENT_SECRET?.trim() || null
            : (0, secret_box_1.openOrNull)(sealed);
        if (!secret) {
            WebhookController_1.logger.error('Shopify app secret could not be decrypted — rejecting the webhook.');
            return 'invalid';
        }
        const header = req.get('X-Shopify-Hmac-Sha256');
        if (!header)
            return 'invalid';
        const expected = (0, node_crypto_1.createHmac)('sha256', secret).update(raw).digest('base64');
        const a = Buffer.from(header, 'utf8');
        const b = Buffer.from(expected, 'utf8');
        if (a.length !== b.length)
            return 'invalid';
        return (0, node_crypto_1.timingSafeEqual)(a, b) ? 'valid' : 'invalid';
    }
    verifyCustomSignature(integration, req, raw) {
        const sealed = integration.signingSecretEnc;
        if (!sealed)
            return 'unconfigured';
        const secret = (0, secret_box_1.openOrNull)(sealed);
        if (!secret) {
            WebhookController_1.logger.error('Custom signing secret could not be decrypted — rejecting the webhook.');
            return 'invalid';
        }
        const ts = req.get('X-Timestamp')?.trim();
        const sig = req.get('X-Signature')?.trim().toLowerCase();
        if (!ts || !sig || !/^\d{9,13}$/.test(ts))
            return 'invalid';
        let seconds = Number(ts);
        if (seconds > 1e11)
            seconds = Math.floor(seconds / 1000);
        if (Math.abs(Date.now() / 1000 - seconds) > 300)
            return 'invalid';
        const expected = (0, node_crypto_1.createHmac)('sha256', secret)
            .update(`${ts}.`)
            .update(raw)
            .digest('hex');
        const a = Buffer.from(sig, 'utf8');
        const b = Buffer.from(expected, 'utf8');
        return a.length === b.length && (0, node_crypto_1.timingSafeEqual)(a, b) ? 'valid' : 'invalid';
    }
    verifySallaAuth(integration, req, raw) {
        const sealed = integration.salla?.webhookSecretEnc;
        if (!sealed)
            return 'unconfigured';
        const secret = (0, secret_box_1.openOrNull)(sealed);
        if (!secret) {
            WebhookController_1.logger.error('Salla webhook secret could not be decrypted — rejecting the webhook.');
            return 'invalid';
        }
        const safeEq = (a, b) => {
            const x = Buffer.from(a, 'utf8');
            const y = Buffer.from(b, 'utf8');
            return x.length === y.length && (0, node_crypto_1.timingSafeEqual)(x, y);
        };
        const signature = req.get('X-Salla-Signature');
        if (signature) {
            const expected = (0, node_crypto_1.createHmac)('sha256', secret).update(raw).digest('hex');
            return safeEq(signature.trim().toLowerCase(), expected)
                ? 'valid'
                : 'invalid';
        }
        const auth = req.get('Authorization');
        if (auth) {
            const token = auth.replace(/^Bearer\s+/i, '').trim();
            return safeEq(token, secret) ? 'valid' : 'invalid';
        }
        return 'invalid';
    }
    async claimLightfunnelsAccount(targetId, accountId) {
        try {
            await this.db.integrationLightfunnels.update({
                where: { id: targetId },
                data: { accountId },
            });
            return true;
        }
        catch {
        }
        const holder = await this.db.integrationLightfunnels.findUnique({
            where: { accountId },
            select: {
                id: true,
                integrations: { where: { deletedAt: null, status: true }, select: { id: true }, take: 1 },
            },
        });
        if (!holder || holder.id === targetId || holder.integrations.length > 0)
            return false;
        try {
            await this.db.$transaction([
                this.db.integrationLightfunnels.update({ where: { id: holder.id }, data: { accountId: null } }),
                this.db.integrationLightfunnels.update({ where: { id: targetId }, data: { accountId } }),
            ]);
            return true;
        }
        catch {
            return false;
        }
    }
    lightfunnelsHmacOk(secret, req, raw) {
        const sent = req.get('lightfunnels-hmac')?.trim();
        if (!sent)
            return false;
        const sentBuf = Buffer.from(sent, 'utf8');
        const matches = (payload) => {
            const expected = Buffer.from((0, node_crypto_1.createHmac)('sha256', secret).update(payload).digest('base64'), 'utf8');
            return expected.length === sentBuf.length && (0, node_crypto_1.timingSafeEqual)(expected, sentBuf);
        };
        if (matches(raw))
            return true;
        try {
            return matches(JSON.stringify(JSON.parse(raw.toString('utf8'))));
        }
        catch {
            return false;
        }
    }
    eventId(req, raw) {
        const shopifyId = req.get('X-Shopify-Webhook-Id');
        if (shopifyId)
            return shopifyId.slice(0, 100);
        if (raw.length === 0)
            return null;
        return (0, node_crypto_1.createHash)('sha256').update(raw).digest('hex');
    }
    shopDomainHeader(req) {
        return req.get('X-Shopify-Shop-Domain')?.trim().toLowerCase() ?? null;
    }
    safeHeaders(req) {
        const keep = [
            'x-shopify-topic',
            'x-shopify-shop-domain',
            'x-shopify-webhook-id',
            'x-shopify-api-version',
            'x-salla-security-strategy',
            'content-type',
            'user-agent',
        ];
        const out = {};
        for (const k of keep) {
            const v = req.get(k);
            if (v)
                out[k] = v.slice(0, 200);
        }
        return out;
    }
    reject(id, reason, publicMessage) {
        WebhookController_1.logger.warn(`Webhook rejected id=${id}: ${reason}`);
        return publicMessage ? { status: 'rejected', message: publicMessage } : { status: 'rejected' };
    }
};
exports.WebhookController = WebhookController;
__decorate([
    (0, common_1.Post)('salla'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], WebhookController.prototype, "receiveSallaApp", null);
__decorate([
    (0, common_1.Post)(':type/:id'),
    (0, common_1.HttpCode)(200),
    __param(0, (0, common_1.Param)('type')),
    __param(1, (0, common_1.Param)('id')),
    __param(2, (0, common_1.Query)('t')),
    __param(3, (0, common_1.Req)()),
    __param(4, (0, common_1.Query)('e')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, Object, Object, String]),
    __metadata("design:returntype", Promise)
], WebhookController.prototype, "receive", null);
exports.WebhookController = WebhookController = WebhookController_1 = __decorate([
    (0, common_1.Controller)('webhook'),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        integration_verify_service_1.IntegrationVerifyService,
        intake_queue_service_1.IntakeQueueService,
        intake_queue_consumer_1.IntakeQueueConsumer,
        webhook_shield_1.WebhookShield])
], WebhookController);
//# sourceMappingURL=webhook.controller.js.map