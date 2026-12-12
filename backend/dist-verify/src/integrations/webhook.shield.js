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
var WebhookShield_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.WebhookShield = exports.deadKey = void 0;
const node_crypto_1 = require("node:crypto");
const common_1 = require("@nestjs/common");
const cache_service_1 = require("../cache/cache.service");
const client_ip_1 = require("../common/net/client-ip");
const integration_listen_1 = require("./integration-listen");
const deadKey = (secretHash) => `int:dead:${secretHash}`;
exports.deadKey = deadKey;
let WebhookShield = class WebhookShield {
    static { WebhookShield_1 = this; }
    cache;
    static logger = new common_1.Logger('WebhookShield');
    static IP_LIMIT_PER_MIN = 1200;
    static STRIKE_LIMIT = 300;
    static STRIKE_WINDOW_SEC = 600;
    static BAN_SEC = 1800;
    static UNKNOWN_TOKEN_TTL_SEC = 600;
    static PAUSED_OR_ROTATED_TTL_SEC = 30 * 86_400;
    onFlood;
    static TOKEN_LIMIT_PER_MIN = 1000;
    static FLOOD_MINUTES_TO_BLOCK = 3;
    constructor(cache) {
        this.cache = cache;
    }
    static tokenHash(token) {
        return (0, node_crypto_1.createHash)('sha256').update(token).digest('hex');
    }
    middleware = async (req, res, next) => {
        try {
            if (!this.cache.isUp)
                return next();
            const ip = (0, client_ip_1.clientIp)(req) ?? 'unknown';
            if (await this.cache.get(`wh:ban:${ip}`)) {
                req.socket.destroy();
                return;
            }
            const bucket = Math.floor(Date.now() / 60_000);
            if ((await this.cache.incrWindow(`wh:ip:${ip}:${bucket}`, 120)) > WebhookShield_1.IP_LIMIT_PER_MIN) {
                res.status(429).set('Retry-After', '60').end();
                return;
            }
            const listening = /^\/shopify\/(\d{7})\/?$/i.exec(req.path)?.[1];
            if (listening && (await this.cache.get((0, integration_listen_1.listenKey)(listening)))) {
                const t = req.query.t;
                const state = typeof t === 'string' ? await this.cache.get((0, exports.deadKey)(WebhookShield_1.tokenHash(t))) : null;
                if (state !== 'blocked')
                    return next();
            }
            if (/^\/[a-z-]+\/[^/]+\/?$/i.test(req.path)) {
                const t = req.query.t;
                if (typeof t !== 'string' || t.length < 20 || t.length > 200) {
                    await this.strike(ip);
                    res.status(200).json({ status: 'rejected' });
                    return;
                }
                const hash = WebhookShield_1.tokenHash(t);
                const dead = await this.cache.get((0, exports.deadKey)(hash));
                if (dead === 'blocked') {
                    req.socket.destroy();
                    return;
                }
                if (dead) {
                    if (dead === 'rejected')
                        await this.strike(ip);
                    res.status(200).json({ status: dead });
                    return;
                }
                const n = await this.cache.incrWindow(`wh:tok:${hash}:${bucket}`, 120);
                if (n > WebhookShield_1.TOKEN_LIMIT_PER_MIN) {
                    if (n === WebhookShield_1.TOKEN_LIMIT_PER_MIN + 1) {
                        const m = await this.cache.incrWindow(`wh:floodmin:${hash}`, 600);
                        if (m >= WebhookShield_1.FLOOD_MINUTES_TO_BLOCK)
                            void this.onFlood?.(hash);
                    }
                    res.status(200).json({ status: 'rate_limited' });
                    return;
                }
            }
        }
        catch (e) {
            WebhookShield_1.logger.warn(`shield failed open: ${e.message}`);
        }
        next();
    };
    async strike(ip) {
        try {
            const n = await this.cache.incrWindow(`wh:strike:${ip}`, WebhookShield_1.STRIKE_WINDOW_SEC);
            if (n === WebhookShield_1.STRIKE_LIMIT) {
                await this.cache.set(`wh:ban:${ip}`, '1', WebhookShield_1.BAN_SEC);
                WebhookShield_1.logger.warn(`banned ${ip} for ${WebhookShield_1.BAN_SEC}s after ${n} bad webhook tokens`);
            }
        }
        catch {
        }
    }
    async markDead(secretHash, outcome, ttlSec) {
        try {
            await this.cache.set((0, exports.deadKey)(secretHash), outcome, ttlSec);
        }
        catch {
        }
    }
    async clearDead(secretHash) {
        if (!secretHash)
            return;
        try {
            await this.cache.del((0, exports.deadKey)(secretHash));
        }
        catch {
        }
    }
};
exports.WebhookShield = WebhookShield;
exports.WebhookShield = WebhookShield = WebhookShield_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [cache_service_1.CacheService])
], WebhookShield);
//# sourceMappingURL=webhook.shield.js.map