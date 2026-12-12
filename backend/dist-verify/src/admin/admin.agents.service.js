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
var AdminAgentsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminAgentsService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const token_service_1 = require("../auth/token.service");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
const country_timezone_1 = require("../common/datetime/country-timezone");
const search_query_1 = require("../common/search-query");
const public_urls_1 = require("../common/public-urls");
const agent_team_1 = require("../authz/agent-team");
const admin_read_cache_service_1 = require("./admin.read-cache.service");
const admin_crud_service_1 = require("./admin.crud.service");
const admin_util_1 = require("./admin.util");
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
let AdminAgentsService = class AdminAgentsService {
    static { AdminAgentsService_1 = this; }
    prisma;
    cache;
    reads;
    crud;
    tokens;
    activity;
    logger = new common_1.Logger(AdminAgentsService_1.name);
    static SORTS = {
        createdAt: (dir) => ({ createdAt: dir }),
        id: (dir) => ({ id: dir }),
        name: (dir) => ({ firstName: dir }),
        email: (dir) => ({ email: dir }),
        status: (dir) => ({ status: dir }),
        account: (dir) => ({ roleId: dir }),
    };
    constructor(prisma, cache, reads, crud, tokens, activity) {
        this.prisma = prisma;
        this.cache = cache;
        this.reads = reads;
        this.crud = crud;
        this.tokens = tokens;
        this.activity = activity;
    }
    async list(args, viewerId) {
        const where = this.buildWhere(args);
        const page = await this.reads.read('agents.list', { where, sort: args.sort, dir: args.dir, page: args.page, perPage: args.perPage }, [], async () => {
            const total = await this.prisma.user.count({ where });
            const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
            const rows = await this.prisma.user.findMany({
                where,
                orderBy: (0, admin_util_1.orderBy)(AdminAgentsService_1.SORTS, args.sort, args.dir, 'createdAt'),
                skip,
                take,
                select: ROW_SELECT,
            });
            const creators = await this.creators(rows.map((r) => r.id));
            return { rows: rows.map((u) => this.toRow(u, creators)), pageInfo: info };
        });
        return { ...page, rows: page.rows.map((r) => ({ ...r, isSelf: r.id === String(viewerId) })) };
    }
    async one(id, viewerId) {
        const row = await this.reads.read('agents.one', { id: String(id) }, [], async () => {
            const u = await this.prisma.user.findFirst({
                where: { id, ...(0, agent_team_1.agentTeamWhere)() },
                select: ROW_SELECT,
            });
            if (!u)
                throw app_exception_1.AppException.notFound('That account does not exist.');
            return this.toRow(u, await this.creators([u.id]));
        });
        return { ...row, isSelf: row.id === String(viewerId) };
    }
    async create(input, actorId) {
        const email = input.email.trim().toLowerCase();
        await this.assertEmailFree(email);
        const roleKey = input.role === 'supervisor' ? 'supervisor' : agent_team_1.AGENT_DEFAULT_ROLE_KEY;
        const role = await this.prisma.role.findUnique({
            where: { key: roleKey },
            select: { id: true },
        });
        if (!role)
            throw new Error(`Role "${roleKey}" is missing — run the role seed.`);
        const username = input.username?.trim()
            ? this.crud.normalizeUsername(input.username)
            : await this.crud.deriveUsername(email);
        const countryCode = input.countryCode ?? DEFAULT_COUNTRY;
        const argon2 = await import('argon2');
        const password = await argon2.hash(input.password);
        const userId = await this.writeUnique(email, username, () => this.prisma.$transaction(async (tx) => {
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
                },
                select: { id: true },
            });
            await tx.userRole.create({ data: { userId: u.id, roleId: role.id } });
            return u.id;
        }));
        await this.afterWrite(userId);
        await this.activity.recordCritical({
            action: 'user.created',
            entityType: 'user',
            entityId: String(userId),
            entityLabel: email,
            summary: `Created agent ${email}`,
            actorId,
            diff: { role: [null, roleKey] },
        });
        return String(userId);
    }
    async update(input, actorId) {
        const target = await this.assertTarget(input.id);
        const email = input.email.trim().toLowerCase();
        if (target.id === actorId && email !== target.email.toLowerCase()) {
            throw app_exception_1.AppException.forbidden('You cannot change your own sign-in email here. Use your profile.');
        }
        if (email !== target.email.toLowerCase())
            await this.assertEmailFree(email, target.id);
        const username = input.username?.trim()
            ? this.crud.normalizeUsername(input.username)
            : target.username;
        const data = {
            firstName: input.firstName,
            lastName: input.lastName,
            username,
            email,
            phone: input.phone ?? null,
            countryCode: input.countryCode ?? target.countryCode,
        };
        await this.writeUnique(email, username, () => this.prisma.user.update({ where: { id: target.id }, data, select: { id: true } }));
        await this.afterWrite(target.id, true);
        this.activity.record({
            action: 'user.updated',
            entityType: 'user',
            entityId: String(target.id),
            entityLabel: email,
            summary: `Updated agent ${email}`,
            actorId,
            diff: {
                firstName: [target.firstName, data.firstName],
                lastName: [target.lastName, data.lastName],
                username: [target.username, data.username],
                email: [target.email, data.email],
                phone: [target.phone, data.phone],
                countryCode: [target.countryCode, data.countryCode],
            },
        });
        return String(target.id);
    }
    async setPassword(id, newPassword, actorId) {
        const target = await this.assertTarget(id);
        if (target.id === actorId) {
            throw app_exception_1.AppException.forbidden('Change your own password from your profile — it asks for your current password.');
        }
        const argon2 = await import('argon2');
        await this.prisma.user.update({
            where: { id: target.id },
            data: { password: await argon2.hash(newPassword) },
        });
        await this.tokens.revokeAllForUser(target.id);
        await this.afterWrite(target.id, true);
        await this.activity.recordCritical({
            action: 'user.password_changed',
            entityType: 'user',
            entityId: String(target.id),
            entityLabel: target.email,
            summary: `Agents page: set password for ${target.email}`,
            actorId,
        });
        return true;
    }
    async setActive(id, active, actorId) {
        const target = await this.assertTarget(id);
        return this.crud.setUserActive(String(target.id), active, actorId);
    }
    async assertTarget(rawId) {
        const gone = app_exception_1.AppException.notFound('That account does not exist.');
        if (!/^[1-9]\d{0,17}$/.test(rawId))
            throw gone;
        const target = await this.prisma.user.findFirst({
            where: { id: BigInt(rawId), ...(0, agent_team_1.agentTeamWhere)() },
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
    async assertEmailFree(email, exceptId) {
        const clash = await this.prisma.user.findFirst({
            where: { email, ...(exceptId ? { id: { not: exceptId } } : {}) },
            select: { id: true },
        });
        if (clash)
            throw app_exception_1.AppException.conflict(`${email} is already registered.`);
    }
    async writeUnique(email, username, run) {
        try {
            return await this.crud.withUniqueHandle(username, run);
        }
        catch (e) {
            if (e instanceof client_1.Prisma.PrismaClientKnownRequestError &&
                e.code === 'P2002' &&
                String(e.meta?.target ?? '').includes('email')) {
                throw app_exception_1.AppException.conflict(`${email} is already registered.`);
            }
            throw e;
        }
    }
    async afterWrite(userId, snapshots = false) {
        if (snapshots) {
            const v = await this.cache.version('authz');
            await this.cache.del(`auth:v${v}:me:u${userId}`, `auth:v${v}:profile:u${userId}`, `user:label:${userId}`, `user:uname:${userId}`);
        }
        await this.cache.bumpVersion('admincount');
        await this.cache.del('ord:agents:all', 'adm:acctmgr:all');
    }
    buildWhere(args) {
        const where = { ...(0, agent_team_1.agentTeamWhere)() };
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
        const and = [];
        if (found)
            and.push(...('AND' in found ? found.AND : [found]));
        if (args.roleKey) {
            and.push({ roles: { some: { role: { key: args.roleKey } } } });
        }
        if (and.length)
            where.AND = and;
        if (args.status)
            where.status = args.status;
        if (args.active !== undefined)
            where.active = args.active;
        return where;
    }
    async creators(ids) {
        const out = new Map();
        if (ids.length === 0)
            return out;
        const rows = await this.prisma.$queryRaw(client_1.Prisma.sql `
      SELECT entity_id, actor_id, actor_label
      FROM activity_log
      WHERE entity_type = 'user' AND action = 'user.created'
        AND entity_id IN (${client_1.Prisma.join(ids.map((i) => String(i)))})
      ORDER BY occurred_at ASC
    `);
        const actorIds = [...new Set(rows.flatMap((r) => (r.actor_id ? [BigInt(r.actor_id)] : [])))];
        const people = actorIds.length
            ? await this.prisma.user.findMany({
                where: { id: { in: actorIds } },
                select: { id: true, firstName: true, lastName: true, username: true },
            })
            : [];
        const name = new Map(people.map((p) => [String(p.id), `${p.firstName} ${p.lastName}`.trim() || p.username]));
        for (const r of rows) {
            if (out.has(r.entity_id))
                continue;
            const label = (r.actor_id && name.get(String(r.actor_id))) || r.actor_label;
            if (label)
                out.set(r.entity_id, label);
        }
        return out;
    }
    toRow(u, creators) {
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
            createdByLabel: creators.get(String(u.id)),
            isSelf: false,
        };
    }
};
exports.AdminAgentsService = AdminAgentsService;
exports.AdminAgentsService = AdminAgentsService = AdminAgentsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        admin_read_cache_service_1.AdminReadCacheService,
        admin_crud_service_1.AdminCrudService,
        token_service_1.TokenService,
        activity_service_1.ActivityService])
], AdminAgentsService);
//# sourceMappingURL=admin.agents.service.js.map