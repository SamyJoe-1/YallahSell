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
var AdminUsersService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminUsersService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const authz_service_1 = require("../authz/authz.service");
const admin_count_service_1 = require("./admin.count.service");
const admin_read_cache_service_1 = require("./admin.read-cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const cache_service_1 = require("../cache/cache.service");
const admin_util_1 = require("./admin.util");
const search_query_1 = require("../common/search-query");
const MANAGER_ROLE_KEYS = ['moderation', 'admin', 'super-admin', 'developer'];
const ACCT_MGR_KEY = 'adm:acctmgr:all';
const ACCT_MGR_TTL = 86_400;
let AdminUsersService = class AdminUsersService {
    static { AdminUsersService_1 = this; }
    prisma;
    authz;
    counts;
    reads;
    cache;
    logger = new common_1.Logger(AdminUsersService_1.name);
    constructor(prisma, authz, counts, reads, cache) {
        this.prisma = prisma;
        this.authz = authz;
        this.counts = counts;
        this.reads = reads;
        this.cache = cache;
    }
    async accountManagerOptions() {
        return this.cache.getOrLoad(ACCT_MGR_KEY, ACCT_MGR_TTL, async () => {
            const rows = await this.prisma.user.findMany({
                where: {
                    deletedAt: null,
                    active: true,
                    roles: { some: { role: { key: { in: MANAGER_ROLE_KEYS } } } },
                },
                select: { id: true, firstName: true, lastName: true, username: true },
                orderBy: [{ firstName: 'asc' }, { username: 'asc' }],
                take: 500,
            });
            return rows.map((u) => ({
                id: String(u.id),
                label: `${u.firstName} ${u.lastName}`.trim() || u.username,
            }));
        });
    }
    async isAssignableAccountManager(id) {
        const options = await this.accountManagerOptions();
        return options.some((o) => o.id === id.toString());
    }
    async managerLabelMap(rows) {
        const wanted = new Set(rows.flatMap((r) => (r.accountManagerId ? [String(r.accountManagerId)] : [])));
        if (wanted.size === 0)
            return new Map();
        const map = new Map();
        for (const o of await this.accountManagerOptions()) {
            if (wanted.has(o.id))
                map.set(o.id, o.label);
        }
        const missing = [...wanted].filter((id) => !map.has(id));
        if (missing.length) {
            const extra = await this.prisma.user.findMany({
                where: { id: { in: missing.map((s) => BigInt(s)) } },
                select: { id: true, firstName: true, lastName: true, username: true },
            });
            for (const u of extra) {
                map.set(String(u.id), `${u.firstName} ${u.lastName}`.trim() || u.username);
            }
        }
        return map;
    }
    static SORTS = {
        createdAt: (dir) => ({ createdAt: dir }),
        name: (dir) => ({ firstName: dir }),
        contact: (dir) => ({ email: dir }),
        email: (dir) => ({ email: dir }),
        status: (dir) => ({ status: dir }),
        country: (dir) => ({ countryCode: dir }),
        id: (dir) => ({ id: dir }),
        roles: (dir) => ({ roles: { _count: dir } }),
        overrides: (dir) => ({ permissions: { _count: dir } }),
    };
    async list(args, viewerId) {
        const where = this.buildWhere(args);
        const canViewPii = await this.authz.hasAll(viewerId, ['users.viewPii']);
        return this.reads.read('users.list', {
            where,
            sort: args.sort,
            dir: args.dir,
            page: args.page,
            perPage: args.perPage,
        }, canViewPii ? ['pii'] : [], async () => {
            const total = await this.counts.count('users', where, () => this.prisma.user.count({ where }));
            const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
            const rows = await this.prisma.user.findMany({
                where,
                orderBy: (0, admin_util_1.orderBy)(AdminUsersService_1.SORTS, args.sort, args.dir, 'createdAt'),
                skip,
                take,
                select: AdminUsersService_1.ROW_SELECT,
            });
            const managers = await this.managerLabelMap(rows);
            return {
                rows: rows.map((u) => this.toRow(u, canViewPii, managers)),
                pageInfo: info,
            };
        });
    }
    async one(id, viewerId) {
        const canViewPii = await this.authz.hasAll(viewerId, ['users.viewPii']);
        return this.reads.read('users.one', { id }, canViewPii ? ['pii'] : [], async () => {
            const user = await this.prisma.user.findFirst({
                where: { id, deletedAt: null },
                select: AdminUsersService_1.ROW_SELECT,
            });
            if (!user)
                throw app_exception_1.AppException.notFound('That user does not exist.');
            const managers = await this.managerLabelMap([user]);
            return this.toRow(user, canViewPii, managers);
        });
    }
    static ROW_SELECT = {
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
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        twoFactorEmail: true,
        createdAt: true,
        updatedAt: true,
        roleId: true,
        accountManagerId: true,
        profile: { select: { storeName: true } },
        roles: {
            select: {
                roleId: true,
                role: { select: { id: true, key: true, name: true, scope: true } },
            },
        },
        _count: { select: { permissions: true } },
    };
    toRow(u, canViewPii, managers) {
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
            firstName: canViewPii ? u.firstName : undefined,
            lastName: canViewPii ? u.lastName : undefined,
            email: canViewPii ? u.email : undefined,
            phone: canViewPii ? (u.phone ?? undefined) : undefined,
            avatar: u.avatar ?? undefined,
            countryCode: u.countryCode ?? undefined,
            status: u.status,
            active: u.active,
            emailVerified: u.emailVerifiedAt !== null,
            phoneVerified: u.phoneVerifiedAt !== null,
            twoFactorEmail: u.twoFactorEmail,
            roles: roles.map((r) => ({
                id: String(r.role.id),
                key: r.role.key,
                name: r.role.name,
                scope: r.role.scope,
            })),
            overrideCount: u._count.permissions,
            storeName: u.profile?.storeName ?? undefined,
            accountManagerId: u.accountManagerId ? String(u.accountManagerId) : undefined,
            accountManagerLabel: u.accountManagerId
                ? (managers?.get(String(u.accountManagerId)) ?? undefined)
                : undefined,
            createdAt: u.createdAt.toISOString(),
            updatedAt: u.updatedAt.toISOString(),
        };
    }
    async permissionOverrides(userId) {
        return this.reads.read('users.permissionOverrides', { userId }, [], async () => {
            const rows = await this.prisma.userPermission.findMany({
                where: { userId, effect: 'allow', permission: { deletedAt: null } },
                select: { permissionId: true },
            });
            return rows.map((r) => String(r.permissionId));
        });
    }
    static bulkIdList(raw) {
        const q = (raw ?? '').trim();
        if (!q)
            return null;
        const tokens = [...new Set(q.split(/[\s,;]+/).filter(Boolean))];
        if (tokens.length < 2)
            return null;
        if (!tokens.every((t) => /^[1-9]\d{0,17}$/.test(t)))
            return null;
        return tokens.map((t) => BigInt(t));
    }
    buildWhere(args) {
        const w = (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo);
        const where = {
            deletedAt: null,
        };
        const picked = (0, admin_util_1.numericIds)(args.ids);
        if (picked)
            where.id = { in: picked.map((n) => BigInt(n)) };
        const bulkIds = AdminUsersService_1.bulkIdList(args.search);
        if (!picked && !bulkIds && (w.gte || w.lt)) {
            where.createdAt = { ...(w.gte && { gte: w.gte }), ...(w.lt && { lt: w.lt }) };
        }
        const found = bulkIds
            ? { OR: [{ id: { in: bulkIds } }] }
            : (0, search_query_1.searchWhere)(args.search, (q) => [
                { username: { contains: q } },
                { firstName: { contains: q } },
                { lastName: { contains: q } },
                { email: { contains: q } },
                { phone: { contains: q } },
            ], (id) => ({ id }));
        const digits = (args.search ?? '').trim();
        if (!bulkIds && found && 'OR' in found && /^\d{4,18}$/.test(digits)) {
            found.OR.push({ phone: { contains: digits } });
        }
        if (found) {
            where.AND = [
                ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
                ...('AND' in found ? found.AND : [found]),
            ];
        }
        if (args.roleKeys?.length) {
            where.roles = { some: { role: { key: { in: args.roleKeys } } } };
        }
        if (args.status)
            where.status = args.status;
        if (args.active !== undefined)
            where.active = args.active;
        if (args.referredBy)
            where.referredBy = BigInt(args.referredBy);
        if (args.agencyId)
            where.agencyId = BigInt(args.agencyId);
        if (args.accountManagerId)
            where.accountManagerId = BigInt(args.accountManagerId);
        if (args.countryCode)
            where.countryCode = args.countryCode.toUpperCase();
        if (args.verified !== undefined) {
            where.emailVerifiedAt = args.verified ? { not: null } : null;
        }
        return where;
    }
};
exports.AdminUsersService = AdminUsersService;
exports.AdminUsersService = AdminUsersService = AdminUsersService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        authz_service_1.AuthzService,
        admin_count_service_1.AdminCountService,
        admin_read_cache_service_1.AdminReadCacheService,
        cache_service_1.CacheService])
], AdminUsersService);
//# sourceMappingURL=admin.users.service.js.map