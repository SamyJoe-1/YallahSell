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
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgencyAdminService = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const authz_service_1 = require("../authz/authz.service");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const MERCHANT_ROLE = 'merchant';
const AGENCY_ROLE = 'agency';
let AgencyAdminService = class AgencyAdminService {
    prisma;
    cache;
    authz;
    scope;
    activity;
    constructor(prisma, cache, authz, scope, activity) {
        this.prisma = prisma;
        this.cache = cache;
        this.authz = authz;
        this.scope = scope;
        this.activity = activity;
    }
    async profile(userId) {
        await this.assertUser(userId);
        const [agency, code, memberCount] = await Promise.all([
            this.prisma.agency.findUnique({ where: { userId } }),
            this.prisma.referralCode.findFirst({
                where: { ownerUserId: userId },
                select: { code: true },
            }),
            this.prisma.user.count({ where: { agencyId: userId, deletedAt: null } }),
        ]);
        return {
            userId: userId.toString(),
            isAgency: agency !== null,
            active: agency?.active ?? false,
            billingOnAgency: agency?.billingOnAgency ?? false,
            logoPath: agency?.logoPath ?? null,
            contactDial: agency?.contactDial ?? null,
            contactPhone: agency?.contactPhone ?? null,
            memberCount,
            code: code?.code ?? null,
            maxMembers: merchant_scope_service_1.AGENCY_MAX_MEMBERS,
        };
    }
    async enable(userId, actorId) {
        await this.assertUser(userId);
        const code = await this.prisma.referralCode.findFirst({
            where: { ownerUserId: userId },
            select: { id: true },
        });
        if (!code) {
            await this.prisma.referralCode.create({ data: { code: `agency${userId}`, ownerUserId: userId } });
        }
        await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
            const user = await tx.user.findFirst({
                where: { id: userId, deletedAt: null },
                select: { agencyId: true, roles: { select: { role: { select: { id: true, key: true, scope: true } } } } },
            });
            if (!user)
                throw app_exception_1.AppException.notFound('That user no longer exists.');
            if (user.roles.some((r) => r.role.scope === 'admin')) {
                throw app_exception_1.AppException.validation('A staff account cannot be an agency.');
            }
            if (user.agencyId !== null) {
                throw app_exception_1.AppException.validation('This account is a member of another agency. Detach it first.');
            }
            const agencyRole = await tx.role.findFirst({ where: { key: AGENCY_ROLE, deletedAt: null }, select: { id: true } });
            if (!agencyRole)
                throw app_exception_1.AppException.validation('The agency role is missing — run roles:sync.');
            await tx.agency.upsert({
                where: { userId },
                create: { userId, active: true, createdBy: actorId },
                update: { active: true },
            });
            await this.swapRole(tx, userId, user.roles.map((r) => r.role), MERCHANT_ROLE, agencyRole.id, actorId);
        });
        await this.afterMembershipChange(userId);
        this.activity.record({
            action: 'agency.enabled',
            entityType: 'user',
            entityId: userId,
            summary: `Agency enabled for user #${userId}`,
            actorId,
        });
        return this.profile(userId);
    }
    async disable(userId, actorId) {
        await this.assertUser(userId);
        await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
            const row = await tx.agency.findUnique({ where: { userId }, select: { userId: true } });
            if (!row)
                throw app_exception_1.AppException.validation('This account is not an agency.');
            const user = await tx.user.findFirst({
                where: { id: userId },
                select: { roles: { select: { role: { select: { id: true, key: true, scope: true } } } } },
            });
            const merchantRole = await tx.role.findFirst({ where: { key: MERCHANT_ROLE, deletedAt: null }, select: { id: true } });
            if (!merchantRole)
                throw app_exception_1.AppException.validation('The merchant role is missing.');
            await tx.agency.update({ where: { userId }, data: { active: false } });
            await this.swapRole(tx, userId, (user?.roles ?? []).map((r) => r.role), AGENCY_ROLE, merchantRole.id, actorId);
        });
        await this.afterMembershipChange(userId);
        this.activity.record({
            action: 'agency.disabled',
            entityType: 'user',
            entityId: userId,
            summary: `Agency disabled for user #${userId}`,
            actorId,
        });
        return this.profile(userId);
    }
    async saveSettings(input, actorId) {
        const userId = BigInt(input.userId);
        const dial = input.contactDial?.replace(/^\+/, '') || null;
        const phone = input.contactPhone?.trim() || null;
        if ((dial === null) !== (phone === null)) {
            throw app_exception_1.AppException.validation('Enter both the dial code and the phone number, or neither.', {
                field: 'contactPhone',
            });
        }
        const existing = await this.prisma.agency.findUnique({ where: { userId } });
        if (!existing)
            throw app_exception_1.AppException.validation('Enable the agency first.');
        const before = {
            billingOnAgency: existing.billingOnAgency,
            logoPath: existing.logoPath,
            contactPhone: existing.contactPhone,
        };
        await this.prisma.agency.update({
            where: { userId },
            data: {
                billingOnAgency: input.billingOnAgency,
                logoPath: input.logoPath === undefined ? existing.logoPath : input.logoPath,
                contactDial: dial,
                contactPhone: phone,
            },
        });
        await this.scope.bump();
        this.activity.record({
            action: 'agency.settings_saved',
            entityType: 'user',
            entityId: userId,
            summary: `Agency settings saved for user #${userId}`,
            diff: {
                billingOnAgency: [before.billingOnAgency, input.billingOnAgency],
                contactPhone: [before.contactPhone, phone],
            },
            actorId,
        });
        return this.profile(userId);
    }
    async members(agencyId, search, page, pageSize) {
        const q = search?.trim();
        const where = {
            agencyId,
            deletedAt: null,
            ...(q
                ? {
                    OR: [
                        { email: { contains: q } },
                        { firstName: { contains: q } },
                        { lastName: { contains: q } },
                        { phone: { contains: q } },
                    ],
                }
                : {}),
        };
        const take = Math.min(Math.max(pageSize, 1), 100);
        const [total, rows] = await Promise.all([
            this.prisma.user.count({ where }),
            this.prisma.user.findMany({
                where,
                orderBy: { id: 'desc' },
                skip: Math.max(page - 1, 0) * take,
                take,
                select: { id: true, firstName: true, lastName: true, email: true, phone: true },
            }),
        ]);
        return {
            total,
            items: rows.map((r) => ({
                id: r.id.toString(),
                name: `${r.firstName} ${r.lastName}`.trim(),
                email: r.email,
                phone: r.phone ?? null,
            })),
        };
    }
    async attachable(search) {
        const q = search?.trim();
        const where = {
            agencyId: null,
            deletedAt: null,
            roles: { some: { role: { key: MERCHANT_ROLE } }, none: { role: { scope: { in: ['admin', 'agency'] } } } },
            ...(q
                ? { OR: [{ email: { contains: q } }, { firstName: { contains: q } }, { lastName: { contains: q } }, { phone: { contains: q } }] }
                : {}),
        };
        const rows = await this.prisma.user.findMany({
            where,
            orderBy: { id: 'desc' },
            take: 20,
            select: { id: true, firstName: true, lastName: true, email: true, phone: true },
        });
        return {
            total: rows.length,
            items: rows.map((r) => ({
                id: r.id.toString(),
                name: `${r.firstName} ${r.lastName}`.trim(),
                email: r.email,
                phone: r.phone ?? null,
            })),
        };
    }
    async options() {
        const rows = await this.prisma.agency.findMany({ select: { userId: true, active: true }, orderBy: { userId: 'asc' }, take: 500 });
        if (rows.length === 0)
            return [];
        const users = await this.prisma.user.findMany({
            where: { id: { in: rows.map((r) => r.userId) } },
            select: { id: true, username: true, firstName: true, lastName: true },
        });
        const byId = new Map(users.map((u) => [u.id.toString(), u]));
        return rows.map((r) => {
            const u = byId.get(r.userId.toString());
            const name = u ? `${u.firstName} ${u.lastName}`.trim() || u.username : '';
            return { id: r.userId.toString(), label: `#${r.userId} ${name}${r.active ? '' : ' (disabled)'}`.trim() };
        });
    }
    async attach(agencyId, userIds, actorId) {
        const ids = [...new Set(userIds.map((u) => BigInt(u)))];
        const skipped = [];
        let changed = 0;
        await this.prisma.$transaction(async (tx) => {
            const row = await tx.$queryRaw `SELECT active FROM agencies WHERE user_id = ${agencyId} FOR UPDATE`;
            if (row.length === 0 || !row[0].active) {
                throw app_exception_1.AppException.validation('That account is not an active agency.');
            }
            let count = await tx.user.count({ where: { agencyId, deletedAt: null } });
            for (const id of ids) {
                if (id === agencyId) {
                    skipped.push(`${id}: an agency cannot be its own member`);
                    continue;
                }
                if (count >= merchant_scope_service_1.AGENCY_MAX_MEMBERS) {
                    skipped.push(`${id}: agency is at the ${merchant_scope_service_1.AGENCY_MAX_MEMBERS}-merchant limit`);
                    continue;
                }
                const res = await tx.user.updateMany({
                    where: {
                        id,
                        agencyId: null,
                        deletedAt: null,
                        roles: { some: { role: { key: MERCHANT_ROLE } }, none: { role: { scope: { in: ['admin', 'agency'] } } } },
                    },
                    data: { agencyId },
                });
                if (res.count === 1) {
                    changed++;
                    count++;
                }
                else {
                    skipped.push(`${id}: not a free merchant`);
                }
            }
        });
        if (changed > 0)
            await this.afterMembershipChange(agencyId);
        this.activity.record({
            action: 'agency.attached',
            entityType: 'user',
            entityId: agencyId,
            summary: `${changed} merchant(s) attached to agency #${agencyId}`,
            actorId,
        });
        return { changed, skipped };
    }
    async detach(agencyId, userIds, actorId) {
        const ids = [...new Set(userIds.map((u) => BigInt(u)))];
        const res = await this.prisma.user.updateMany({
            where: { id: { in: ids }, agencyId },
            data: { agencyId: null },
        });
        const skipped = res.count === ids.length ? [] : ['Some accounts were not members of this agency.'];
        if (res.count > 0)
            await this.afterMembershipChange(agencyId);
        this.activity.record({
            action: 'agency.detached',
            entityType: 'user',
            entityId: agencyId,
            summary: `${res.count} merchant(s) detached from agency #${agencyId}`,
            actorId,
        });
        return { changed: res.count, skipped };
    }
    async swapRole(tx, userId, roles, fromKey, toRoleId, actorId) {
        const from = roles.find((r) => r.key === fromKey);
        if (from)
            await tx.userRole.deleteMany({ where: { userId, roleId: from.id } });
        const has = await tx.userRole.findFirst({ where: { userId, roleId: toRoleId }, select: { userId: true } });
        if (!has)
            await tx.userRole.create({ data: { userId, roleId: toRoleId, assignedBy: actorId } });
        await tx.user.update({ where: { id: userId }, data: { roleId: toRoleId } });
    }
    async afterMembershipChange(agencyId) {
        await this.authz.invalidateUserPerms(agencyId);
        await this.scope.bump();
        await this.cache.bumpVersion('admincount');
    }
    async assertUser(userId) {
        const u = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null }, select: { id: true } });
        if (!u)
            throw app_exception_1.AppException.notFound('That user no longer exists.');
    }
};
exports.AgencyAdminService = AgencyAdminService;
exports.AgencyAdminService = AgencyAdminService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService,
        merchant_scope_service_1.MerchantScopeService,
        activity_service_1.ActivityService])
], AgencyAdminService);
//# sourceMappingURL=agency-admin.service.js.map