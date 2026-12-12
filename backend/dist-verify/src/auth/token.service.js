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
var TokenService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.TokenService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const jwt_1 = require("@nestjs/jwt");
const node_crypto_1 = require("node:crypto");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const error_codes_1 = require("../common/errors/error-codes");
function durationMs(value) {
    const m = /^(\d+)([smhd])$/.exec(value.trim());
    if (!m)
        return 0;
    const n = Number(m[1]);
    return (n * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2]]);
}
let TokenService = class TokenService {
    static { TokenService_1 = this; }
    jwt;
    config;
    prisma;
    cache;
    constructor(jwt, config, prisma, cache) {
        this.jwt = jwt;
        this.config = config;
        this.prisma = prisma;
        this.cache = cache;
    }
    hashToken(raw) {
        return (0, node_crypto_1.createHash)('sha256').update(raw).digest('hex');
    }
    activeKey(userId) {
        return `auth:actv:u${userId}`;
    }
    async isAccountActive(userId) {
        return this.cache.getOrLoad(this.activeKey(userId), 900, async () => {
            const row = await this.prisma.user.findUnique({
                where: { id: userId },
                select: { active: true, deletedAt: true },
            });
            return !!row && row.active && row.deletedAt === null;
        });
    }
    async setAccountActiveFlag(userId, active) {
        await this.cache.set(this.activeKey(userId), active, 900);
    }
    accessTtl() {
        return this.config.get('jwt.accessTtl') ?? '15m';
    }
    async signAccess(userId, roleId) {
        const payload = {
            sub: userId.toString(),
            roleId: roleId ? roleId.toString() : null,
            type: 'access',
        };
        return this.jwt.signAsync(payload, {
            secret: this.config.getOrThrow('jwt.accessSecret'),
            expiresIn: this.accessTtl(),
        });
    }
    async verifyAccess(token) {
        let payload;
        try {
            payload = await this.jwt.verifyAsync(token, {
                secret: this.config.getOrThrow('jwt.accessSecret'),
            });
        }
        catch {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.TOKEN_EXPIRED, 'Access token invalid or expired');
        }
        if (payload.type !== 'access') {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.TOKEN_EXPIRED, 'Access token invalid or expired');
        }
        return payload;
    }
    async signPurposeToken(userId, purpose, expiresIn = '30m') {
        return this.jwt.signAsync({ sub: userId.toString(), purpose }, {
            secret: this.config.getOrThrow('jwt.accessSecret'),
            expiresIn: expiresIn,
        });
    }
    async verifyPurposeToken(token, purpose) {
        try {
            const p = await this.jwt.verifyAsync(token, { secret: this.config.getOrThrow('jwt.accessSecret') });
            if (p.purpose !== purpose)
                throw new Error('purpose mismatch');
            return BigInt(p.sub);
        }
        catch {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.SESSION_INVALID, 'This link/token is invalid or has expired.');
        }
    }
    async issueSession(userId, roleId, meta) {
        const rawRefresh = (0, node_crypto_1.randomBytes)(48).toString('hex');
        const refreshTtl = this.config.get('jwt.refreshTtl') ?? '30d';
        const session = await this.prisma.userSession.create({
            data: {
                userId,
                refreshTokenHash: this.hashToken(rawRefresh),
                userAgent: meta.userAgent?.slice(0, 512) ?? null,
                ip: meta.ip ?? null,
                expiresAt: new Date(Date.now() + durationMs(refreshTtl)),
            },
        });
        return {
            accessToken: await this.signAccess(userId, roleId),
            refreshToken: rawRefresh,
            accessExpiresIn: this.accessTtl(),
            refreshExpiresAt: session.expiresAt,
            sessionId: session.id,
        };
    }
    static ROTATION_GRACE_SEC = 60;
    rotationKey(hash) {
        return `auth:rot:${hash}`;
    }
    async rotate(rawRefresh, meta) {
        const hash = this.hashToken(rawRefresh);
        const session = await this.prisma.userSession.findFirst({
            where: { refreshTokenHash: hash },
            include: { user: true },
        });
        if (!session || session.expiresAt.getTime() < Date.now()) {
            throw TokenService_1.sessionInvalid();
        }
        if (!session.user.active || session.user.deletedAt) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.ACCOUNT_DISABLED, 'Your account is disabled. Contact support.');
        }
        if (session.revokedAt) {
            return this.redeemWithinGrace(hash, session.userId, session.user.roleId, meta);
        }
        const rawNew = (0, node_crypto_1.randomBytes)(48).toString('hex');
        const childId = (0, node_crypto_1.randomUUID)();
        const rotated = await this.prisma.$transaction(async (tx) => {
            const claimed = await tx.userSession.updateMany({
                where: { id: session.id, revokedAt: null },
                data: { revokedAt: new Date() },
            });
            if (claimed.count === 0)
                return null;
            await this.cache.set(this.rotationKey(hash), childId, TokenService_1.ROTATION_GRACE_SEC);
            return tx.userSession.create({
                data: {
                    id: childId,
                    userId: session.userId,
                    refreshTokenHash: this.hashToken(rawNew),
                    userAgent: meta.userAgent?.slice(0, 512) ?? session.userAgent,
                    ip: meta.ip ?? session.ip,
                    expiresAt: new Date(Date.now() + durationMs(this.refreshTtl())),
                },
            });
        });
        if (!rotated) {
            return this.redeemWithinGrace(hash, session.userId, session.user.roleId, meta);
        }
        return {
            accessToken: await this.signAccess(session.userId, session.user.roleId),
            refreshToken: rawNew,
            accessExpiresIn: this.accessTtl(),
            refreshExpiresAt: rotated.expiresAt,
            sessionId: rotated.id,
        };
    }
    static sessionInvalid() {
        return new app_exception_1.AppException(error_codes_1.ErrorCode.SESSION_INVALID, 'Session expired. Please sign in again.');
    }
    async redeemWithinGrace(hash, userId, roleId, meta) {
        const childId = await this.cache.get(this.rotationKey(hash));
        if (!childId)
            throw TokenService_1.sessionInvalid();
        const child = await this.prisma.userSession.findUnique({
            where: { id: childId },
            select: { userId: true, revokedAt: true, expiresAt: true },
        });
        if (!child ||
            child.userId !== userId ||
            child.revokedAt ||
            child.expiresAt.getTime() < Date.now()) {
            throw TokenService_1.sessionInvalid();
        }
        return this.issueSession(userId, roleId, meta);
    }
    refreshTtl() {
        return this.config.get('jwt.refreshTtl') ?? '30d';
    }
    async revokeByRawToken(rawRefresh) {
        await this.prisma.userSession.updateMany({
            where: { refreshTokenHash: this.hashToken(rawRefresh), revokedAt: null },
            data: { revokedAt: new Date() },
        });
    }
    async revokeAllForUser(userId) {
        await this.prisma.userSession.updateMany({
            where: { userId, revokedAt: null },
            data: { revokedAt: new Date() },
        });
    }
    async isNewDevice(userId, meta) {
        if (!meta.ip)
            return false;
        const known = await this.prisma.userSession.findFirst({
            where: { userId, ip: meta.ip },
            select: { id: true },
        });
        if (known)
            return false;
        const anyPrior = await this.prisma.userSession.findFirst({
            where: { userId },
            select: { id: true },
        });
        return anyPrior !== null;
    }
};
exports.TokenService = TokenService;
exports.TokenService = TokenService = TokenService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [jwt_1.JwtService,
        config_1.ConfigService,
        prisma_service_1.PrismaService,
        cache_service_1.CacheService])
], TokenService);
//# sourceMappingURL=token.service.js.map