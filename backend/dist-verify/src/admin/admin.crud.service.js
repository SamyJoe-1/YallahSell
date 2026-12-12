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
var AdminCrudService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminCrudService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const authz_service_1 = require("../authz/authz.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const notifications_service_1 = require("../notifications/notifications.service");
const activity_service_1 = require("../activity/activity.service");
const token_service_1 = require("../auth/token.service");
const geo_service_1 = require("../geo/geo.service");
const config_1 = require("@nestjs/config");
const app_exception_1 = require("../common/errors/app.exception");
const country_timezone_1 = require("../common/datetime/country-timezone");
const rank_1 = require("../authz/rank");
const user_scope_permissions_1 = require("../authz/user-scope-permissions");
const agency_scope_permissions_1 = require("../authz/agency-scope-permissions");
const phone_guard_1 = require("../common/phone/phone.guard");
const access_link_1 = require("../auth/access-link");
let AdminCrudService = AdminCrudService_1 = class AdminCrudService {
    db;
    prisma;
    cache;
    authz;
    activity;
    storefront;
    notifications;
    tokens;
    geo;
    config;
    logger = new common_1.Logger(AdminCrudService_1.name);
    constructor(db, prisma, cache, authz, activity, storefront, notifications, tokens, geo, config) {
        this.db = db;
        this.prisma = prisma;
        this.cache = cache;
        this.authz = authz;
        this.activity = activity;
        this.storefront = storefront;
        this.notifications = notifications;
        this.tokens = tokens;
        this.geo = geo;
        this.config = config;
    }
    async invalidateCatalog() {
        await Promise.all([
            this.cache.bumpVersion('catalog'),
            this.cache.bumpVersion('admincount'),
            this.cache.bumpVersion('export'),
            this.cache.bumpVersion('lp'),
            this.cache.bumpVersion('sellcfg'),
        ]);
        this.storefront.publish(['catalog']);
    }
    diff(before, after) {
        const out = {};
        for (const [k, v] of Object.entries(after)) {
            const prev = before?.[k];
            const norm = (x) => x instanceof Date ? x.toISOString() : (x?.toString?.() ?? x);
            if (before === null || norm(prev) !== norm(v))
                out[k] = [prev ?? null, v ?? null];
        }
        return out;
    }
    async uniqueSlug(table, desired, excludeId) {
        const base = desired
            .toLowerCase()
            .normalize('NFKD')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 140) || 'item';
        for (let n = 0; n < 50; n++) {
            const candidate = n === 0 ? base : `${base}-${n}`;
            const clash = table === 'category'
                ? await this.db.category.findFirst({
                    where: { slug: candidate },
                    select: { id: true },
                })
                : await this.db.collection.findFirst({
                    where: { slug: candidate },
                    select: { id: true },
                });
            if (!clash || clash.id === excludeId)
                return candidate;
        }
        throw app_exception_1.AppException.validation('Could not derive a unique slug.');
    }
    async saveCountry(input, actorId) {
        const code = input.code.toUpperCase();
        const clash = await this.db.country.findFirst({
            where: { code, ...(input.id ? { id: { not: input.id } } : {}) },
            select: { id: true },
        });
        if (clash) {
            throw app_exception_1.AppException.conflict(`Country code ${code} is already used.`);
        }
        const before = input.id
            ? await this.db.country.findUnique({ where: { id: input.id } })
            : null;
        const data = {
            nameAr: input.nameAr,
            nameEn: input.nameEn,
            nameRu: input.nameRu,
            code,
            flagSvg: input.flagSvg,
            image: input.image ?? null,
            active: input.active,
            sortOrder: input.sortOrder,
        };
        const row = input.id
            ? await this.db.country.update({ where: { id: input.id }, data })
            : await this.db.country.create({ data });
        const id = row.id;
        await this.invalidateCatalog();
        await this.geo.invalidateDialCodes();
        await this.geo.invalidateCountries();
        await this.cache.del('cat:lp:countries');
        this.activity.record({
            action: input.id ? 'country.updated' : 'country.created',
            entityType: 'country',
            entityId: id,
            entityLabel: input.nameEn,
            summary: `${input.id ? 'Updated' : 'Created'} country ${input.nameEn} (${code})`,
            actorId,
            diff: this.diff(before, data),
        });
        return id;
    }
    async saveCity(input, actorId) {
        const id = input.id ? BigInt(input.id) : null;
        const nameEn = input.nameEn.trim();
        const country = await this.db.country.findFirst({
            where: { id: input.countryId, deletedAt: null },
            select: { id: true },
        });
        if (!country)
            throw app_exception_1.AppException.notFound('Country not found.');
        const clash = await this.db.city.findFirst({
            where: { countryId: input.countryId, nameEn, ...(id ? { id: { not: id } } : {}) },
            select: { id: true, deletedAt: true },
        });
        if (clash) {
            throw app_exception_1.AppException.conflict(clash.deletedAt
                ? `City ${nameEn} exists in the Archive for this country — restore it instead.`
                : `City ${nameEn} already exists in this country.`);
        }
        const before = id ? await this.db.city.findUnique({ where: { id } }) : null;
        const data = {
            countryId: input.countryId,
            nameEn,
            nameAr: input.nameAr.trim(),
            active: input.active,
            sortOrder: input.sortOrder,
        };
        const row = id
            ? await this.db.city.update({ where: { id }, data })
            : await this.db.city.create({ data });
        await this.invalidateCatalog();
        await this.geo.invalidateCity(input.countryId);
        if (before && before.countryId !== input.countryId) {
            await this.geo.invalidateCity(before.countryId);
        }
        this.activity.record({
            action: id ? 'city.updated' : 'city.created',
            entityType: 'city',
            entityId: row.id,
            entityLabel: nameEn,
            summary: `${id ? 'Updated' : 'Created'} city ${nameEn}`,
            actorId,
            diff: this.diff(before, data),
        });
        return String(row.id);
    }
    async saveArea(input, actorId) {
        const id = input.id ? BigInt(input.id) : null;
        const cityId = BigInt(input.cityId);
        const nameEn = input.nameEn.trim();
        const city = await this.db.city.findFirst({
            where: { id: cityId, deletedAt: null },
            select: { id: true },
        });
        if (!city)
            throw app_exception_1.AppException.notFound('City not found.');
        const clash = await this.db.area.findFirst({
            where: { cityId, nameEn, ...(id ? { id: { not: id } } : {}) },
            select: { id: true, deletedAt: true },
        });
        if (clash) {
            throw app_exception_1.AppException.conflict(clash.deletedAt
                ? `Area ${nameEn} exists in the Archive for this city — restore it instead.`
                : `Area ${nameEn} already exists in this city.`);
        }
        const before = id ? await this.db.area.findUnique({ where: { id } }) : null;
        const data = {
            cityId,
            nameEn,
            nameAr: input.nameAr.trim(),
            active: input.active,
            sortOrder: input.sortOrder,
        };
        const row = id
            ? await this.db.area.update({ where: { id }, data })
            : await this.db.area.create({ data });
        await this.invalidateCatalog();
        await this.geo.invalidateArea(cityId);
        if (before && before.cityId !== cityId)
            await this.geo.invalidateArea(before.cityId);
        this.activity.record({
            action: id ? 'area.updated' : 'area.created',
            entityType: 'area',
            entityId: row.id,
            entityLabel: nameEn,
            summary: `${id ? 'Updated' : 'Created'} area ${nameEn}`,
            actorId,
            diff: this.diff(before, data),
        });
        return String(row.id);
    }
    async saveCategory(input, actorId) {
        const slug = await this.uniqueSlug('category', input.slug?.trim() || input.nameEn, input.id);
        const before = input.id
            ? await this.db.category.findUnique({ where: { id: input.id } })
            : null;
        const data = {
            nameAr: input.nameAr,
            nameEn: input.nameEn,
            nameRu: input.nameRu,
            slug,
            descriptionAr: input.descriptionAr ?? null,
            descriptionEn: input.descriptionEn ?? null,
            descriptionRu: input.descriptionRu ?? null,
            image: input.image ?? null,
            icon: input.icon ?? null,
            active: input.active,
            sortOrder: input.sortOrder,
        };
        const row = input.id
            ? await this.db.category.update({ where: { id: input.id }, data })
            : await this.db.category.create({ data });
        await this.invalidateCatalog();
        this.activity.record({
            action: input.id ? 'category.updated' : 'category.created',
            entityType: 'category',
            entityId: row.id,
            entityLabel: input.nameEn,
            summary: `${input.id ? 'Updated' : 'Created'} category ${input.nameEn}`,
            actorId,
            diff: this.diff(before, data),
        });
        return row.id;
    }
    async saveCollection(input, actorId) {
        const slug = await this.uniqueSlug('collection', input.slug?.trim() || input.nameEn, input.id);
        const before = input.id
            ? await this.db.collection.findUnique({ where: { id: input.id } })
            : null;
        const data = {
            nameAr: input.nameAr,
            nameEn: input.nameEn,
            nameRu: input.nameRu,
            slug,
            image: input.image ?? null,
            active: input.active,
            sortOrder: input.sortOrder,
        };
        const row = input.id
            ? await this.db.collection.update({ where: { id: input.id }, data })
            : await this.db.collection.create({ data });
        await this.invalidateCatalog();
        this.activity.record({
            action: input.id ? 'collection.updated' : 'collection.created',
            entityType: 'collection',
            entityId: row.id,
            entityLabel: input.nameEn,
            summary: `${input.id ? 'Updated' : 'Created'} collection ${input.nameEn}`,
            actorId,
            diff: this.diff(before, data),
        });
        if (!input.id) {
            void this.notifications.emit({
                type: 'collection.created',
                entityType: 'collection',
                entityId: row.id,
                title: `New collection · ${input.nameEn}`,
                body: input.active ? 'Live on the storefront.' : 'Created inactive — not live yet.',
                data: { collectionId: row.id, slug, active: input.active },
                actorId,
            });
        }
        return row.id;
    }
    async saveBanner(input, actorId) {
        const before = input.id
            ? await this.db.banner.findUnique({ where: { id: input.id } })
            : null;
        const when = (v) => {
            if (!v)
                return null;
            const d = new Date(v);
            if (Number.isNaN(d.getTime())) {
                throw app_exception_1.AppException.validation(`Invalid date: ${v}`);
            }
            return d;
        };
        const startsAt = when(input.startsAt);
        const endsAt = when(input.endsAt);
        if (startsAt && endsAt && endsAt < startsAt) {
            throw app_exception_1.AppException.validation('The banner end date is before its start date.');
        }
        const data = {
            altAr: input.altAr ?? null,
            altEn: input.altEn ?? null,
            altRu: input.altRu ?? null,
            imageAr: input.imageAr ?? null,
            imageEn: input.imageEn ?? null,
            imageRu: input.imageRu ?? null,
            imageMobileAr: input.imageMobileAr ?? null,
            imageMobileEn: input.imageMobileEn ?? null,
            imageMobileRu: input.imageMobileRu ?? null,
            href: input.href ?? null,
            isExternal: input.isExternal,
            active: input.active,
            sortOrder: input.sortOrder,
            startsAt,
            endsAt,
        };
        const row = input.id
            ? await this.db.banner.update({ where: { id: input.id }, data })
            : await this.db.banner.create({ data });
        await this.invalidateCatalog();
        this.activity.record({
            action: input.id ? 'banner.updated' : 'banner.created',
            entityType: 'banner',
            entityId: row.id,
            entityLabel: input.altEn ?? `Banner ${row.id}`,
            summary: `${input.id ? 'Updated' : 'Created'} banner ${input.altEn ?? row.id}`,
            actorId,
            diff: this.diff(before, data),
        });
        if (!input.id) {
            void this.notifications.emit({
                type: 'banner.created',
                entityType: 'banner',
                entityId: row.id,
                title: `New banner · ${input.altEn ?? `#${row.id}`}`,
                body: startsAt
                    ? `Scheduled ${startsAt.toISOString().slice(0, 10)}${endsAt ? `–${endsAt.toISOString().slice(0, 10)}` : ''}`
                    : input.active
                        ? 'Live now, no schedule.'
                        : 'Created inactive.',
                data: {
                    bannerId: row.id,
                    active: input.active,
                    startsAt: startsAt?.toISOString() ?? null,
                    endsAt: endsAt?.toISOString() ?? null,
                },
                actorId,
            });
        }
        return row.id;
    }
    async saveLane(input, actorId) {
        if (input.fromCountryId === input.toCountryId) {
            throw app_exception_1.AppException.validation('A lane must connect two different countries.');
        }
        if (input.dispatchMinDays > input.dispatchMaxDays ||
            input.deliveryMinDays > input.deliveryMaxDays) {
            throw app_exception_1.AppException.validation('Minimum days cannot exceed maximum days.');
        }
        const before = input.id
            ? await this.db.shippingLane.findUnique({ where: { id: input.id } })
            : null;
        const data = {
            fromCountryId: input.fromCountryId,
            toCountryId: input.toCountryId,
            dispatchMinDays: input.dispatchMinDays,
            dispatchMaxDays: input.dispatchMaxDays,
            deliveryMinDays: input.deliveryMinDays,
            deliveryMaxDays: input.deliveryMaxDays,
            active: input.active,
        };
        const row = await this.db.shippingLane.upsert({
            where: {
                fromCountryId_toCountryId: {
                    fromCountryId: input.fromCountryId,
                    toCountryId: input.toCountryId,
                },
            },
            create: data,
            update: data,
        });
        await this.invalidateCatalog();
        this.activity.record({
            action: before ? 'lane.updated' : 'lane.created',
            entityType: 'lane',
            entityId: row.id,
            entityLabel: `${input.fromCountryId} → ${input.toCountryId}`,
            summary: `${before ? 'Updated' : 'Created'} shipping lane #${row.id}`,
            actorId,
            diff: this.diff(before, data),
        });
        return row.id;
    }
    async saveRole(input, actorId) {
        const before = input.id
            ? await this.prisma.role.findUnique({
                where: { id: BigInt(input.id) },
                include: { permissions: { select: { permissionId: true } } },
            })
            : null;
        if (before && before.key !== input.key) {
            throw app_exception_1.AppException.validation('A role key cannot be changed after creation — create a new role instead.');
        }
        const clash = await this.prisma.role.findFirst({
            where: {
                key: input.key,
                ...(input.id ? { id: { not: BigInt(input.id) } } : {}),
            },
            select: { id: true },
        });
        if (clash) {
            throw app_exception_1.AppException.conflict(`Role key "${input.key}" is taken.`);
        }
        const data = {
            name: input.name,
            key: input.key,
            scope: input.scope,
            description: input.description ?? null,
        };
        if ((data.scope === 'user' || data.scope === 'agency') && input.permissionIds && input.permissionIds.length > 0) {
            const allowedSet = data.scope === 'agency' ? agency_scope_permissions_1.AGENCY_SCOPE_ALLOWED_PERMISSIONS : user_scope_permissions_1.USER_SCOPE_ALLOWED_PERMISSIONS;
            const requested = await this.prisma.permission.findMany({
                where: { id: { in: input.permissionIds.map((p) => BigInt(p)) } },
                select: { key: true },
            });
            const disallowed = requested
                .map((p) => p.key)
                .filter((key) => !allowedSet.has(key));
            if (disallowed.length > 0) {
                throw app_exception_1.AppException.validation(`A ${data.scope}-scope role cannot hold staff-only permission${disallowed.length === 1 ? '' : 's'}: ${disallowed.join(', ')}.`);
            }
        }
        const roleId = await this.prisma.$transaction(async (tx) => {
            const role = input.id
                ? await tx.role.update({ where: { id: BigInt(input.id) }, data })
                : await tx.role.create({ data });
            if (input.permissionIds) {
                const want = new Set(input.permissionIds.map((p) => BigInt(p)));
                const have = new Set((await tx.rolePermission.findMany({
                    where: { roleId: role.id },
                    select: { permissionId: true },
                })).map((r) => r.permissionId));
                const toAdd = [...want].filter((p) => !have.has(p));
                const toRemove = [...have].filter((p) => !want.has(p));
                if (toRemove.length) {
                    await tx.rolePermission.deleteMany({
                        where: { roleId: role.id, permissionId: { in: toRemove } },
                    });
                }
                if (toAdd.length) {
                    await tx.rolePermission.createMany({
                        data: toAdd.map((permissionId) => ({ roleId: role.id, permissionId })),
                        skipDuplicates: true,
                    });
                }
            }
            return role.id;
        });
        await this.authz.invalidateAllPerms();
        await this.cache.bumpVersion('admincount');
        const action = input.permissionIds
            ? 'role.permissions_changed'
            : input.id
                ? 'role.updated'
                : 'role.created';
        await this.activity.recordCritical({
            action,
            entityType: 'role',
            entityId: String(roleId),
            entityLabel: input.name,
            summary: `${input.id ? 'Updated' : 'Created'} role ${input.name}`,
            actorId,
            diff: {
                ...this.diff(before, data),
                ...(input.permissionIds
                    ? {
                        permissions: [
                            before?.permissions.map((p) => String(p.permissionId)) ?? [],
                            input.permissionIds,
                        ],
                    }
                    : {}),
            },
        });
        return String(roleId);
    }
    async savePermission(input, actorId) {
        const before = input.id
            ? await this.prisma.permission.findUnique({ where: { id: BigInt(input.id) } })
            : null;
        const clash = await this.prisma.permission.findFirst({
            where: {
                key: input.key,
                ...(input.id ? { id: { not: BigInt(input.id) } } : {}),
            },
            select: { id: true },
        });
        if (clash) {
            throw app_exception_1.AppException.conflict(`Permission "${input.key}" already exists.`);
        }
        const data = {
            key: input.key,
            group: input.group,
            description: input.description ?? null,
        };
        const row = input.id
            ? await this.prisma.permission.update({ where: { id: BigInt(input.id) }, data })
            : await this.prisma.permission.create({ data });
        await this.authz.invalidateAllPerms();
        await this.cache.bumpVersion('admincount');
        await this.activity.recordCritical({
            action: input.id ? 'permission.updated' : 'permission.created',
            entityType: 'permission',
            entityId: String(row.id),
            entityLabel: input.key,
            summary: `${input.id ? 'Updated' : 'Created'} permission ${input.key}`,
            actorId,
            diff: this.diff(before, data),
        });
        return String(row.id);
    }
    async saveUser(input, actorId) {
        const email = input.email.trim().toLowerCase();
        const clash = await this.prisma.user.findFirst({
            where: {
                email,
                ...(input.id ? { id: { not: BigInt(input.id) } } : {}),
            },
            select: { id: true },
        });
        if (clash) {
            throw app_exception_1.AppException.conflict(`${email} is already registered.`);
        }
        const before = input.id
            ? await this.prisma.user.findUnique({
                where: { id: BigInt(input.id) },
                include: { roles: { select: { roleId: true } } },
            })
            : null;
        const username = input.username?.trim()
            ? this.normalizeUsername(input.username)
            : (before?.username ?? (await this.deriveUsername(email)));
        const phone = (0, phone_guard_1.resolvePhoneForSave)({
            raw: input.phone,
            dialCode: input.phoneDialCode,
            country: input.countryCode,
            current: before?.phone,
        });
        const data = {
            firstName: input.firstName,
            lastName: input.lastName,
            username,
            email,
            phone,
            countryCode: input.countryCode?.toUpperCase() ?? null,
            status: input.status,
            twoFactorEmail: input.twoFactorEmail,
            roleId: input.primaryRoleId ? BigInt(input.primaryRoleId) : null,
        };
        const userId = await this.withUniqueHandle(username, async () => this.prisma.$transaction(async (tx) => {
            const user = input.id
                ? await tx.user.update({ where: { id: BigInt(input.id) }, data })
                : await tx.user.create({
                    data: {
                        ...data,
                        timezone: (0, country_timezone_1.timezoneForCountry)(data.countryCode),
                    },
                });
            if (input.roleIds) {
                const want = new Set(input.roleIds.map((r) => BigInt(r)));
                if (data.roleId)
                    want.add(data.roleId);
                const have = new Set((await tx.userRole.findMany({
                    where: { userId: user.id },
                    select: { roleId: true },
                })).map((r) => r.roleId));
                const toAdd = [...want].filter((r) => !have.has(r));
                const toRemove = [...have].filter((r) => !want.has(r));
                const touched = [...toAdd, ...toRemove];
                const agencyIds = touched.length
                    ? (await tx.role.findMany({ where: { id: { in: touched }, scope: 'agency' }, select: { id: true } })).map((r) => r.id)
                    : [];
                const grantsAgency = toAdd.some((r) => agencyIds.includes(r));
                const dropsAgency = toRemove.some((r) => agencyIds.includes(r));
                if (toRemove.length) {
                    await tx.userRole.deleteMany({
                        where: { userId: user.id, roleId: { in: toRemove } },
                    });
                }
                if (toAdd.length) {
                    await tx.userRole.createMany({
                        data: toAdd.map((roleId) => ({ userId: user.id, roleId })),
                        skipDuplicates: true,
                    });
                }
                if (grantsAgency) {
                    await tx.agency.upsert({
                        where: { userId: user.id },
                        create: { userId: user.id, active: true, createdBy: actorId ?? user.id },
                        update: { active: true },
                    });
                }
                else if (dropsAgency) {
                    await tx.agency.updateMany({ where: { userId: user.id }, data: { active: false } });
                }
            }
            return user.id;
        }));
        await this.authz.invalidateUserPerms(userId);
        const v = await this.cache.version('authz');
        await this.cache.del(`auth:v${v}:me:u${userId}`, `auth:v${v}:profile:u${userId}`, `user:label:${userId}`, `user:uname:${userId}`);
        await this.cache.bumpVersion('admincount');
        await this.cache.del('ord:agents:all');
        await this.cache.del('adm:acctmgr:all');
        this.activity.record({
            action: input.id ? 'user.updated' : 'user.created',
            entityType: 'user',
            entityId: String(userId),
            entityLabel: email,
            summary: `${input.id ? 'Updated' : 'Created'} user ${email}`,
            actorId,
            diff: {
                ...this.diff(before, { ...data, roleId: data.roleId?.toString() ?? null }),
                ...(input.roleIds
                    ? {
                        roles: [
                            before?.roles.map((r) => String(r.roleId)) ?? [],
                            input.roleIds,
                        ],
                    }
                    : {}),
            },
        });
        return String(userId);
    }
    async setUserPermissionOverrides(userId, permissionIds, actorId) {
        const uid = BigInt(userId);
        const user = await this.prisma.user.findFirst({
            where: { id: uid, deletedAt: null },
            select: { id: true, email: true },
        });
        if (!user)
            throw app_exception_1.AppException.notFound('That user does not exist.');
        const want = new Set(permissionIds.map((p) => BigInt(p)));
        const have = new Set((await this.prisma.userPermission.findMany({
            where: { userId: uid, effect: 'allow' },
            select: { permissionId: true },
        })).map((r) => r.permissionId));
        const toAdd = [...want].filter((p) => !have.has(p));
        const toRemove = [...have].filter((p) => !want.has(p));
        if (toAdd.length || toRemove.length) {
            await this.prisma.$transaction(async (tx) => {
                if (toRemove.length) {
                    await tx.userPermission.deleteMany({
                        where: { userId: uid, effect: 'allow', permissionId: { in: toRemove } },
                    });
                }
                if (toAdd.length) {
                    await tx.userPermission.createMany({
                        data: toAdd.map((permissionId) => ({
                            userId: uid,
                            permissionId,
                            effect: 'allow',
                        })),
                        skipDuplicates: true,
                    });
                }
            });
            await this.authz.invalidateUserPerms(uid);
            await this.cache.bumpVersion('admincount');
            this.activity.record({
                action: 'user.permissionOverrides.updated',
                entityType: 'user',
                entityId: userId,
                entityLabel: user.email,
                summary: `Updated permission overrides for ${user.email}`,
                actorId,
                diff: {
                    permissionOverrides: [
                        [...have].map(String),
                        [...want].map(String),
                    ],
                },
            });
        }
        return true;
    }
    async setUserActive(userId, active, actorId) {
        const uid = BigInt(userId);
        if (actorId !== null && uid === actorId) {
            throw app_exception_1.AppException.forbidden('You cannot change access for your own account.');
        }
        const target = await this.prisma.user.findFirst({
            where: { id: uid, deletedAt: null },
            select: {
                id: true,
                email: true,
                username: true,
                active: true,
                roles: { select: { role: { select: { key: true, scope: true } } } },
            },
        });
        if (!target)
            throw app_exception_1.AppException.notFound('That user does not exist.');
        await this.assertOutranks(actorId, target.roles);
        if (target.active === active)
            return true;
        await this.prisma.user.update({
            where: { id: uid },
            data: { active },
        });
        if (!active)
            await this.tokens.revokeAllForUser(uid);
        await this.tokens.setAccountActiveFlag(uid, active);
        await this.authz.invalidateUserPerms(uid);
        const v = await this.cache.version('authz');
        await this.cache.del(`auth:v${v}:me:u${uid}`, `auth:v${v}:profile:u${uid}`);
        await this.cache.bumpVersion('admincount');
        await this.cache.del('ord:agents:all', 'adm:acctmgr:all');
        this.activity.record({
            action: active ? 'user.enabled' : 'user.disabled',
            entityType: 'user',
            entityId: String(uid),
            entityLabel: target.email,
            summary: `${active ? 'Enabled' : 'Disabled'} account ${target.email}`,
            actorId,
            diff: { active: [!active, active] },
        });
        void this.notifications.emit({
            type: active ? 'user.enabled' : 'user.disabled',
            entityType: 'user',
            entityId: uid,
            title: `Account ${active ? 'enabled' : 'disabled'} · @${target.username}`,
            body: active
                ? 'Sign-in restored.'
                : 'Signed out everywhere; new logins blocked.',
            data: { userId: String(uid), username: target.username, active },
            actorId,
        });
        return true;
    }
    async assignAccountManager(actorId, userIds, managerId) {
        if (managerId !== null) {
            const mgr = await this.prisma.user.findFirst({
                where: {
                    id: managerId,
                    deletedAt: null,
                    active: true,
                    roles: {
                        some: {
                            role: {
                                key: { in: ['moderation', 'admin', 'super-admin', 'developer'] },
                            },
                        },
                    },
                },
                select: { id: true },
            });
            if (!mgr) {
                throw app_exception_1.AppException.validation('That user is not an eligible account manager.');
            }
            userIds = userIds.filter((id) => id !== managerId);
        }
        const targets = await this.prisma.user.findMany({
            where: {
                id: { in: userIds },
                deletedAt: null,
                roles: { some: { role: { scope: 'user' } } },
            },
            select: { id: true },
        });
        const targetIds = targets.map((t) => t.id);
        if (targetIds.length === 0)
            return 0;
        const affected = await this.prisma.user.updateMany({
            where: { id: { in: targetIds } },
            data: { accountManagerId: managerId },
        });
        if (affected.count > 0) {
            await this.cache.bumpVersion('admincount');
            const label = managerId === null
                ? null
                : (await this.prisma.user.findUnique({
                    where: { id: managerId },
                    select: { firstName: true, lastName: true, username: true },
                }));
            const targetLabel = label
                ? `${label.firstName} ${label.lastName}`.trim() || label.username
                : null;
            for (const id of targetIds) {
                this.activity.record({
                    action: managerId === null
                        ? 'user.account_manager_cleared'
                        : 'user.account_manager_assigned',
                    entityType: 'user',
                    entityId: String(id),
                    entityLabel: String(id),
                    summary: managerId === null
                        ? 'Account manager cleared'
                        : `Account manager set to ${targetLabel ?? `user ${managerId}`}`,
                    diff: {
                        accountManagerId: [
                            null,
                            managerId === null ? null : managerId.toString(),
                        ],
                    },
                    actorId,
                });
            }
        }
        return affected.count;
    }
    async setUserPassword(userId, newPassword, actorId) {
        const argon2 = await import('argon2');
        const uid = BigInt(userId);
        const hash = await argon2.hash(newPassword);
        const user = await this.prisma.user.findFirst({
            where: { id: uid, deletedAt: null },
            select: { email: true },
        });
        if (!user)
            throw app_exception_1.AppException.notFound('User not found.');
        await this.prisma.user.update({ where: { id: uid }, data: { password: hash } });
        const v = await this.cache.version('authz');
        await this.cache.del(`auth:v${v}:me:u${uid}`);
        this.activity.record({
            action: 'user.password_changed',
            entityType: 'user',
            entityId: userId,
            entityLabel: user.email,
            summary: `Admin set password for ${user.email}`,
            actorId,
        });
    }
    async assertOutranks(actorId, targetRoles) {
        if (actorId === null)
            return;
        const actorRoles = await this.prisma.userRole.findMany({
            where: { userId: actorId },
            select: { role: { select: { key: true, scope: true } } },
        });
        (0, rank_1.assertActorOutranksTarget)(actorId, actorRoles, targetRoles);
    }
    async mintAccessLink(userId, actorId) {
        const uid = BigInt(userId);
        if (uid === actorId) {
            throw app_exception_1.AppException.forbidden('You cannot mint an access link for your own account.');
        }
        const target = await this.prisma.user.findFirst({
            where: { id: uid, deletedAt: null },
            select: {
                id: true,
                email: true,
                username: true,
                active: true,
                status: true,
                roles: { select: { role: { select: { key: true, scope: true } } } },
            },
        });
        if (!target)
            throw app_exception_1.AppException.notFound('That user does not exist.');
        await this.assertOutranks(actorId, target.roles);
        if (!target.active ||
            target.status === 'suspended' ||
            target.status === 'banned') {
            throw app_exception_1.AppException.forbidden('That account is disabled or banned. Re-enable it before issuing an access link.');
        }
        const raw = (0, access_link_1.newAccessToken)();
        const tokenHash = (0, access_link_1.hashAccessToken)(raw);
        const expiresAt = new Date(Date.now() + access_link_1.ACCESS_LINK_TTL_SEC * 1000);
        const stale = await this.prisma.accessLink.findMany({
            where: { targetUserId: uid, consumedAt: null },
            select: { id: true, tokenHash: true },
        });
        if (stale.length) {
            await this.prisma.accessLink.deleteMany({
                where: { id: { in: stale.map((s) => s.id) } },
            });
            await this.cache.del(...stale.map((s) => `access:link:${s.tokenHash}`));
        }
        const link = await this.prisma.accessLink.create({
            data: { targetUserId: uid, createdBy: actorId, tokenHash, expiresAt },
            select: { id: true },
        });
        await this.cache.set((0, access_link_1.accessLinkRedisKey)(raw), {
            linkId: link.id.toString(),
            targetUserId: uid.toString(),
            createdBy: actorId.toString(),
        }, access_link_1.ACCESS_LINK_TTL_SEC);
        this.activity.record({
            action: 'user.access_link_minted',
            entityType: 'user',
            entityId: String(uid),
            entityLabel: target.email,
            summary: `Minted a 5-minute access link for ${target.email}`,
            actorId,
        });
        const base = this.config.get('frontendOrigins')?.[0] ??
            'http://localhost:3000';
        return (0, access_link_1.buildAccessLinkUrl)(base, raw);
    }
    normalizeUsername(raw) {
        const v = raw.trim().toLowerCase();
        if (v.length < 3) {
            throw app_exception_1.AppException.validation('A handle needs at least 3 characters.');
        }
        if (!/^[a-z0-9][a-z0-9._-]*$/.test(v)) {
            throw app_exception_1.AppException.validation('A handle may use letters, numbers, dots, underscores and hyphens, and must start with a letter or number.');
        }
        return v;
    }
    async deriveUsername(email) {
        const base = email
            .split('@')[0]
            .toLowerCase()
            .replace(/[^a-z0-9._-]/g, '')
            .replace(/^[^a-z0-9]+/, '')
            .slice(0, 40) || 'user';
        const taken = await this.prisma.user.findUnique({
            where: { username: base },
            select: { id: true },
        });
        if (!taken)
            return base;
        return `${base}${Date.now().toString(36).slice(-4)}`;
    }
    async withUniqueHandle(username, run) {
        try {
            return await run();
        }
        catch (e) {
            if (e instanceof client_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                const target = String(e.meta?.target ?? '');
                if (target.includes('username')) {
                    throw app_exception_1.AppException.conflict(`The handle “${username}” is taken.`);
                }
            }
            throw e;
        }
    }
};
exports.AdminCrudService = AdminCrudService;
exports.AdminCrudService = AdminCrudService = AdminCrudService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService,
        activity_service_1.ActivityService,
        storefront_publisher_service_1.StorefrontPublisherService,
        notifications_service_1.NotificationsService,
        token_service_1.TokenService,
        geo_service_1.GeoService,
        config_1.ConfigService])
], AdminCrudService);
//# sourceMappingURL=admin.crud.service.js.map