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
var NextRevalidateService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.NextRevalidateService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
let NextRevalidateService = class NextRevalidateService {
    static { NextRevalidateService_1 = this; }
    config;
    logger = new common_1.Logger(NextRevalidateService_1.name);
    static TIMEOUT_MS = 5_000;
    constructor(config) {
        this.config = config;
    }
    get configured() {
        const cfg = this.config.get('nextRevalidate');
        return Boolean(cfg?.url && cfg?.secret);
    }
    async revalidate(tags) {
        if (tags.length === 0) {
            return {
                attempted: false,
                ok: true,
                tags,
                detail: 'No storefront tags affected by this flush.',
            };
        }
        const cfg = this.config.get('nextRevalidate');
        if (!cfg?.url || !cfg?.secret) {
            return {
                attempted: false,
                ok: true,
                tags,
                detail: 'Storefront revalidation not configured (NEXT_REVALIDATE_URL / NEXT_REVALIDATE_SECRET unset) — Redis was flushed, but the storefront will serve its cached copy until its own revalidate window elapses.',
            };
        }
        const abort = AbortSignal.timeout(NextRevalidateService_1.TIMEOUT_MS);
        try {
            const res = await fetch(cfg.url, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    authorization: `Bearer ${cfg.secret}`,
                },
                body: JSON.stringify({ tags }),
                signal: abort,
            });
            if (!res.ok) {
                const body = await res.text().catch(() => '');
                this.logger.error(`Storefront revalidation failed (${res.status}): ${body.slice(0, 200)}`);
                return {
                    attempted: true,
                    ok: false,
                    tags,
                    detail: `Storefront returned ${res.status}. Redis is flushed; the storefront will still self-refresh on its own revalidate window.`,
                };
            }
            return {
                attempted: true,
                ok: true,
                tags,
                detail: `Storefront cache tags revalidated: ${tags.join(', ')}.`,
            };
        }
        catch (e) {
            const msg = e.message;
            this.logger.error(`Storefront revalidation unreachable: ${msg}`);
            return {
                attempted: true,
                ok: false,
                tags,
                detail: `Storefront unreachable (${msg}). Redis is flushed; the storefront will self-refresh on its own revalidate window.`,
            };
        }
    }
};
exports.NextRevalidateService = NextRevalidateService;
exports.NextRevalidateService = NextRevalidateService = NextRevalidateService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], NextRevalidateService);
//# sourceMappingURL=next-revalidate.service.js.map