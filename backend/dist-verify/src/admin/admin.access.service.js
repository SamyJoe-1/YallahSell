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
var AdminAccessService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminAccessService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const admin_util_1 = require("./admin.util");
const search_query_1 = require("../common/search-query");
const admin_count_service_1 = require("./admin.count.service");
const admin_read_cache_service_1 = require("./admin.read-cache.service");
const app_exception_1 = require("../common/errors/app.exception");
let AdminAccessService = class AdminAccessService {
    static { AdminAccessService_1 = this; }
    prisma;
    counts;
    reads;
    constructor(prisma, counts, reads) {
        this.prisma = prisma;
        this.counts = counts;
        this.reads = reads;
    }
    static ROLE_SORTS = {
        createdAt: (dir) => ({ createdAt: dir }),
        name: (dir) => ({ name: dir }),
        key: (dir) => ({ key: dir }),
        scope: (dir) => ({ scope: dir }),
        users: (dir) => ({ members: { _count: dir } }),
        permissions: (dir) => ({ permissions: { _count: dir } }),
        system: (dir) => ({ isSystem: dir }),
    };
    async roles(args) {
        return this.reads.read('roles.list', {
            args,
            window: (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo),
        }, [], () => this.loadRoles(args));
    }
    async loadRoles(args) {
        const w = (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo);
        const where = { deletedAt: null };
        if (w.gte || w.lt) {
            where.createdAt = { ...(w.gte && { gte: w.gte }), ...(w.lt && { lt: w.lt }) };
        }
        Object.assign(where, (0, search_query_1.searchWhere)(args.search, (q) => [
            { name: { contains: q } },
            { key: { contains: q } },
            { description: { contains: q } },
        ], (id) => ({ id })));
        if (args.scope)
            where.scope = args.scope;
        const total = await this.counts.count('roles', where, () => this.prisma.role.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.prisma.role.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminAccessService_1.ROLE_SORTS, args.sort, args.dir, 'createdAt'),
            skip,
            take,
            select: {
                id: true,
                key: true,
                name: true,
                scope: true,
                description: true,
                isSystem: true,
                createdAt: true,
                _count: { select: { members: true, permissions: true } },
            },
        });
        const roleIds = rows.map((r) => r.id);
        const links = roleIds.length
            ? await this.prisma.rolePermission.findMany({
                where: { roleId: { in: roleIds } },
                select: {
                    roleId: true,
                    permissionId: true,
                    permission: { select: { group: true } },
                },
                distinct: ['roleId', 'permissionId'],
            })
            : [];
        const groupsByRole = new Map();
        const idsByRole = new Map();
        for (const l of links) {
            const k = String(l.roleId);
            const s = groupsByRole.get(k) ?? new Set();
            s.add(l.permission.group);
            groupsByRole.set(k, s);
            const ids = idsByRole.get(k) ?? [];
            ids.push(String(l.permissionId));
            idsByRole.set(k, ids);
        }
        return {
            rows: rows.map((r) => ({
                id: String(r.id),
                key: r.key,
                name: r.name,
                scope: r.scope,
                description: r.description ?? undefined,
                isSystem: r.isSystem,
                userCount: r._count.members,
                permissionCount: r._count.permissions,
                permissionGroups: [...(groupsByRole.get(String(r.id)) ?? [])].sort(),
                permissionIds: idsByRole.get(String(r.id)) ?? [],
                createdAt: r.createdAt.toISOString(),
            })),
            pageInfo: info,
        };
    }
    async role(id) {
        return this.reads.read('roles.one', { id }, [], async () => {
            const r = await this.prisma.role.findFirst({
                where: { id, deletedAt: null },
                select: {
                    id: true,
                    key: true,
                    name: true,
                    scope: true,
                    description: true,
                    isSystem: true,
                    createdAt: true,
                    _count: { select: { members: true, permissions: true } },
                    permissions: {
                        where: { permission: { deletedAt: null } },
                        select: { permissionId: true, permission: { select: { group: true } } },
                    },
                },
            });
            if (!r)
                throw app_exception_1.AppException.notFound('That role does not exist.');
            return {
                id: String(r.id),
                key: r.key,
                name: r.name,
                scope: r.scope,
                description: r.description ?? undefined,
                isSystem: r.isSystem,
                userCount: r._count.members,
                permissionCount: r._count.permissions,
                permissionGroups: [...new Set(r.permissions.map((p) => p.permission.group))].sort(),
                permissionIds: r.permissions.map((p) => String(p.permissionId)),
                createdAt: r.createdAt.toISOString(),
            };
        });
    }
    static PERM_SORTS = {
        createdAt: (dir) => ({ createdAt: dir }),
        key: (dir) => ({ key: dir }),
        group: (dir) => ({ group: dir }),
        roles: (dir) => ({ roles: { _count: dir } }),
        usage: (dir) => ({ users: { _count: dir } }),
    };
    async permissions(args) {
        return this.reads.read('permissions.list', {
            args,
            window: (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo),
        }, [], () => this.loadPermissions(args));
    }
    async loadPermissions(args) {
        const w = (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo);
        const where = { deletedAt: null };
        if (w.gte || w.lt) {
            where.createdAt = { ...(w.gte && { gte: w.gte }), ...(w.lt && { lt: w.lt }) };
        }
        Object.assign(where, (0, search_query_1.searchWhere)(args.search, (q) => [
            { key: { contains: q } },
            { group: { contains: q } },
            { description: { contains: q } },
        ], (id) => ({ id })));
        if (args.group)
            where.group = args.group;
        const total = await this.counts.count('permissions', where, () => this.prisma.permission.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.prisma.permission.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminAccessService_1.PERM_SORTS, args.sort, args.dir, 'group'),
            skip,
            take,
            select: {
                id: true,
                key: true,
                group: true,
                description: true,
                createdAt: true,
                _count: { select: { roles: true } },
            },
        });
        const ids = rows.map((r) => r.id);
        const effects = ids.length
            ? await this.prisma.userPermission.groupBy({
                by: ['permissionId', 'effect'],
                where: { permissionId: { in: ids } },
                _count: { _all: true },
            })
            : [];
        const tally = new Map();
        for (const e of effects) {
            const k = String(e.permissionId);
            const cur = tally.get(k) ?? { allow: 0, deny: 0 };
            if (e.effect === 'allow')
                cur.allow = e._count._all;
            else
                cur.deny = e._count._all;
            tally.set(k, cur);
        }
        return {
            rows: rows.map((p) => {
                const { allow: allowCount, deny: denyCount } = tally.get(String(p.id)) ?? {
                    allow: 0,
                    deny: 0,
                };
                return {
                    id: String(p.id),
                    key: p.key,
                    group: p.group,
                    description: p.description ?? undefined,
                    roleCount: p._count.roles,
                    allowCount,
                    denyCount,
                    orphaned: p._count.roles === 0 && allowCount + denyCount === 0,
                    createdAt: p.createdAt.toISOString(),
                };
            }),
            pageInfo: info,
        };
    }
    async permissionGroups() {
        return this.reads.read('permissions.groups', null, [], () => this.loadPermissionGroups());
    }
    async loadPermissionGroups() {
        const rows = await this.prisma.permission.findMany({
            where: { deletedAt: null },
            distinct: ['group'],
            select: { group: true },
            orderBy: { group: 'asc' },
        });
        return rows.map((r) => r.group);
    }
    async roleOptions() {
        return this.reads.read('roles.options', null, [], () => this.loadRoleOptions());
    }
    async loadRoleOptions() {
        const rows = await this.prisma.role.findMany({
            where: { deletedAt: null },
            orderBy: [{ scope: 'asc' }, { name: 'asc' }],
            select: {
                id: true,
                key: true,
                name: true,
                scope: true,
                permissions: {
                    where: { permission: { deletedAt: null } },
                    select: { permissionId: true },
                },
            },
        });
        return rows.map((r) => ({
            id: String(r.id),
            key: r.key,
            name: r.name,
            scope: r.scope,
            permissionIds: r.permissions.map((p) => String(p.permissionId)),
        }));
    }
};
exports.AdminAccessService = AdminAccessService;
exports.AdminAccessService = AdminAccessService = AdminAccessService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        admin_count_service_1.AdminCountService,
        admin_read_cache_service_1.AdminReadCacheService])
], AdminAccessService);
//# sourceMappingURL=admin.access.service.js.map