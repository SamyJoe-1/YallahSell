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
var ProfileService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProfileService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const authz_service_1 = require("../authz/authz.service");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
const zoned_time_1 = require("../common/datetime/zoned-time");
const phone_guard_1 = require("../common/phone/phone.guard");
const social_platforms_1 = require("./social-platforms");
const orders_cache_1 = require("../orders/orders.cache");
let ProfileService = class ProfileService {
    static { ProfileService_1 = this; }
    prisma;
    cache;
    authz;
    activity;
    static logger = new common_1.Logger(ProfileService_1.name);
    static TTL_SEC = 86_400;
    constructor(prisma, cache, authz, activity) {
        this.prisma = prisma;
        this.cache = cache;
        this.authz = authz;
        this.activity = activity;
    }
    async key(userId) {
        const v = await this.cache.version('authz');
        return `auth:v${v}:profile:u${userId}`;
    }
    async invalidate(userId) {
        const v = await this.cache.version('authz');
        await this.cache.del(`auth:v${v}:profile:u${userId}`, `auth:v${v}:me:u${userId}`, `user:label:${userId}`, `user:uname:${userId}`);
        await this.cache.bumpVersion('admincount');
        await this.cache.bumpVersion(orders_cache_1.ORDER_DOC_NS);
    }
    async get(targetId, viewerId) {
        const snapshot = await this.cache.getOrLoad(await this.key(targetId), ProfileService_1.TTL_SEC, () => this.load(targetId));
        const isSelf = targetId === viewerId;
        const [canManage, canViewPii] = await Promise.all([
            this.authz.hasAll(viewerId, ['users.manage']),
            this.authz.hasAll(viewerId, ['users.viewPii']),
        ]);
        const pii = isSelf || canViewPii;
        return {
            ...snapshot,
            firstName: pii ? snapshot.firstName : undefined,
            lastName: pii ? snapshot.lastName : undefined,
            email: pii ? snapshot.email : undefined,
            phone: pii ? snapshot.phone : undefined,
            isSelf,
            canEdit: isSelf || canManage,
            canEditIdentity: canManage,
        };
    }
    async load(userId) {
        const u = await this.prisma.user.findFirst({
            where: { id: userId, deletedAt: null },
            select: {
                id: true,
                username: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
                avatar: true,
                banner: true,
                countryCode: true,
                timezone: true,
                status: true,
                emailVerifiedAt: true,
                phoneVerifiedAt: true,
                twoFactorEmail: true,
                createdAt: true,
                roleId: true,
                profile: { select: { storeName: true } },
                roles: { select: { roleId: true, role: { select: { name: true } } } },
                socials: { select: { platform: true, url: true } },
            },
        });
        if (!u)
            throw app_exception_1.AppException.notFound('That user does not exist.');
        const roles = [...u.roles].sort((a, b) => {
            if (a.roleId === u.roleId)
                return -1;
            if (b.roleId === u.roleId)
                return 1;
            return a.role.name.localeCompare(b.role.name);
        });
        return {
            id: String(u.id),
            username: u.username,
            firstName: u.firstName,
            lastName: u.lastName,
            email: u.email,
            phone: u.phone ?? undefined,
            avatar: u.avatar ?? undefined,
            banner: u.banner ?? undefined,
            countryCode: u.countryCode ?? undefined,
            timezone: u.timezone,
            storeName: u.profile?.storeName ?? undefined,
            status: u.status,
            emailVerified: u.emailVerifiedAt !== null,
            phoneVerified: u.phoneVerifiedAt !== null,
            twoFactorEmail: u.twoFactorEmail,
            roleNames: roles.map((r) => r.role.name),
            socials: this.orderSocials(u.socials),
            createdAt: u.createdAt.toISOString(),
        };
    }
    orderSocials(rows) {
        const byKey = new Map(rows.map((r) => [r.platform, r.url]));
        return social_platforms_1.SOCIAL_PLATFORMS.flatMap((p) => {
            const url = byKey.get(p.key);
            return url ? [{ platform: p.key, label: p.label, url }] : [];
        });
    }
    async save(input, viewerId) {
        const targetId = input.userId ? BigInt(input.userId) : viewerId;
        const isSelf = targetId === viewerId;
        const canManage = await this.authz.hasAll(viewerId, ['users.manage']);
        if (!isSelf && !canManage)
            throw app_exception_1.AppException.forbidden();
        const before = await this.prisma.user.findFirst({
            where: { id: targetId, deletedAt: null },
            select: {
                id: true,
                username: true,
                email: true,
                firstName: true,
                lastName: true,
                phone: true,
                avatar: true,
                banner: true,
                countryCode: true,
                timezone: true,
            },
        });
        if (!before)
            throw app_exception_1.AppException.notFound('That user does not exist.');
        const firstName = input.firstName.trim();
        const lastName = input.lastName.trim();
        if (!firstName)
            throw app_exception_1.AppException.validation('First name is required.');
        if (!lastName)
            throw app_exception_1.AppException.validation('Last name is required.');
        const username = canManage && input.username !== undefined
            ? this.normalizeUsername(input.username)
            : before.username;
        const email = canManage && input.email !== undefined
            ? this.normalizeEmail(input.email)
            : before.email;
        const requestedTz = input.timezone?.trim();
        if (requestedTz && !(0, zoned_time_1.isValidTimeZone)(requestedTz)) {
            throw app_exception_1.AppException.validation('That is not a valid timezone.', {
                field: 'timezone',
            });
        }
        const timezone = requestedTz || before.timezone;
        const socials = this.resolveSocials(input.socials);
        const countryCode = input.countryCode === undefined
            ? before.countryCode
            : input.countryCode.trim().toUpperCase() || null;
        const data = {
            firstName,
            lastName,
            username,
            email,
            phone: input.phone === undefined
                ? before.phone
                : (0, phone_guard_1.resolvePhoneForSave)({
                    raw: input.phone,
                    dialCode: input.phoneDialCode,
                    country: countryCode,
                    current: before.phone,
                }),
            avatar: input.avatar === undefined ? before.avatar : input.avatar.trim() || null,
            banner: input.banner === undefined ? before.banner : input.banner.trim() || null,
            countryCode,
            timezone,
            ...(input.twoFactorEmail !== undefined
                ? { twoFactorEmail: input.twoFactorEmail }
                : {}),
        };
        try {
            await this.prisma.$transaction(async (tx) => {
                await tx.user.update({ where: { id: targetId }, data });
                if (socials !== null) {
                    const keep = socials.map((s) => s.platform);
                    await tx.userSocial.deleteMany({
                        where: {
                            userId: targetId,
                            ...(keep.length ? { platform: { notIn: keep } } : {}),
                        },
                    });
                    for (const s of socials) {
                        await tx.userSocial.upsert({
                            where: { userId_platform: { userId: targetId, platform: s.platform } },
                            create: { userId: targetId, platform: s.platform, url: s.url },
                            update: { url: s.url },
                        });
                    }
                }
                if (input.storeName !== undefined) {
                    const storeName = input.storeName.trim() || null;
                    await tx.userProfile.upsert({
                        where: { userId: targetId },
                        create: { userId: targetId, storeName },
                        update: { storeName },
                    });
                }
            });
        }
        catch (e) {
            if (e instanceof client_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                const target = String(e.meta?.target ?? '');
                throw app_exception_1.AppException.conflict(target.includes('email')
                    ? `${email} is already registered.`
                    : `The handle “${username}” is taken.`);
            }
            throw e;
        }
        await this.invalidate(targetId);
        const diff = {};
        for (const [k, was, now] of [
            ['username', before.username, username],
            ['email', before.email, email],
            ['firstName', before.firstName, firstName],
            ['lastName', before.lastName, lastName],
            ['phone', before.phone, data.phone],
            ['avatar', before.avatar, data.avatar],
            ['banner', before.banner, data.banner],
            ['countryCode', before.countryCode, data.countryCode],
            ['timezone', before.timezone, timezone],
        ]) {
            if (was !== now)
                diff[k] = [was, now];
        }
        this.activity.record({
            action: 'user.profile.updated',
            entityType: 'user',
            entityId: String(targetId),
            entityLabel: username,
            summary: isSelf
                ? 'Updated their own profile'
                : `Updated the profile of ${username}`,
            actorId: viewerId,
            diff,
        });
        return String(targetId);
    }
    normalizeUsername(raw) {
        const v = raw.trim().toLowerCase();
        if (v.length < 3) {
            throw app_exception_1.AppException.validation('A handle needs at least 3 characters.');
        }
        if (v.length > 60) {
            throw app_exception_1.AppException.validation('A handle is at most 60 characters.');
        }
        if (!/^[a-z0-9][a-z0-9._-]*$/.test(v)) {
            throw app_exception_1.AppException.validation('A handle may use letters, numbers, dots, underscores and hyphens, and must start with a letter or number.');
        }
        return v;
    }
    normalizeEmail(raw) {
        const v = raw.trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
            throw app_exception_1.AppException.validation('That is not a valid email address.');
        }
        return v;
    }
    resolveSocials(input) {
        if (input === undefined)
            return null;
        const out = [];
        const seen = new Set();
        for (const row of input) {
            const platform = (0, social_platforms_1.findPlatform)(row.platform);
            if (!platform) {
                throw app_exception_1.AppException.validation(`Unknown platform “${row.platform}”.`);
            }
            if (!row.url.trim())
                continue;
            if (seen.has(platform.key)) {
                throw app_exception_1.AppException.validation(`Two ${platform.label} links were sent.`);
            }
            seen.add(platform.key);
            const result = (0, social_platforms_1.normalizeSocialUrl)(platform, row.url);
            if ('error' in result) {
                throw app_exception_1.AppException.validation(`${platform.label}: ${result.error}`);
            }
            out.push({ platform: platform.key, url: result.url });
        }
        return out;
    }
};
exports.ProfileService = ProfileService;
exports.ProfileService = ProfileService = ProfileService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService,
        activity_service_1.ActivityService])
], ProfileService);
//# sourceMappingURL=profile.service.js.map