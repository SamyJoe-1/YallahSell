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
var LandingGuardService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LandingGuardService = void 0;
exports.phoneKey = phoneKey;
exports.countryAllowed = countryAllowed;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
let LandingGuardService = class LandingGuardService {
    static { LandingGuardService_1 = this; }
    db;
    cache;
    static logger = new common_1.Logger(LandingGuardService_1.name);
    static VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
    static VERIFY_TIMEOUT_MS = 4000;
    static FREE_ATTEMPTS = 3;
    static ORDERS_PER_PHONE_DAY = 2;
    static BURST_PER_MINUTE = 3;
    static PAGE_FLOOD_10MIN = 30;
    static HOUR = 3_600_000;
    static BASE = {
        phone_daily: 72 * LandingGuardService_1.HOUR,
        ip_burst: 1 * LandingGuardService_1.HOUR,
    };
    static SECOND_STRIKE_MS = 7 * 24 * LandingGuardService_1.HOUR;
    static STRIKE_MEMORY_DAYS = 30;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
        if (!LandingGuardService_1.secret() &&
            process.env.NODE_ENV === 'production') {
            LandingGuardService_1.logger.error('TURNSTILE_SECRET_KEY is NOT set — public order forms have NO bot challenge. ' +
                'Set it (and NEXT_PUBLIC_TURNSTILE_SITE_KEY on products-frontend) before opening sign-up.');
        }
    }
    static secret() {
        return (process.env.TURNSTILE_SECRET_KEY ?? '').trim();
    }
    static blocked() {
        return app_exception_1.AppException.validation('We could not place this order. Please contact the store.', { reason: 'blocked' });
    }
    static challenge() {
        return app_exception_1.AppException.validation('Please complete the security check and try again.', { reason: 'challenge' });
    }
    static unavailable() {
        return app_exception_1.AppException.validation('This store is not available.', {
            reason: 'unavailable',
        });
    }
    async preflight(v, ctx) {
        if (!countryAllowed(ctx.allowedCountries, v.country)) {
            throw LandingGuardService_1.unavailable();
        }
        const deviceId = cleanId(v.deviceId);
        const fp = cleanFp(v.fingerprint);
        const now = Date.now();
        const minute = Math.floor(now / 60_000);
        const tenMin = Math.floor(now / 600_000);
        const [ipDay, devDay, burst, flood] = await Promise.all([
            v.ip ? this.cache.incrWindow(`ab:att:i:${v.ip}`, 86_400) : 0,
            deviceId ? this.cache.incrWindow(`ab:att:d:${deviceId}`, 86_400) : 0,
            v.ip ? this.cache.incrWindow(`ab:burst:${v.ip}:${minute}`, 60) : 0,
            ctx.pageId
                ? this.cache.incrWindow(`ab:flood:${ctx.pageId}:${tenMin}`, 600)
                : 0,
        ]);
        if (burst > LandingGuardService_1.BURST_PER_MINUTE) {
            if (burst === LandingGuardService_1.BURST_PER_MINUTE + 1) {
                await this.strike('ip_burst', ctx.merchantId, {
                    device: deviceId,
                    ip: v.ip,
                    fp,
                });
            }
            throw LandingGuardService_1.blocked();
        }
        const phone = ctx.phone ? phoneKey(ctx.phoneCode ?? '', ctx.phone) : null;
        const active = await this.activeBlocks(ctx.merchantId, {
            phone,
            device: deviceId,
            fp,
            ip: v.ip,
        });
        if (active.some((b) => b.mode === 'block')) {
            LandingGuardService_1.logger.warn(`Blocked identity refused: merchant=${ctx.merchantId} ${active
                .filter((b) => b.mode === 'block')
                .map((b) => `${b.kind}=${mask(b.value)}`)
                .join(' ')}`);
            throw LandingGuardService_1.blocked();
        }
        const needsChallenge = active.length > 0 ||
            !deviceId ||
            Math.max(ipDay, devDay) > LandingGuardService_1.FREE_ATTEMPTS ||
            flood > LandingGuardService_1.PAGE_FLOOD_10MIN;
        if (needsChallenge)
            await this.verifyChallenge(v.captchaToken, v.ip);
    }
    async assertPhoneAllowed(merchantId, phoneCode, phone, v, opts = { quota: true }) {
        const key = phoneKey(phoneCode, phone);
        if (!key) {
            throw app_exception_1.AppException.validation('Please enter a valid phone number.');
        }
        const manual = await this.db.blockedPhone.findFirst({
            where: { phone: key, scopeKey: { in: [0n, merchantId] } },
            select: { id: true },
        });
        if (manual) {
            LandingGuardService_1.logger.warn(`Manually blocked phone refused: merchant=${merchantId} phone=${mask(key)}`);
            throw LandingGuardService_1.blocked();
        }
        if (!opts.quota)
            return;
        const day = Math.floor(Date.now() / 86_400_000);
        const n = await this.cache.incrWindow(`ab:ph:${merchantId}:${key}:${day}`, 86_400);
        if (n > LandingGuardService_1.ORDERS_PER_PHONE_DAY) {
            await this.strike('phone_daily', merchantId, {
                phone: key,
                device: cleanId(v?.deviceId),
                ip: v?.ip ?? null,
                fp: cleanFp(v?.fingerprint),
            });
            throw app_exception_1.AppException.validation("You've reached today's order limit for this number. Please contact the store on WhatsApp.", { reason: 'limit', whatsapp: opts.whatsapp ?? null });
        }
    }
    async strike(rule, merchantId, ids) {
        const now = Date.now();
        for (const kind of ['phone', 'device', 'fp', 'ip']) {
            const value = ids[kind];
            if (!value)
                continue;
            try {
                await this.db.$executeRaw `
          INSERT INTO abuse_strikes (kind, value, count, last_at) VALUES (${kind}, ${value}, 1, NOW())
          ON DUPLICATE KEY UPDATE
            count = IF(last_at < NOW() - INTERVAL ${LandingGuardService_1.STRIKE_MEMORY_DAYS} DAY, 1, count + 1),
            last_at = NOW()`;
                const row = await this.db.abuseStrike.findUnique({
                    where: { kind_value: { kind, value } },
                    select: { count: true },
                });
                const strike = row?.count ?? 1;
                const permanent = strike >= 3;
                const ms = strike === 1
                    ? LandingGuardService_1.BASE[rule]
                    : LandingGuardService_1.SECOND_STRIKE_MS;
                await this.db.abuseBlock.create({
                    data: {
                        kind,
                        value,
                        merchantId: permanent ? null : merchantId,
                        mode: kind === 'ip' || kind === 'fp' ? 'challenge' : 'block',
                        reason: rule,
                        strike: Math.min(strike, 255),
                        until: permanent ? null : new Date(now + ms),
                    },
                });
                LandingGuardService_1.logger.warn(`Abuse strike ${strike} (${rule}) on ${kind}=${mask(value)} merchant=${merchantId} → ${permanent
                    ? 'PERMANENT'
                    : `${Math.round(ms / LandingGuardService_1.HOUR)}h`}`);
            }
            catch (e) {
                LandingGuardService_1.logger.error(`strike ${kind} failed: ${e.message}`);
            }
        }
    }
    async activeBlocks(merchantId, ids) {
        const pairs = Object.entries(ids).filter(([, v]) => Boolean(v));
        if (!pairs.length)
            return [];
        const rows = await this.db.abuseBlock.findMany({
            where: {
                OR: pairs.map(([kind, value]) => ({ kind, value })),
                scopeKey: { in: [0n, merchantId] },
                liftedAt: null,
                AND: [{ OR: [{ until: null }, { until: { gt: new Date() } }] }],
            },
            select: { kind: true, value: true, mode: true },
            take: 20,
        });
        return rows;
    }
    async isDeviceBlocked(merchantId, deviceId) {
        const id = cleanId(deviceId);
        if (!id)
            return false;
        const rows = await this.activeBlocks(merchantId, { device: id });
        return rows.some((r) => r.mode === 'block');
    }
    async verifyChallenge(token, ip) {
        const secret = LandingGuardService_1.secret();
        if (!secret)
            return;
        if (!token || token.length > 2048)
            throw LandingGuardService_1.challenge();
        const body = new URLSearchParams({ secret, response: token });
        if (ip)
            body.set('remoteip', ip);
        let res;
        try {
            res = await fetch(LandingGuardService_1.VERIFY_URL, {
                method: 'POST',
                body,
                headers: { 'accept-encoding': 'identity' },
                signal: AbortSignal.timeout(LandingGuardService_1.VERIFY_TIMEOUT_MS),
            });
        }
        catch (e) {
            LandingGuardService_1.logger.error(`Turnstile verify unreachable — failing OPEN for this request: ${e.message}`);
            return;
        }
        if (!res.ok) {
            LandingGuardService_1.logger.error(`Turnstile verify HTTP ${res.status} — failing OPEN for this request`);
            return;
        }
        const out = (await res.json().catch(() => null));
        if (!out?.success) {
            LandingGuardService_1.logger.warn(`Turnstile refused ip=${ip} codes=${(out?.['error-codes'] ?? []).join(',')}`);
            throw LandingGuardService_1.challenge();
        }
    }
};
exports.LandingGuardService = LandingGuardService;
exports.LandingGuardService = LandingGuardService = LandingGuardService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], LandingGuardService);
function phoneKey(code, phone) {
    const c = (code ?? '').replace(/\D/g, '');
    let p = (phone ?? '').replace(/\D/g, '');
    if (c && p.startsWith(c) && p.length > c.length + 6)
        p = p.slice(c.length);
    p = p.replace(/^0+/, '');
    const key = `${c}${p}`;
    return /^[0-9]{6,20}$/.test(key) ? key : null;
}
function countryAllowed(raw, country) {
    if (!Array.isArray(raw) || raw.length === 0 || !country)
        return true;
    return raw.some((c) => typeof c === 'string' && c.toUpperCase() === country);
}
function cleanId(v) {
    return typeof v === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(v) ? v : null;
}
function cleanFp(v) {
    return typeof v === 'string' && /^[a-f0-9]{16,64}$/.test(v) ? v : null;
}
function mask(v) {
    return v.length <= 6 ? '***' : `${v.slice(0, 4)}…${v.slice(-2)}`;
}
//# sourceMappingURL=landing.guard.service.js.map