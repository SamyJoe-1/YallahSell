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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var MediaResolver_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MediaResolver = exports.UploadedMediaModel = exports.UploadInvoiceProofInput = exports.UploadAgencyLogoInput = exports.UploadBannerInput = exports.UploadAvatarInput = exports.UploadMediaInput = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const class_validator_1 = require("class-validator");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const app_exception_1 = require("../common/errors/app.exception");
const authz_service_1 = require("../authz/authz.service");
const activity_service_1 = require("../activity/activity.service");
const cache_service_1 = require("../cache/cache.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const MIME_EXT = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'application/pdf': 'pdf',
};
const MAGIC = {
    'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8,
    'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
    'image/gif': (b) => b.subarray(0, 3).toString('ascii') === 'GIF',
    'image/webp': (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' &&
        b.subarray(8, 12).toString('ascii') === 'WEBP',
    'image/svg+xml': () => true,
    'video/mp4': (b) => b.subarray(4, 8).toString('ascii') === 'ftyp',
    'video/webm': (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf,
    'application/pdf': (b) => b.subarray(0, 5).toString('ascii') === '%PDF-',
};
const MAX_BYTES = 8 * 1024 * 1024;
const FOLDERS = [
    'products',
    'categories',
    'collections',
    'banners',
    'countries',
    'misc',
    'blog',
    'landing',
];
const AVATAR_FOLDER = 'avatars';
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const BANNER_FOLDER = 'user-banners';
const BANNER_MAX_BYTES = 4 * 1024 * 1024;
const BANNER_TYPES = AVATAR_TYPES;
const INVOICE_PROOF_FOLDER = 'invoice-proofs';
const INVOICE_PROOF_MAX_BYTES = 8 * 1024 * 1024;
const INVOICE_PROOF_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
];
let UploadMediaInput = class UploadMediaInput {
    filename;
    contentType;
    data;
    folder;
};
exports.UploadMediaInput = UploadMediaInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], UploadMediaInput.prototype, "filename", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(Object.keys(MIME_EXT)),
    __metadata("design:type", String)
], UploadMediaInput.prototype, "contentType", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UploadMediaInput.prototype, "data", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(FOLDERS),
    __metadata("design:type", String)
], UploadMediaInput.prototype, "folder", void 0);
exports.UploadMediaInput = UploadMediaInput = __decorate([
    (0, graphql_1.InputType)()
], UploadMediaInput);
let UploadAvatarInput = class UploadAvatarInput {
    filename;
    contentType;
    data;
};
exports.UploadAvatarInput = UploadAvatarInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], UploadAvatarInput.prototype, "filename", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(AVATAR_TYPES),
    __metadata("design:type", String)
], UploadAvatarInput.prototype, "contentType", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UploadAvatarInput.prototype, "data", void 0);
exports.UploadAvatarInput = UploadAvatarInput = __decorate([
    (0, graphql_1.InputType)()
], UploadAvatarInput);
let UploadBannerInput = class UploadBannerInput {
    filename;
    contentType;
    data;
};
exports.UploadBannerInput = UploadBannerInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], UploadBannerInput.prototype, "filename", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(BANNER_TYPES),
    __metadata("design:type", String)
], UploadBannerInput.prototype, "contentType", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UploadBannerInput.prototype, "data", void 0);
exports.UploadBannerInput = UploadBannerInput = __decorate([
    (0, graphql_1.InputType)()
], UploadBannerInput);
const AGENCY_LOGO_FOLDER = 'agency-logos';
const AGENCY_LOGO_MAX_BYTES = 2 * 1024 * 1024;
let UploadAgencyLogoInput = class UploadAgencyLogoInput {
    filename;
    contentType;
    data;
};
exports.UploadAgencyLogoInput = UploadAgencyLogoInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], UploadAgencyLogoInput.prototype, "filename", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(AVATAR_TYPES),
    __metadata("design:type", String)
], UploadAgencyLogoInput.prototype, "contentType", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UploadAgencyLogoInput.prototype, "data", void 0);
exports.UploadAgencyLogoInput = UploadAgencyLogoInput = __decorate([
    (0, graphql_1.InputType)()
], UploadAgencyLogoInput);
let UploadInvoiceProofInput = class UploadInvoiceProofInput {
    filename;
    contentType;
    data;
};
exports.UploadInvoiceProofInput = UploadInvoiceProofInput;
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(255),
    __metadata("design:type", String)
], UploadInvoiceProofInput.prototype, "filename", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsIn)(INVOICE_PROOF_TYPES),
    __metadata("design:type", String)
], UploadInvoiceProofInput.prototype, "contentType", void 0);
__decorate([
    (0, graphql_1.Field)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UploadInvoiceProofInput.prototype, "data", void 0);
exports.UploadInvoiceProofInput = UploadInvoiceProofInput = __decorate([
    (0, graphql_1.InputType)()
], UploadInvoiceProofInput);
let UploadedMediaModel = class UploadedMediaModel {
    url;
    bytes;
};
exports.UploadedMediaModel = UploadedMediaModel;
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", String)
], UploadedMediaModel.prototype, "url", void 0);
__decorate([
    (0, graphql_1.Field)(),
    __metadata("design:type", Number)
], UploadedMediaModel.prototype, "bytes", void 0);
exports.UploadedMediaModel = UploadedMediaModel = __decorate([
    (0, graphql_1.ObjectType)()
], UploadedMediaModel);
let MediaResolver = class MediaResolver {
    static { MediaResolver_1 = this; }
    activity;
    authz;
    cache;
    db;
    static logger = new common_1.Logger(MediaResolver_1.name);
    static UPLOADS_PER_HOUR = 120;
    constructor(activity, authz, cache, db) {
        this.activity = activity;
        this.authz = authz;
        this.cache = cache;
        this.db = db;
    }
    static mb(name, fallback) {
        const n = Number(process.env[name]);
        return Number.isFinite(n) && n > 0 ? n : fallback;
    }
    async reserve(me, bytes, dir) {
        const hour = Math.floor(Date.now() / 3_600_000);
        const n = await this.cache.incrWindow(`rl:media:${me.id}:${hour}`, 3600);
        if (n > MediaResolver_1.UPLOADS_PER_HOUR) {
            throw app_exception_1.AppException.validation('You have uploaded a lot of files in the last hour. Please wait a little.');
        }
        try {
            const fs = await (0, promises_1.statfs)(dir);
            const free = Number(fs.bavail) * Number(fs.bsize);
            if (free - bytes <
                MediaResolver_1.mb('MEDIA_MIN_FREE_MB', 2048) * 1024 * 1024) {
                MediaResolver_1.logger.error(`UPLOAD REFUSED — disk floor reached (${Math.round(free / 1048576)}MB free)`);
                throw app_exception_1.AppException.validation('Uploads are paused for maintenance. Please try again later.');
            }
        }
        catch (e) {
            if (e instanceof app_exception_1.AppException)
                throw e;
            MediaResolver_1.logger.warn(`statfs ${dir} failed: ${e.message}`);
        }
        if (await this.authz.hasAny(me.id, [
            'products.manage',
            'landing-pages.viewAll',
        ])) {
            return () => Promise.resolve();
        }
        const cap = BigInt(Math.round(MediaResolver_1.mb('MEDIA_QUOTA_MB', 1024) * 1024 * 1024));
        const size = BigInt(bytes);
        const uid = BigInt(me.id);
        await this.db
            .$executeRaw `INSERT IGNORE INTO media_usage (user_id, bytes, files) VALUES (${uid}, 0, 0)`;
        const ok = await this.db.$executeRaw `
      UPDATE media_usage SET bytes = bytes + ${size}, files = files + 1
      WHERE user_id = ${uid} AND bytes + ${size} <= ${cap}`;
        if (!ok) {
            throw app_exception_1.AppException.validation(`You have reached your storage limit (${Math.round(Number(cap) / 1048576)}MB). Remove unused images or contact support.`);
        }
        return async () => {
            await this.db.$executeRaw `
        UPDATE media_usage SET bytes = GREATEST(CAST(bytes AS SIGNED) - ${size}, 0), files = GREATEST(CAST(files AS SIGNED) - 1, 0)
        WHERE user_id = ${uid}`.catch(() => undefined);
        };
    }
    async uploadMedia(input, me) {
        if (input.folder === 'landing') {
            const ok = await this.authz.hasAny(me.id, ['landing-pages.manage']);
            if (!ok)
                throw app_exception_1.AppException.forbidden();
            return this.store(input, 'landing', MAX_BYTES, me);
        }
        const canManage = await this.authz.hasAny(me.id, ['products.manage']);
        const isBlogEditor = !canManage &&
            (await this.authz.hasAny(me.id, [
                'blog.posts.manage',
                'blog.ads.manage',
            ]));
        const isMerchant = !canManage &&
            !isBlogEditor &&
            (await this.authz.hasAny(me.id, ['products.request']));
        if (!canManage && !isMerchant && !isBlogEditor)
            throw app_exception_1.AppException.forbidden();
        const folder = isBlogEditor
            ? 'blog'
            : isMerchant
                ? 'products'
                : input.folder;
        return this.store(input, folder, MAX_BYTES, me);
    }
    uploadAvatar(input, me) {
        return this.store(input, AVATAR_FOLDER, AVATAR_MAX_BYTES, me);
    }
    uploadBanner(input, me) {
        return this.store(input, BANNER_FOLDER, BANNER_MAX_BYTES, me);
    }
    async uploadAgencyLogo(input, me) {
        const ok = await this.authz.hasAny(me.id, ['agencies.manage']);
        if (!ok)
            throw app_exception_1.AppException.forbidden();
        return this.store(input, AGENCY_LOGO_FOLDER, AGENCY_LOGO_MAX_BYTES, me);
    }
    async uploadInvoiceProof(input, me) {
        const ok = await this.authz.hasAny(me.id, [
            'wallet.invoices.settle',
            'wallet.view',
        ]);
        if (!ok)
            throw app_exception_1.AppException.forbidden();
        return this.store(input, INVOICE_PROOF_FOLDER, INVOICE_PROOF_MAX_BYTES, me);
    }
    async store(input, folder, maxBytes, me) {
        const limitMb = Math.round(maxBytes / 1024 / 1024);
        if (input.data.length > maxBytes * 1.4) {
            throw app_exception_1.AppException.validation(`File is too large (${limitMb}MB maximum).`);
        }
        const buf = Buffer.from(input.data, 'base64');
        if (buf.length === 0)
            throw app_exception_1.AppException.validation('File is empty.');
        if (buf.length > maxBytes) {
            throw app_exception_1.AppException.validation(`File is too large (${limitMb}MB maximum).`);
        }
        const check = MAGIC[input.contentType];
        if (!check || !check(buf)) {
            throw app_exception_1.AppException.validation(`This file is not a valid ${input.contentType}.`);
        }
        if (input.contentType === 'image/svg+xml') {
            const text = buf.toString('utf8').toLowerCase();
            if (/<script|on\w+\s*=|javascript:|<foreignobject|<!entity|<!doctype|&#|data:|<iframe|<embed|<object/.test(text)) {
                throw app_exception_1.AppException.validation('SVG files containing scripts are rejected.');
            }
        }
        const ext = MIME_EXT[input.contentType];
        const name = `${(0, node_crypto_1.randomUUID)()}.${ext}`;
        const dir = node_path_1.default.join(process.cwd(), 'storage', 'uploads', folder);
        await (0, promises_1.mkdir)(dir, { recursive: true });
        const undo = await this.reserve(me, buf.length, dir);
        try {
            await (0, promises_1.writeFile)(node_path_1.default.join(dir, name), buf);
        }
        catch (e) {
            await undo();
            throw e;
        }
        const url = `/uploads/${folder}/${name}`;
        this.activity.record({
            action: 'media.created',
            entityType: 'media',
            entityId: name,
            entityLabel: input.filename.slice(0, 255),
            summary: `Uploaded ${input.filename} (${Math.round(buf.length / 1024)}KB)`,
            actorId: me.id,
            diff: { sha256: [null, (0, node_crypto_1.createHash)('sha256').update(buf).digest('hex')] },
        });
        MediaResolver_1.logger.log(`uploaded ${url} (${buf.length} bytes) by user ${me.id}`);
        return { url, bytes: buf.length };
    }
};
exports.MediaResolver = MediaResolver;
__decorate([
    (0, graphql_1.Mutation)(() => UploadedMediaModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [UploadMediaInput, Object]),
    __metadata("design:returntype", Promise)
], MediaResolver.prototype, "uploadMedia", null);
__decorate([
    (0, graphql_1.Mutation)(() => UploadedMediaModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [UploadAvatarInput, Object]),
    __metadata("design:returntype", Promise)
], MediaResolver.prototype, "uploadAvatar", null);
__decorate([
    (0, graphql_1.Mutation)(() => UploadedMediaModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [UploadBannerInput, Object]),
    __metadata("design:returntype", Promise)
], MediaResolver.prototype, "uploadBanner", null);
__decorate([
    (0, graphql_1.Mutation)(() => UploadedMediaModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [UploadAgencyLogoInput, Object]),
    __metadata("design:returntype", Promise)
], MediaResolver.prototype, "uploadAgencyLogo", null);
__decorate([
    (0, graphql_1.Mutation)(() => UploadedMediaModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [UploadInvoiceProofInput, Object]),
    __metadata("design:returntype", Promise)
], MediaResolver.prototype, "uploadInvoiceProof", null);
exports.MediaResolver = MediaResolver = MediaResolver_1 = __decorate([
    (0, common_1.Injectable)(),
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [activity_service_1.ActivityService,
        authz_service_1.AuthzService,
        cache_service_1.CacheService,
        catalog_prisma_service_1.CatalogPrismaService])
], MediaResolver);
//# sourceMappingURL=media.resolver.js.map