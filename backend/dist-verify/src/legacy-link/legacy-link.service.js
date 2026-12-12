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
var LegacyLinkService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LegacyLinkService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const node_crypto_1 = require("node:crypto");
const cache_service_1 = require("../cache/cache.service");
let LegacyLinkService = LegacyLinkService_1 = class LegacyLinkService {
    cache;
    config;
    logger = new common_1.Logger(LegacyLinkService_1.name);
    constructor(cache, config) {
        this.cache = cache;
        this.config = config;
    }
    key(token) {
        return `legacy:link:${token}`;
    }
    get enabled() {
        return this.config.get('legacyLink.enabled') ?? false;
    }
    async mintUrl(payload) {
        if (!this.enabled)
            return null;
        if (!this.cache.isUp) {
            this.logger.error('Redis unavailable — cannot mint legacy link token');
            return null;
        }
        const token = (0, node_crypto_1.randomBytes)(32).toString('hex');
        const ttl = this.config.get('legacyLink.ttlSeconds') ?? 30;
        await this.cache.set(this.key(token), payload, ttl);
        const base = this.config.get('legacyLink.laravelUrl') ?? '';
        const url = new URL('/link-login', base);
        url.searchParams.set('t', token);
        return url.toString();
    }
    async verifyLegacyCredentials(identifier, password) {
        const base = this.config.get('legacyLink.laravelUrl') ?? '';
        const secret = this.config.get('legacyLink.secret') ?? '';
        if (!base || !secret)
            return null;
        try {
            const res = await fetch(new URL('/api/internal/legacy-authenticate', base), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Internal-Secret': secret,
                },
                body: JSON.stringify({ identifier, password }),
                signal: AbortSignal.timeout(3000),
            });
            if (!res.ok)
                return null;
            const data = (await res.json());
            if (!data.success || !data.email)
                return null;
            const parts = String(data.name ?? '').trim().split(/\s+/, 2);
            return {
                email: data.email,
                firstName: parts[0] ?? '',
                lastName: parts[1] ?? '',
                phone: data.phone ?? undefined,
                legacyRoleId: data.role_id ?? null,
            };
        }
        catch (err) {
            this.logger.error(`Legacy credential check failed: ${err instanceof Error ? err.message : String(err)}`);
            return null;
        }
    }
    async checkAvailability(params) {
        if (!this.enabled)
            return null;
        if (!params.phone && !params.email)
            return null;
        const base = this.config.get('legacyLink.laravelUrl') ?? '';
        const secret = this.config.get('legacyLink.secret') ?? '';
        if (!base || !secret)
            return null;
        try {
            const res = await fetch(new URL('/api/internal/legacy-check-availability', base), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-Internal-Secret': secret,
                },
                body: JSON.stringify(params),
                signal: AbortSignal.timeout(3000),
            });
            if (!res.ok)
                return null;
            const data = (await res.json());
            return {
                phoneTaken: !!data.phone_taken,
                emailTaken: !!data.email_taken,
            };
        }
        catch (err) {
            this.logger.error(`Legacy availability check failed: ${err instanceof Error ? err.message : String(err)}`);
            return null;
        }
    }
    async consume(token) {
        const raw = await this.cache.getDel(this.key(token));
        if (!raw)
            return null;
        try {
            return JSON.parse(raw);
        }
        catch {
            return null;
        }
    }
};
exports.LegacyLinkService = LegacyLinkService;
exports.LegacyLinkService = LegacyLinkService = LegacyLinkService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [cache_service_1.CacheService,
        config_1.ConfigService])
], LegacyLinkService);
//# sourceMappingURL=legacy-link.service.js.map