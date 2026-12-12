"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var AuthService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthService = void 0;
const referral_index_service_1 = require("../wallet/referral-index.service");
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const client_1 = require("@prisma/client");
const argon2 = __importStar(require("argon2"));
const node_fs_1 = require("node:fs");
const path = __importStar(require("node:path"));
const prisma_service_1 = require("../prisma/prisma.service");
const otp_service_1 = require("../otp/otp.service");
const authz_service_1 = require("../authz/authz.service");
const cache_service_1 = require("../cache/cache.service");
const notifications_service_1 = require("../notifications/notifications.service");
const signals_service_1 = require("../signals/signals.service");
const activity_service_1 = require("../activity/activity.service");
const token_service_1 = require("./token.service");
const google_service_1 = require("./google.service");
const auth_throttle_service_1 = require("./auth-throttle.service");
const mail_service_1 = require("../mail/mail.service");
const access_link_1 = require("./access-link");
const legacy_link_service_1 = require("../legacy-link/legacy-link.service");
const app_exception_1 = require("../common/errors/app.exception");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const country_timezone_1 = require("../common/datetime/country-timezone");
const error_codes_1 = require("../common/errors/error-codes");
const phone_normalizer_1 = require("../common/phone/phone-normalizer");
const phone_guard_1 = require("../common/phone/phone.guard");
const REG_TOKEN_PURPOSE = 'registration';
const LOGIN_2FA_PURPOSE = 'login_2fa';
const DEFAULT_USER_ROLE_KEY = 'merchant';
const MAX_KYC_BYTES = 8 * 1024 * 1024;
let AuthService = class AuthService {
    static { AuthService_1 = this; }
    prisma;
    tokens;
    otp;
    authz;
    notifications;
    signals;
    google;
    throttle;
    config;
    cache;
    legacyLink;
    mail;
    activity;
    logger = new common_1.Logger(AuthService_1.name);
    constructor(prisma, tokens, otp, authz, notifications, signals, google, throttle, config, cache, legacyLink, mail, activity) {
        this.prisma = prisma;
        this.tokens = tokens;
        this.otp = otp;
        this.authz = authz;
        this.notifications = notifications;
        this.signals = signals;
        this.google = google;
        this.throttle = throttle;
        this.config = config;
        this.cache = cache;
        this.legacyLink = legacyLink;
        this.mail = mail;
        this.activity = activity;
    }
    static ME_TTL_SEC = 86_400;
    async meKey(userId) {
        const v = await this.cache.version('authz');
        return `auth:v${v}:me:u${userId}`;
    }
    async invalidateMe(userId) {
        await this.cache.del(await this.meKey(userId));
    }
    pendingRefKey(userId) {
        return `auth:pendingRef:u${userId}`;
    }
    async resolveAgency(ownerId) {
        const agency = await this.prisma.agency.findUnique({
            where: { userId: ownerId },
            select: { active: true },
        });
        if (!agency?.active)
            return null;
        const count = await this.prisma.user.count({
            where: { agencyId: ownerId, deletedAt: null },
        });
        return count < merchant_scope_service_1.AGENCY_MAX_MEMBERS ? ownerId : null;
    }
    async resolveReferrer(code) {
        const referral = await this.prisma.referralCode.findUnique({
            where: { code },
            select: { ownerUserId: true },
        });
        return referral?.ownerUserId ?? null;
    }
    maskEmail(email) {
        const [name, domain] = email.split('@');
        const head = name.slice(0, 2);
        return `${head}${'*'.repeat(Math.max(1, name.length - 2))}@${domain}`;
    }
    async mapUser(user, permissions) {
        const perms = permissions ?? [
            ...(await this.authz.getEffectivePermissions(user.id)),
        ];
        return {
            id: user.id.toString(),
            username: user.username,
            firstName: user.firstName,
            lastName: user.lastName,
            email: user.email,
            emailVerified: !!user.emailVerifiedAt,
            phone: user.phone ?? undefined,
            countryCode: user.countryCode ?? undefined,
            timezone: user.timezone,
            status: user.status,
            twoFactorEmail: user.twoFactorEmail,
            avatar: user.avatar ?? undefined,
            roleKey: user.role?.key,
            permissions: perms,
            createdAt: user.createdAt,
        };
    }
    async log(userId, event, meta, extra) {
        await this.prisma.authLog.create({
            data: {
                userId,
                event,
                ip: meta.ip ?? null,
                userAgent: meta.userAgent?.slice(0, 512) ?? null,
                meta: extra ? extra : undefined,
            },
        });
    }
    async allocateUsername(email) {
        const base = email
            .split('@')[0]
            .toLowerCase()
            .replace(/[^a-z0-9._-]/g, '')
            .replace(/^[^a-z0-9]+/, '')
            .slice(0, 40) || 'user';
        for (let attempt = 0; attempt < 5; attempt++) {
            const candidate = attempt === 0
                ? base
                : `${base}${Math.random().toString(36).slice(2, 6)}`;
            const taken = await this.prisma.user.findUnique({
                where: { username: candidate },
                select: { id: true },
            });
            if (!taken)
                return candidate;
        }
        return `${base}${Date.now().toString(36)}`;
    }
    async defaultRoleId() {
        const role = await this.prisma.role.findUnique({
            where: { key: DEFAULT_USER_ROLE_KEY },
            select: { id: true },
        });
        return role?.id ?? null;
    }
    async finalizeLogin(user, meta) {
        if (!user.active) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.ACCOUNT_DISABLED, 'Your account is disabled. Contact support.');
        }
        const isNew = await this.tokens.isNewDevice(user.id, meta);
        const issued = await this.tokens.issueSession(user.id, user.roleId, meta);
        await this.log(user.id, client_1.AuthEvent.login, meta);
        if (isNew) {
            await this.log(user.id, client_1.AuthEvent.new_device, meta);
            await this.notifications.newDeviceLogin(user.id, meta.ip, meta.userAgent);
        }
        const rawRef = await this.cache.getDel(this.pendingRefKey(user.id));
        const legacyLoginUrl = await this.legacyLink.mintUrl({
            userId: user.id.toString(),
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            phone: user.phone ?? undefined,
            roleKey: user.role?.key,
            ref: rawRef ? JSON.parse(rawRef) : undefined,
        });
        return {
            user: await this.mapUser(user),
            tokens: {
                accessToken: issued.accessToken,
                refreshToken: issued.refreshToken,
                accessExpiresIn: issued.accessExpiresIn,
                refreshExpiresAt: issued.refreshExpiresAt,
            },
            legacyLoginUrl: legacyLoginUrl ?? undefined,
        };
    }
    mimeExt(mime) {
        return ({
            'image/png': 'png',
            'image/jpeg': 'jpg',
            'image/webp': 'webp',
            'application/pdf': 'pdf',
        }[mime] ?? 'bin');
    }
    async saveKycFile(userId, kind, base64) {
        const match = /^data:(.+?);base64,(.*)$/s.exec(base64);
        const mime = match ? match[1] : 'application/octet-stream';
        const data = match ? match[2] : base64;
        const buf = Buffer.from(data, 'base64');
        if (buf.length === 0)
            throw app_exception_1.AppException.validation('Uploaded document is empty.');
        if (buf.length > MAX_KYC_BYTES)
            throw app_exception_1.AppException.validation('Document too large (max 8MB).');
        const rel = path.posix.join('uploads', 'kyc', userId.toString());
        const dir = path.join(process.cwd(), rel);
        await node_fs_1.promises.mkdir(dir, { recursive: true });
        const filename = `${kind}-${Date.now()}.${this.mimeExt(mime)}`;
        await node_fs_1.promises.writeFile(path.join(dir, filename), buf);
        return path.posix.join(rel, filename);
    }
    get instantRegistration() {
        return this.config.get('registrationMode') === 2;
    }
    async checkPhone(input, meta) {
        await this.throttle.hit('phonecheck:ip', meta.ip, 300, 600);
        const r = (0, phone_normalizer_1.normalizePhone)({
            raw: input.phone,
            dialCode: input.dialCode,
            country: input.countryCode,
        });
        return r.ok
            ? { ...r, reason: null, message: null }
            : { ok: false, dialCodeSwitched: false, reason: r.reason, message: r.message };
    }
    async register(input, meta) {
        if (!input.acceptTerms)
            throw app_exception_1.AppException.validation('You must accept the Terms and Privacy Policy.');
        await this.throttle.hit('register:ip', meta.ip, 10, 3600);
        const email = input.email.trim().toLowerCase();
        const phone = (0, phone_guard_1.requireValidPhone)({
            raw: input.phone,
            dialCode: input.phoneDialCode,
            country: input.countryCode,
        });
        const existing = await this.prisma.user.findUnique({ where: { email } });
        if (existing) {
            throw app_exception_1.AppException.conflict('An account with this email already exists.', { field: 'email' });
        }
        const legacyAvailability = await this.legacyLink.checkAvailability({
            phone,
            email,
        });
        if (legacyAvailability?.emailTaken) {
            throw app_exception_1.AppException.conflict('An account with this email already exists.', { field: 'email' });
        }
        if (legacyAvailability?.phoneTaken) {
            throw app_exception_1.AppException.conflict('An account with this phone number already exists.', { field: 'phone' });
        }
        const passwordHash = await argon2.hash(input.password);
        const roleId = await this.defaultRoleId();
        const instant = this.instantRegistration;
        const referredBy = !this.legacyLink.enabled && input.ref?.trim()
            ? await this.resolveReferrer(input.ref.trim())
            : null;
        const agencyId = referredBy !== null ? await this.resolveAgency(referredBy) : null;
        const user = await this.prisma.user.create({
            data: {
                firstName: input.firstName.trim(),
                lastName: input.lastName.trim(),
                username: await this.allocateUsername(email),
                email,
                phone: phone ?? null,
                countryCode: input.countryCode?.toUpperCase() ?? null,
                timezone: (0, country_timezone_1.timezoneForCountry)(input.countryCode),
                password: passwordHash,
                status: instant ? client_1.UserStatus.active : client_1.UserStatus.draft,
                twoFactorEmail: !instant,
                roleId,
                referredBy,
                agencyId,
                ...(roleId ? { roles: { create: { roleId } } } : {}),
            },
            include: { role: true },
        });
        await this.cache.bumpVersion('admincount');
        if (agencyId !== null)
            await this.cache.bumpVersion('agency');
        await this.cache.bumpVersion('sellrules-private');
        if (referredBy !== null)
            await this.cache.del(referral_index_service_1.REFERRAL_INDEX_KEY);
        if (input.ref?.trim()) {
            await this.cache.set(this.pendingRefKey(user.id), input.ref.trim(), 2 * 3600);
        }
        await this.log(user.id, client_1.AuthEvent.register, meta, {
            registrationMode: instant ? 2 : 1,
        });
        if (!instant) {
            await this.otp.issue(email, client_1.OtpPurpose.email_verify, user.id);
        }
        const registrationToken = await this.tokens.signPurposeToken(user.id, REG_TOKEN_PURPOSE, '2h');
        if (instant)
            this.announceNewUser(user, 'signup');
        return {
            userId: user.id.toString(),
            email,
            registrationToken,
            nextStep: instant ? 'done' : 'additional_info',
            payload: instant ? await this.finalizeLogin(user, meta) : undefined,
        };
    }
    announceNewUser(user, via) {
        const label = via === 'google'
            ? 'Google sign-up'
            : via === 'legacy'
                ? 'V1 first login'
                : 'Signed up';
        void this.notifications.emit({
            type: 'user.registered',
            entityType: 'user',
            entityId: user.id,
            title: `New user · ${user.firstName} ${user.lastName}`.trim(),
            body: `${label} · @${user.username}`,
            data: {
                userId: user.id.toString(),
                username: user.username,
                via,
                countryCode: user.countryCode ?? null,
                role: user.role?.key ?? null,
            },
        });
        void this.signals.record('user', {
            entityId: user.id,
            label: `${user.firstName} ${user.lastName}`.trim() || user.username,
            origin: via,
        });
    }
    async saveAdditionalInfo(input) {
        const userId = await this.tokens.verifyPurposeToken(input.registrationToken, REG_TOKEN_PURPOSE);
        await this.prisma.userProfile.upsert({
            where: { userId },
            create: {
                userId,
                storeName: input.storeName ?? null,
                dropshippingExperience: input.dropshippingExperience ?? null,
                mainConcern: input.mainConcern ?? null,
            },
            update: {
                storeName: input.storeName ?? null,
                dropshippingExperience: input.dropshippingExperience ?? null,
                mainConcern: input.mainConcern ?? null,
            },
        });
    }
    async saveIdentity(input) {
        const userId = await this.tokens.verifyPurposeToken(input.registrationToken, REG_TOKEN_PURPOSE);
        const frontPath = await this.saveKycFile(userId, 'front', input.frontBase64);
        const backPath = input.backBase64
            ? await this.saveKycFile(userId, 'back', input.backBase64)
            : null;
        const selfiePath = input.selfieBase64
            ? await this.saveKycFile(userId, 'selfie', input.selfieBase64)
            : null;
        await this.prisma.userIdentity.create({
            data: { userId, type: input.type, frontPath, backPath, selfiePath },
        });
    }
    async resendEmailOtp(registrationToken) {
        const userId = await this.tokens.verifyPurposeToken(registrationToken, REG_TOKEN_PURPOSE);
        const user = await this.prisma.user.findUniqueOrThrow({
            where: { id: userId },
        });
        await this.otp.issue(user.email, client_1.OtpPurpose.email_verify, userId);
    }
    async verifyEmail(input, meta) {
        const userId = await this.tokens.verifyPurposeToken(input.registrationToken, REG_TOKEN_PURPOSE);
        const user = await this.prisma.user.findUniqueOrThrow({
            where: { id: userId },
            include: { role: true },
        });
        await this.otp.verify(user.email, client_1.OtpPurpose.email_verify, input.code);
        const verified = await this.prisma.user.update({
            where: { id: userId },
            data: { emailVerifiedAt: new Date(), status: client_1.UserStatus.active },
            include: { role: true },
        });
        await this.invalidateMe(userId);
        await this.log(userId, client_1.AuthEvent.otp_verified, meta);
        this.announceNewUser(verified, 'signup');
        return this.finalizeLogin(verified, meta);
    }
    async findByIdentifier(identifier) {
        const id = identifier.trim();
        return this.prisma.user.findFirst({
            where: {
                deletedAt: null,
                OR: [{ email: id.toLowerCase() }, { phone: id }],
            },
            include: { role: true },
        });
    }
    static LEGACY_ROLE_MAP = {
        1: 'super-admin',
    };
    async legacyRoleId(legacyRoleId) {
        const key = (legacyRoleId != null && AuthService_1.LEGACY_ROLE_MAP[legacyRoleId]) ||
            DEFAULT_USER_ROLE_KEY;
        const role = await this.prisma.role.findUnique({
            where: { key },
            select: { id: true },
        });
        return role?.id ?? null;
    }
    async upsertFromLegacy(legacy, existing) {
        if (existing)
            return existing;
        const roleId = await this.legacyRoleId(legacy.legacyRoleId);
        const created = await this.prisma.user.create({
            data: {
                firstName: legacy.firstName || 'Clickshare',
                lastName: legacy.lastName || 'User',
                username: await this.allocateUsername(legacy.email),
                email: legacy.email,
                phone: legacy.phone ?? null,
                timezone: country_timezone_1.DEFAULT_TIMEZONE,
                status: client_1.UserStatus.active,
                emailVerifiedAt: new Date(),
                twoFactorEmail: false,
                roleId,
                ...(roleId ? { roles: { create: { roleId } } } : {}),
            },
            include: { role: true },
        });
        await this.cache.bumpVersion('admincount');
        this.announceNewUser(created, 'legacy');
        return created;
    }
    async login(input, meta) {
        await this.throttle.hit('login:ip', meta.ip, 30, 300);
        await this.throttle.tooManyFailures('login', input.identifier, 10);
        let user = await this.findByIdentifier(input.identifier);
        if (user && user.password) {
            const ok = await argon2.verify(user.password, input.password);
            if (!ok) {
                await this.throttle.recordFailure('login', input.identifier, 900);
                await this.log(user.id, client_1.AuthEvent.login_failed, meta);
                throw new app_exception_1.AppException(error_codes_1.ErrorCode.INVALID_CREDENTIALS, 'Invalid email or password.');
            }
        }
        else {
            const legacy = await this.legacyLink.verifyLegacyCredentials(input.identifier, input.password);
            if (!legacy) {
                await this.throttle.recordFailure('login', input.identifier, 900);
                await this.log(user?.id ?? null, client_1.AuthEvent.login_failed, meta, {
                    identifier: input.identifier,
                });
                throw new app_exception_1.AppException(error_codes_1.ErrorCode.INVALID_CREDENTIALS, 'Invalid email or password.');
            }
            user = await this.upsertFromLegacy(legacy, user);
        }
        await this.throttle.clearFailures('login', input.identifier);
        if (user.status === client_1.UserStatus.suspended ||
            user.status === client_1.UserStatus.banned) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.ACCOUNT_DISABLED, 'This account is not allowed to sign in. Contact support.');
        }
        if (!user.active) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.ACCOUNT_DISABLED, 'Your account is disabled. Contact support.');
        }
        if (user.twoFactorEmail) {
            await this.otp.issue(user.email, client_1.OtpPurpose.login_2fa, user.id);
            await this.log(user.id, client_1.AuthEvent.otp_sent, meta);
            const challengeToken = await this.tokens.signPurposeToken(user.id, LOGIN_2FA_PURPOSE, '10m');
            return {
                status: 'OTP_REQUIRED',
                challengeToken,
                otpTarget: this.maskEmail(user.email),
            };
        }
        return {
            status: 'AUTHENTICATED',
            payload: await this.finalizeLogin(user, meta),
        };
    }
    async verifyLoginOtp(input, meta) {
        await this.throttle.hit('otp:ip', meta.ip, 30, 300);
        const userId = await this.tokens.verifyPurposeToken(input.challengeToken, LOGIN_2FA_PURPOSE);
        const user = await this.prisma.user.findUniqueOrThrow({
            where: { id: userId },
            include: { role: true },
        });
        await this.otp.verify(user.email, client_1.OtpPurpose.login_2fa, input.code);
        return {
            status: 'AUTHENTICATED',
            payload: await this.finalizeLogin(user, meta),
        };
    }
    async loginWithGoogle(input, meta) {
        await this.throttle.hit('google:ip', meta.ip, 30, 300);
        const profile = await this.google.verify(input.idToken);
        const email = profile.email.trim().toLowerCase();
        const link = await this.prisma.userOAuth.findUnique({
            where: {
                provider_providerUserId: {
                    provider: 'google',
                    providerUserId: profile.providerUserId,
                },
            },
            include: { user: { include: { role: true } } },
        });
        if (link)
            return this.finalizeLogin(link.user, meta);
        const byEmail = await this.prisma.user.findUnique({
            where: { email },
            include: { role: true },
        });
        if (byEmail) {
            await this.prisma.userOAuth.create({
                data: {
                    userId: byEmail.id,
                    provider: 'google',
                    providerUserId: profile.providerUserId,
                    email,
                },
            });
            return this.finalizeLogin(byEmail, meta);
        }
        const roleId = await this.defaultRoleId();
        const created = await this.prisma.user.create({
            data: {
                firstName: profile.firstName || 'YallahSell',
                lastName: profile.lastName || 'User',
                username: await this.allocateUsername(email),
                email,
                timezone: country_timezone_1.DEFAULT_TIMEZONE,
                emailVerifiedAt: new Date(),
                status: client_1.UserStatus.active,
                twoFactorEmail: true,
                roleId,
                ...(roleId ? { roles: { create: { roleId } } } : {}),
                oauthAccounts: {
                    create: {
                        provider: 'google',
                        providerUserId: profile.providerUserId,
                        email,
                    },
                },
            },
            include: { role: true },
        });
        await this.cache.bumpVersion('admincount');
        await this.log(created.id, client_1.AuthEvent.register, meta, { via: 'google' });
        this.announceNewUser(created, 'google');
        return this.finalizeLogin(created, meta);
    }
    async refresh(refreshToken, meta) {
        const issued = await this.tokens.rotate(refreshToken, meta);
        await this.log(null, client_1.AuthEvent.token_refresh, meta, {
            sessionId: issued.sessionId,
        });
        return {
            accessToken: issued.accessToken,
            refreshToken: issued.refreshToken,
            accessExpiresIn: issued.accessExpiresIn,
            refreshExpiresAt: issued.refreshExpiresAt,
        };
    }
    async logout(refreshToken, meta) {
        await this.tokens.revokeByRawToken(refreshToken);
        await this.log(null, client_1.AuthEvent.logout, meta);
    }
    async redeemAccessLink(rawToken, meta) {
        await this.throttle.hit('accesslink:ip', meta.ip, 20, 300);
        await this.cache.getDel((0, access_link_1.accessLinkRedisKey)(rawToken)).catch(() => null);
        const tokenHash = (0, access_link_1.hashAccessToken)(rawToken);
        const now = new Date();
        const consumed = await this.prisma.accessLink.updateMany({
            where: { tokenHash, consumedAt: null, expiresAt: { gt: now } },
            data: {
                consumedAt: now,
                consumedIp: meta.ip ?? null,
                consumedUa: meta.userAgent?.slice(0, 512) ?? null,
            },
        });
        if (consumed.count === 0) {
            throw app_exception_1.AppException.unauthenticated('This access link is invalid, already used, or expired.');
        }
        const link = await this.prisma.accessLink.findFirst({
            where: { tokenHash },
            select: { id: true, targetUserId: true, createdBy: true },
        });
        if (!link) {
            throw app_exception_1.AppException.unauthenticated('This access link is no longer valid.');
        }
        const user = await this.prisma.user.findFirst({
            where: { id: link.targetUserId, deletedAt: null },
            include: { role: true },
        });
        if (!user) {
            throw app_exception_1.AppException.notFound('That account no longer exists.');
        }
        if (!user.active ||
            user.status === 'suspended' ||
            user.status === 'banned') {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.ACCOUNT_DISABLED, 'That account is disabled. The access link cannot be used.');
        }
        const issued = await this.tokens.issueSession(user.id, user.roleId, meta);
        const actor = await this.prisma.user.findUnique({
            where: { id: link.createdBy },
            select: { firstName: true, lastName: true, username: true },
        });
        const actorName = actor
            ? `${actor.firstName} ${actor.lastName}`.trim() || `@${actor.username}`
            : `admin #${link.createdBy}`;
        await this.prisma.userSession.update({
            where: { id: issued.sessionId },
            data: { deviceLabel: `Access link · issued by ${actorName}` },
        });
        await this.prisma.accessLink.update({
            where: { id: link.id },
            data: { sessionId: issued.sessionId },
        });
        await this.log(user.id, client_1.AuthEvent.login, meta, {
            via: 'access_link',
            issuedBy: link.createdBy.toString(),
            linkId: link.id.toString(),
        });
        this.activity.record({
            action: 'user.access_link_used',
            entityType: 'user',
            entityId: user.id.toString(),
            entityLabel: user.email,
            summary: `${actorName} signed in as ${user.email} via an access link`,
            actorId: link.createdBy,
        });
        void this.notifications.emit({
            type: 'security.access_link',
            entityType: 'user',
            entityId: user.id,
            targets: [user.id],
            title: 'Support signed in to your account',
            body: meta.ip
                ? `A staff member used an access link (from ${meta.ip}). Not expected? Contact support.`
                : 'A staff member used an access link. Not expected? Contact support.',
            data: {
                ip: meta.ip ?? null,
                issuedBy: link.createdBy.toString(),
                at: now.toISOString(),
            },
        });
        void this.mail
            .sendAccessLinkUsed(user.email, actorName, meta.ip)
            .catch((e) => this.logger.error(`access-link email to ${user.email} failed: ${e instanceof Error ? e.message : String(e)}`));
        return {
            user: await this.mapUser(user),
            tokens: {
                accessToken: issued.accessToken,
                refreshToken: issued.refreshToken,
                accessExpiresIn: issued.accessExpiresIn,
                refreshExpiresAt: issued.refreshExpiresAt,
            },
        };
    }
    async logoutAll(userId, meta) {
        await this.tokens.revokeAllForUser(userId);
        await this.log(userId, client_1.AuthEvent.logout, meta, { scope: 'all' });
    }
    async requestPasswordReset(email, meta) {
        const normalized = email.trim().toLowerCase();
        await this.throttle.hit('pwreset:ip', meta.ip, 10, 3600);
        await this.throttle.hit('pwreset:email', normalized, 5, 3600);
        const user = await this.prisma.user.findUnique({
            where: { email: normalized },
        });
        if (!user ||
            user.deletedAt ||
            !user.active ||
            user.status === client_1.UserStatus.banned)
            return;
        await this.otp.issue(normalized, client_1.OtpPurpose.password_reset, user.id);
        await this.log(user.id, client_1.AuthEvent.otp_sent, meta, {
            purpose: 'password_reset',
        });
    }
    async verifyPasswordResetCode(email, code, meta) {
        await this.throttle.hit('pwverify:ip', meta.ip, 30, 300);
        const normalized = email.trim().toLowerCase();
        const user = await this.prisma.user.findUnique({
            where: { email: normalized },
        });
        if (!user ||
            user.deletedAt ||
            !user.active ||
            user.status === client_1.UserStatus.banned) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.OTP_INVALID, 'Incorrect code.');
        }
        await this.otp.verify(normalized, client_1.OtpPurpose.password_reset, code);
        const resetToken = await this.tokens.signPurposeToken(user.id, 'password_reset', '15m');
        await this.log(user.id, client_1.AuthEvent.otp_verified, meta, {
            purpose: 'password_reset',
        });
        return { resetToken };
    }
    async resetPassword(input, meta) {
        const userId = await this.tokens.verifyPurposeToken(input.resetToken, 'password_reset');
        await this.prisma.user.update({
            where: { id: userId },
            data: { password: await argon2.hash(input.newPassword) },
        });
        await this.invalidateMe(userId);
        await this.tokens.revokeAllForUser(userId);
        await this.log(userId, client_1.AuthEvent.password_changed, meta, {
            via: 'password_reset',
        });
    }
    async changeMyPassword(userId, oldPassword, newPassword, meta) {
        const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
        if (!user.password || !(await argon2.verify(user.password, oldPassword))) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.INVALID_CREDENTIALS, 'Current password is incorrect.');
        }
        await this.prisma.user.update({
            where: { id: userId },
            data: { password: await argon2.hash(newPassword) },
        });
        await this.invalidateMe(userId);
        await this.log(userId, client_1.AuthEvent.password_changed, meta, { via: 'self' });
    }
    async updateTimezone(userId, timezone, meta) {
        const supported = Intl.supportedValuesOf('timeZone');
        if (!supported.includes(timezone)) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.VALIDATION_ERROR, 'Invalid timezone.');
        }
        await this.prisma.user.update({
            where: { id: userId },
            data: { timezone },
        });
        await this.invalidateMe(userId);
    }
    async completeProfile(userId, input) {
        const countryCode = input.countryCode.trim().toUpperCase();
        const phone = (0, phone_guard_1.requireValidPhone)({
            raw: input.phone,
            dialCode: input.phoneDialCode,
            country: countryCode,
        });
        const taken = await this.prisma.user.findFirst({
            where: { phone, NOT: { id: userId } },
            select: { id: true },
        });
        if (taken) {
            throw app_exception_1.AppException.conflict('An account with this phone number already exists.', { field: 'phone' });
        }
        const legacy = await this.legacyLink.checkAvailability({ phone });
        if (legacy?.phoneTaken) {
            throw app_exception_1.AppException.conflict('An account with this phone number already exists.', { field: 'phone' });
        }
        await this.prisma.user.update({
            where: { id: userId },
            data: { countryCode, phone, timezone: (0, country_timezone_1.timezoneForCountry)(countryCode) },
        });
        await this.invalidateMe(userId);
    }
    async adminSetUserPassword(targetId, newPassword, actorId, meta) {
        await this.prisma.user.update({
            where: { id: targetId },
            data: { password: await argon2.hash(newPassword) },
        });
        await this.invalidateMe(targetId);
        await this.log(targetId, client_1.AuthEvent.password_changed, meta, {
            via: 'admin',
            actorId: String(actorId),
        });
    }
    async me(userId) {
        const key = await this.meKey(userId);
        const load = async () => {
            const user = await this.prisma.user.findUniqueOrThrow({
                where: { id: userId },
                include: { role: true },
            });
            return this.mapUser(user);
        };
        let cached = await this.cache.getOrLoad(key, AuthService_1.ME_TTL_SEC, load);
        if (typeof cached.username !== 'string') {
            cached = await load();
            await this.cache.set(key, cached, AuthService_1.ME_TTL_SEC);
        }
        return { ...cached, createdAt: new Date(cached.createdAt) };
    }
    async listSessions(userId) {
        const sessions = await this.prisma.userSession.findMany({
            where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
            orderBy: { lastUsedAt: 'desc' },
        });
        return sessions.map((s) => ({
            id: s.id,
            ip: s.ip ?? undefined,
            userAgent: s.userAgent ?? undefined,
            deviceLabel: s.deviceLabel ?? undefined,
            current: false,
            lastUsedAt: s.lastUsedAt,
            createdAt: s.createdAt,
            expiresAt: s.expiresAt,
        }));
    }
    async revokeSession(userId, sessionId) {
        const session = await this.prisma.userSession.findUnique({
            where: { id: sessionId },
        });
        if (!session || session.userId !== userId)
            throw app_exception_1.AppException.notFound('Session not found');
        await this.prisma.userSession.update({
            where: { id: sessionId },
            data: { revokedAt: new Date() },
        });
    }
};
exports.AuthService = AuthService;
exports.AuthService = AuthService = AuthService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        token_service_1.TokenService,
        otp_service_1.OtpService,
        authz_service_1.AuthzService,
        notifications_service_1.NotificationsService,
        signals_service_1.SignalsService,
        google_service_1.GoogleService,
        auth_throttle_service_1.AuthThrottleService,
        config_1.ConfigService,
        cache_service_1.CacheService,
        legacy_link_service_1.LegacyLinkService,
        mail_service_1.MailService,
        activity_service_1.ActivityService])
], AuthService);
//# sourceMappingURL=auth.service.js.map