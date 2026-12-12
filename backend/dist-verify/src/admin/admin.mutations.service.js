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
var AdminMutationsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminMutationsService = void 0;
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const authz_service_1 = require("../authz/authz.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const sell_rules_service_1 = require("../pricing/sell-rules.service");
const app_exception_1 = require("../common/errors/app.exception");
const activity_service_1 = require("../activity/activity.service");
let AdminMutationsService = AdminMutationsService_1 = class AdminMutationsService {
    db;
    prisma;
    cache;
    authz;
    storefront;
    sellRules;
    activity;
    logger = new common_1.Logger(AdminMutationsService_1.name);
    constructor(db, prisma, cache, authz, storefront, sellRules, activity) {
        this.db = db;
        this.prisma = prisma;
        this.cache = cache;
        this.authz = authz;
        this.storefront = storefront;
        this.sellRules = sellRules;
        this.activity = activity;
    }
    async invalidateCatalog() {
        await this.cache.bumpVersion('catalog');
        await this.cache.bumpVersion('admincount');
        await this.cache.bumpVersion('lp');
        await this.cache.bumpVersion('sellcfg');
        this.storefront.publish(['catalog']);
    }
    async updateCountryCurrency(input) {
        const rate = new generated_1.Prisma.Decimal(input.exchangeRate).toDecimalPlaces(6);
        if (rate.lessThanOrEqualTo(0)) {
            throw app_exception_1.AppException.validation('Exchange rate must be greater than zero.');
        }
        const currencyCode = input.currencyCode.toUpperCase();
        await this.db.$transaction(async (tx) => {
            const found = await tx.country.findUnique({
                where: { id: input.id },
                select: { exchangeRate: true },
            });
            if (!found)
                throw app_exception_1.AppException.notFound('Country not found.');
            const moved = !found.exchangeRate.equals(rate);
            await tx.country.update({
                where: { id: input.id },
                data: {
                    currencyCode,
                    currencySymbol: input.currencySymbol ?? null,
                    exchangeRate: rate,
                    ...(moved ? { rateUpdatedAt: new Date() } : {}),
                },
            });
            if (moved) {
                await tx.exchangeRateHistory.create({
                    data: {
                        countryId: input.id,
                        currencyCode,
                        oldRate: found.exchangeRate,
                        newRate: rate,
                        source: 'manual',
                        changedBy: input.actorId,
                    },
                });
            }
        });
        await this.invalidateCatalog();
    }
    async applyRateChanges(changes, source, provider, actorId) {
        const applied = [];
        if (changes.length === 0)
            return applied;
        await this.db.$transaction(async (tx) => {
            for (const c of changes) {
                const cur = await tx.country.findUnique({
                    where: { id: c.countryId },
                    select: { exchangeRate: true },
                });
                if (!cur || cur.exchangeRate.equals(c.newRate))
                    continue;
                const res = await tx.country.updateMany({
                    where: { id: c.countryId, exchangeRate: cur.exchangeRate },
                    data: { exchangeRate: c.newRate, rateUpdatedAt: new Date() },
                });
                if (res.count !== 1)
                    continue;
                await tx.exchangeRateHistory.create({
                    data: {
                        countryId: c.countryId,
                        currencyCode: c.currencyCode,
                        oldRate: cur.exchangeRate,
                        newRate: c.newRate,
                        source,
                        provider,
                        changedBy: actorId,
                    },
                });
                applied.push({
                    countryId: c.countryId,
                    oldRate: cur.exchangeRate.toFixed(6),
                    newRate: c.newRate.toFixed(6),
                });
            }
        });
        if (applied.length > 0)
            await this.invalidateCatalog();
        return applied;
    }
    async updateCountryFees(input) {
        const { id, actorId } = input;
        if (input.deliveryFee === undefined &&
            input.rtoFee === undefined &&
            input.callcenterFee === undefined) {
            return;
        }
        await this.db.$transaction(async (tx) => {
            const current = await tx.country.findUnique({
                where: { id },
                select: { id: true, fees: true },
            });
            if (!current)
                throw app_exception_1.AppException.notFound('Country not found.');
            const delivery = new generated_1.Prisma.Decimal(input.deliveryFee ?? current.fees?.deliveryFee?.toFixed(2) ?? '0.00');
            const rto = new generated_1.Prisma.Decimal(input.rtoFee ?? current.fees?.rtoFee?.toFixed(2) ?? '0.00');
            const callcenter = new generated_1.Prisma.Decimal(input.callcenterFee ?? current.fees?.callcenterFee?.toFixed(2) ?? '0.00');
            if (delivery.isNegative() || rto.isNegative() || callcenter.isNegative()) {
                throw app_exception_1.AppException.validation('Fees cannot be negative.');
            }
            const minBp = current.fees?.markupMinBp ?? 22000;
            const maxBp = current.fees?.markupMaxBp ?? 27000;
            await tx.countryFee.upsert({
                where: { countryId: id },
                create: {
                    countryId: id,
                    deliveryFee: delivery,
                    rtoFee: rto,
                    callcenterFee: callcenter,
                    markupMinBp: minBp,
                    markupMaxBp: maxBp,
                },
                update: {
                    deliveryFee: delivery,
                    rtoFee: rto,
                    callcenterFee: callcenter,
                },
            });
            await tx.countryFeeHistory.create({
                data: {
                    countryId: id,
                    deliveryFee: delivery,
                    rtoFee: rto,
                    callcenterFee: callcenter,
                    markupMinBp: minBp,
                    markupMaxBp: maxBp,
                    changedBy: actorId,
                },
            });
        });
        await this.invalidateCatalog();
        await this.sellRules.invalidate();
    }
    async updateServiceRequest(input) {
        if (input.status === undefined && input.note === undefined)
            return;
        const id = BigInt(input.id);
        const found = await this.db.serviceRequest.findFirst({
            where: { id, deletedAt: null },
            select: { id: true },
        });
        if (!found) {
            throw app_exception_1.AppException.notFound('That service request no longer exists.');
        }
        await this.db.serviceRequest.update({
            where: { id },
            data: {
                ...(input.status !== undefined && {
                    status: input.status,
                }),
                ...(input.note !== undefined && { note: input.note.trim() || null }),
            },
        });
        await this.cache.bumpVersion('admincount');
    }
    async saveTrader(input) {
        const code = input.code.toUpperCase().slice(0, 3);
        let id;
        if (input.id) {
            const found = await this.db.trader.findUnique({
                where: { id: input.id },
                select: { id: true },
            });
            if (!found)
                throw app_exception_1.AppException.notFound('That trader does not exist.');
            const row = await this.db.trader.update({
                where: { id: input.id },
                data: { name: input.name.trim(), code, active: input.active },
                select: { id: true },
            });
            id = row.id;
        }
        else {
            const clash = await this.db.trader.findFirst({
                where: { code },
                select: { id: true },
            });
            if (clash) {
                throw app_exception_1.AppException.validation(`A trader with code "${code}" already exists.`);
            }
            const row = await this.db.trader.create({
                data: { name: input.name.trim(), code, active: input.active },
                select: { id: true },
            });
            id = row.id;
        }
        await this.invalidateCatalog();
        return id;
    }
    async upsertLane(input) {
        if (input.dispatchMaxDays < input.dispatchMinDays) {
            throw app_exception_1.AppException.validation('Dispatch max cannot be less than min.');
        }
        if (input.deliveryMaxDays < input.deliveryMinDays) {
            throw app_exception_1.AppException.validation('Delivery max cannot be less than min.');
        }
        const data = {
            dispatchMinDays: input.dispatchMinDays,
            dispatchMaxDays: input.dispatchMaxDays,
            deliveryMinDays: input.deliveryMinDays,
            deliveryMaxDays: input.deliveryMaxDays,
            active: input.active,
        };
        const lane = await this.db.shippingLane.upsert({
            where: {
                fromCountryId_toCountryId: {
                    fromCountryId: input.fromCountryId,
                    toCountryId: input.toCountryId,
                },
            },
            create: {
                fromCountryId: input.fromCountryId,
                toCountryId: input.toCountryId,
                ...data,
            },
            update: data,
            select: { id: true },
        });
        await this.invalidateCatalog();
        return lane.id;
    }
    async deleteLane(id) {
        const used = await this.db.productSku.count({
            where: { shippingLaneId: id, deletedAt: null },
        });
        if (used > 0) {
            throw app_exception_1.AppException.validation(`This lane is still used by ${used} SKU${used === 1 ? '' : 's'}. Deactivate it instead.`);
        }
        await this.db.shippingLane.delete({ where: { id } });
        await this.invalidateCatalog();
    }
    async deleteRole(id, actorId) {
        const role = await this.prisma.role.findUnique({
            where: { id },
            select: { key: true, name: true, isSystem: true, _count: { select: { members: true } } },
        });
        if (!role)
            throw app_exception_1.AppException.notFound('Role not found.');
        if (role.isSystem) {
            throw app_exception_1.AppException.validation('System roles cannot be deleted.');
        }
        if (role._count.members > 0) {
            throw app_exception_1.AppException.validation(`${role._count.members} user${role._count.members === 1 ? ' still holds' : 's still hold'} this role. Reassign them first.`);
        }
        await this.prisma.role.delete({ where: { id } });
        await this.authz.invalidateAllPerms();
        await this.cache.bumpVersion('admincount');
        await this.activity.recordCritical({
            action: 'role.purged',
            entityType: 'role',
            entityId: String(id),
            entityLabel: role.name,
            summary: `Deleted role ${role.name} (${role.key})`,
            actorId,
        });
    }
    async deletePermission(id, actorId) {
        const perm = await this.prisma.permission.findUnique({
            where: { id },
            select: {
                key: true,
                _count: { select: { roles: true, users: true } },
            },
        });
        if (!perm)
            throw app_exception_1.AppException.notFound('Permission not found.');
        const refs = perm._count.roles + perm._count.users;
        if (refs > 0) {
            throw app_exception_1.AppException.validation(`"${perm.key}" is still referenced by ${refs} role/user assignment${refs === 1 ? '' : 's'}.`);
        }
        await this.prisma.permission.delete({ where: { id } });
        await this.authz.invalidateAllPerms();
        await this.cache.bumpVersion('admincount');
        await this.activity.recordCritical({
            action: 'permission.purged',
            entityType: 'permission',
            entityId: String(id),
            entityLabel: perm.key,
            summary: `Deleted permission ${perm.key}`,
            actorId,
        });
    }
    async setUserRoles(input) {
        const { userId, roleIds, actorId } = input;
        const unique = [...new Set(roleIds.map((r) => r.toString()))].map((r) => BigInt(r));
        const primary = input.primaryRoleId ?? unique[0];
        if (primary !== undefined && !unique.some((r) => r === primary)) {
            throw app_exception_1.AppException.validation('The primary role must be one of the assigned roles.');
        }
        const [target, before] = await Promise.all([
            this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, username: true } }),
            this.prisma.userRole.findMany({
                where: { userId },
                select: { role: { select: { key: true } } },
            }),
        ]);
        const beforeKeys = before.map((r) => r.role.key);
        await this.prisma.$transaction(async (tx) => {
            const found = await tx.role.count({ where: { id: { in: unique } } });
            if (found !== unique.length) {
                throw app_exception_1.AppException.validation('One or more roles no longer exist.');
            }
            const haveNow = (await tx.userRole.findMany({ where: { userId }, select: { roleId: true } })).map((r) => r.roleId);
            const agencyIds = (await tx.role.findMany({ where: { scope: 'agency' }, select: { id: true } })).map((r) => r.id);
            const had = haveNow.some((r) => agencyIds.includes(r));
            const wants = unique.some((r) => agencyIds.includes(r));
            await tx.userRole.deleteMany({ where: { userId } });
            if (unique.length > 0) {
                await tx.userRole.createMany({
                    data: unique.map((roleId) => ({ userId, roleId, assignedBy: actorId })),
                });
            }
            await tx.user.update({
                where: { id: userId },
                data: { roleId: primary ?? null },
            });
            if (wants) {
                await tx.agency.upsert({
                    where: { userId },
                    create: { userId, active: true, createdBy: actorId },
                    update: { active: true },
                });
            }
            else if (had) {
                await tx.agency.updateMany({ where: { userId }, data: { active: false } });
            }
        });
        await this.authz.invalidateUserPerms(userId);
        const afterRoles = await this.prisma.role.findMany({
            where: { id: { in: unique } },
            select: { key: true },
        });
        await this.activity.recordCritical({
            action: 'user.roles_changed',
            entityType: 'user',
            entityId: String(userId),
            entityLabel: target?.email ?? target?.username ?? String(userId),
            summary: `Set roles for ${target?.email ?? `user #${userId}`}: [${beforeKeys.join(', ')}] → [${afterRoles.map((r) => r.key).join(', ')}]`,
            actorId,
            diff: { roles: [beforeKeys, afterRoles.map((r) => r.key)] },
        });
        const v = await this.cache.version('authz');
        await this.cache.del(`auth:v${v}:me:u${userId}`);
        await this.cache.del('ord:agents:all');
        await this.cache.del('adm:acctmgr:all');
    }
};
exports.AdminMutationsService = AdminMutationsService;
exports.AdminMutationsService = AdminMutationsService = AdminMutationsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService,
        storefront_publisher_service_1.StorefrontPublisherService,
        sell_rules_service_1.SellRulesService,
        activity_service_1.ActivityService])
], AdminMutationsService);
//# sourceMappingURL=admin.mutations.service.js.map