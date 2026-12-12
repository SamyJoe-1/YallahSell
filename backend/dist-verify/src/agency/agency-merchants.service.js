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
var AgencyMerchantsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgencyMerchantsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
const country_timezone_1 = require("../common/datetime/country-timezone");
const search_query_1 = require("../common/search-query");
const public_urls_1 = require("../common/public-urls");
const admin_read_cache_service_1 = require("../admin/admin.read-cache.service");
const admin_crud_service_1 = require("../admin/admin.crud.service");
const admin_util_1 = require("../admin/admin.util");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const DEFAULT_COUNTRY = 'EG';
const ROW_SELECT = {
    id: true,
    username: true,
    firstName: true,
    lastName: true,
    email: true,
    phone: true,
    avatar: true,
    countryCode: true,
    status: true,
    active: true,
    createdAt: true,
    roleId: true,
    roles: { select: { roleId: true, role: { select: { key: true, name: true } } } },
};
let AgencyMerchantsService = class AgencyMerchantsService {
    static { AgencyMerchantsService_1 = this; }
    prisma;
    cache;
    reads;
    crud;
    activity;
    scope;
    static SORTS = {
        createdAt: (dir) => ({ createdAt: dir }),
        id: (dir) => ({ id: dir }),
        name: (dir) => ({ firstName: dir }),
        email: (dir) => ({ email: dir }),
        status: (dir) => ({ status: dir }),
    };
    constructor(prisma, cache, reads, crud, activity, scope) {
        this.prisma = prisma;
        this.cache = cache;
        this.reads = reads;
        this.crud = crud;
        this.activity = activity;
        this.scope = scope;
    }
    memberWhere(agencyId) {
        return {
            agencyId,
            deletedAt: null,
            roles: { some: { role: { key: 'merchant' } } },
        };
    }
    async list(args, agencyId) {
        const where = this.buildWhere(args, agencyId);
        return this.reads.read('agency.merchants.list', { agencyId: String(agencyId), where, sort: args.sort, dir: args.dir, page: args.page, perPage: args.perPage }, [], async () => {
            const total = await this.prisma.user.count({ where });
            const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
            const rows = await this.prisma.user.findMany({
                where,
                orderBy: (0, admin_util_1.orderBy)(AgencyMerchantsService_1.SORTS, args.sort, args.dir, 'createdAt'),
                skip,
                take,
                select: ROW_SELECT,
            });
            return { rows: rows.map((u) => this.toRow(u)), pageInfo: info };
        });
    }
    async one(id, agencyId) {
        return this.reads.read('agency.merchants.one', { agencyId: String(agencyId), id: String(id) }, [], async () => {
            const u = await this.prisma.user.findFirst({
                where: { id, ...this.memberWhere(agencyId) },
                select: ROW_SELECT,
            });
            if (!u)
                throw app_exception_1.AppException.notFound('That account does not exist.');
            return this.toRow(u);
        });
    }
    async create(input, agencyId) {
        const email = input.email.trim().toLowerCase();
        const clash = await this.prisma.user.findFirst({ where: { email }, select: { id: true } });
        if (clash)
            throw app_exception_1.AppException.conflict(`${email} is already registered.`);
        const role = await this.prisma.role.findUnique({ where: { key: 'merchant' }, select: { id: true } });
        if (!role)
            throw new Error('Role "merchant" is missing — run the role seed.');
        const username = input.username?.trim()
            ? this.crud.normalizeUsername(input.username)
            : await this.crud.deriveUsername(email);
        const countryCode = input.countryCode ?? DEFAULT_COUNTRY;
        const argon2 = await import('argon2');
        const password = await argon2.hash(input.password);
        let userId;
        try {
            userId = await this.crud.withUniqueHandle(username, () => this.prisma.$transaction(async (tx) => {
                let lock = await tx.$queryRaw `SELECT active FROM agencies WHERE user_id = ${agencyId} FOR UPDATE`;
                if (lock.length === 0) {
                    const holds = await tx.userRole.count({ where: { userId: agencyId, role: { key: 'agency' } } });
                    if (holds > 0) {
                        await tx.agency.create({ data: { userId: agencyId, active: true, createdBy: agencyId } });
                        lock = await tx.$queryRaw `SELECT active FROM agencies WHERE user_id = ${agencyId} FOR UPDATE`;
                    }
                }
                if (lock.length === 0 || !lock[0].active) {
                    throw app_exception_1.AppException.forbidden('Your agency is not active.');
                }
                const count = await tx.user.count({ where: { agencyId, deletedAt: null } });
                if (count >= merchant_scope_service_1.AGENCY_MAX_MEMBERS) {
                    throw app_exception_1.AppException.validation(`An agency can have at most ${merchant_scope_service_1.AGENCY_MAX_MEMBERS} merchants.`);
                }
                const u = await tx.user.create({
                    data: {
                        firstName: input.firstName,
                        lastName: input.lastName,
                        username,
                        email,
                        phone: input.phone ?? null,
                        countryCode,
                        password,
                        status: 'active',
                        emailVerifiedAt: new Date(),
                        roleId: role.id,
                        timezone: (0, country_timezone_1.timezoneForCountry)(countryCode),
                        agencyId,
                        referredBy: agencyId,
                    },
                    select: { id: true },
                });
                await tx.userRole.create({ data: { userId: u.id, roleId: role.id } });
                return u.id;
            }));
        }
        catch (e) {
            if (e instanceof client_1.Prisma.PrismaClientKnownRequestError &&
                e.code === 'P2002' &&
                String(e.meta?.target ?? '').includes('email')) {
                throw app_exception_1.AppException.conflict(`${email} is already registered.`);
            }
            throw e;
        }
        await this.afterWrite(userId);
        await this.activity.recordCritical({
            action: 'user.created',
            entityType: 'user',
            entityId: String(userId),
            entityLabel: email,
            summary: `Agency #${agencyId} created merchant ${email}`,
            actorId: agencyId,
            diff: { role: [null, 'merchant'], agency: [null, String(agencyId)] },
        });
        return String(userId);
    }
    async update(input, agencyId) {
        const target = await this.assertTarget(input.id, agencyId);
        const username = input.username?.trim()
            ? this.crud.normalizeUsername(input.username)
            : target.username;
        const data = {
            firstName: input.firstName,
            lastName: input.lastName,
            username,
            phone: input.phone ?? null,
            countryCode: input.countryCode ?? target.countryCode,
        };
        await this.crud.withUniqueHandle(username, () => this.prisma.user.update({ where: { id: target.id }, data, select: { id: true } }));
        await this.afterWrite(target.id, true);
        this.activity.record({
            action: 'user.updated',
            entityType: 'user',
            entityId: String(target.id),
            entityLabel: target.email,
            summary: `Agency #${agencyId} updated merchant ${target.email}`,
            actorId: agencyId,
            diff: {
                firstName: [target.firstName, data.firstName],
                lastName: [target.lastName, data.lastName],
                username: [target.username, data.username],
                phone: [target.phone, data.phone],
                countryCode: [target.countryCode, data.countryCode],
            },
        });
        return String(target.id);
    }
    async setActive(id, active, agencyId) {
        const target = await this.assertTarget(id, agencyId);
        const ok = await this.crud.setUserActive(String(target.id), active, agencyId);
        await this.afterWrite(target.id, true);
        return ok;
    }
    async assertTarget(rawId, agencyId) {
        const gone = app_exception_1.AppException.notFound('That account does not exist.');
        if (!/^[1-9]\d{0,17}$/.test(rawId))
            throw gone;
        const target = await this.prisma.user.findFirst({
            where: { id: BigInt(rawId), ...this.memberWhere(agencyId) },
            select: {
                id: true,
                firstName: true,
                lastName: true,
                username: true,
                email: true,
                phone: true,
                countryCode: true,
            },
        });
        if (!target)
            throw gone;
        return target;
    }
    async afterWrite(userId, snapshots = false) {
        if (snapshots) {
            const v = await this.cache.version('authz');
            await this.cache.del(`auth:v${v}:me:u${userId}`, `auth:v${v}:profile:u${userId}`, `user:label:${userId}`, `user:uname:${userId}`);
        }
        await this.cache.bumpVersion('admincount');
        await this.scope.bump();
    }
    buildWhere(args, agencyId) {
        const where = { ...this.memberWhere(agencyId) };
        const w = (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo);
        if (w.gte || w.lt) {
            where.createdAt = { ...(w.gte && { gte: w.gte }), ...(w.lt && { lt: w.lt }) };
        }
        const found = (0, search_query_1.searchWhere)(args.search, (q) => [
            { username: { contains: q } },
            { firstName: { contains: q } },
            { lastName: { contains: q } },
            { email: { contains: q } },
            { phone: { contains: q } },
        ], (id) => ({ id }));
        if (found)
            where.AND = 'AND' in found ? found.AND : [found];
        if (args.active !== undefined)
            where.active = args.active;
        return where;
    }
    toRow(u) {
        const primary = u.roles.find((r) => r.roleId === u.roleId) ?? u.roles[0];
        return {
            id: String(u.id),
            username: u.username,
            firstName: u.firstName,
            lastName: u.lastName,
            email: u.email,
            phone: u.phone ?? undefined,
            avatar: (0, public_urls_1.absoluteMediaUrl)(u.avatar) ?? undefined,
            countryCode: u.countryCode ?? undefined,
            accountRoleKey: primary?.role.key,
            accountRoleName: primary?.role.name,
            status: u.status,
            active: u.active,
            createdAt: u.createdAt.toISOString(),
            isSelf: false,
        };
    }
};
exports.AgencyMerchantsService = AgencyMerchantsService;
exports.AgencyMerchantsService = AgencyMerchantsService = AgencyMerchantsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        admin_read_cache_service_1.AdminReadCacheService,
        admin_crud_service_1.AdminCrudService,
        activity_service_1.ActivityService,
        merchant_scope_service_1.MerchantScopeService])
], AgencyMerchantsService);
//# sourceMappingURL=agency-merchants.service.js.map