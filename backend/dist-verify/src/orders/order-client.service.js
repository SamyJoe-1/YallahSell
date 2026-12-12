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
var OrderClientService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderClientService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const activity_service_1 = require("../activity/activity.service");
const cache_service_1 = require("../cache/cache.service");
const geo_service_1 = require("../geo/geo.service");
const orders_cache_1 = require("./orders.cache");
const order_status_1 = require("./order-status");
const phone_1 = require("./phone");
const actor_label_service_1 = require("./actor-label.service");
const client_stats_service_1 = require("../clients/client-stats.service");
let OrderClientService = OrderClientService_1 = class OrderClientService {
    db;
    geo;
    activity;
    cache;
    actorLabels;
    clientStats;
    constructor(db, geo, activity, cache, actorLabels, clientStats) {
        this.db = db;
        this.geo = geo;
        this.activity = activity;
        this.cache = cache;
        this.actorLabels = actorLabels;
        this.clientStats = clientStats;
    }
    static coordinate(value, limit, label) {
        if (value == null || value.trim() === '')
            return null;
        if (!/^-?\d{1,3}(\.\d{1,8})?$/.test(value.trim())) {
            throw app_exception_1.AppException.validation(`${label} must be a decimal number`);
        }
        const d = new generated_1.Prisma.Decimal(value.trim());
        if (d.abs().greaterThan(limit)) {
            throw app_exception_1.AppException.validation(`${label} is outside the valid range`);
        }
        return d;
    }
    static extra(rows) {
        if (!rows || rows.length === 0)
            return generated_1.Prisma.DbNull;
        if (rows.length > 30) {
            throw app_exception_1.AppException.validation('At most 30 extra fields');
        }
        const out = {};
        for (const { key, value } of rows) {
            const k = key.trim();
            if (!k)
                continue;
            if (k.length > 60) {
                throw app_exception_1.AppException.validation('An extra field name is too long');
            }
            if (value.length > 500) {
                throw app_exception_1.AppException.validation(`"${k}" is too long (max 500)`);
            }
            out[k] = value;
        }
        return Object.keys(out).length ? out : generated_1.Prisma.DbNull;
    }
    async resolvePlace(tx, countryId, cityId, areaId) {
        if (!cityId) {
            if (areaId) {
                throw app_exception_1.AppException.validation('Pick a city before picking an area');
            }
            return { cityId: null, areaId: null, cityName: null, areaName: null };
        }
        const city = await tx.city.findFirst({
            where: { id: cityId, deletedAt: null },
            select: { id: true, countryId: true, nameEn: true },
        });
        if (!city)
            throw app_exception_1.AppException.validation('That city does not exist');
        if (city.countryId !== countryId) {
            throw app_exception_1.AppException.validation('That city is not in this order’s country');
        }
        if (!areaId) {
            return { cityId: city.id, areaId: null, cityName: city.nameEn, areaName: null };
        }
        const area = await tx.area.findFirst({
            where: { id: areaId, deletedAt: null },
            select: { id: true, cityId: true, nameEn: true },
        });
        if (!area)
            throw app_exception_1.AppException.validation('That area does not exist');
        if (area.cityId !== city.id) {
            throw app_exception_1.AppException.validation('That area is not in the selected city');
        }
        return {
            cityId: city.id,
            areaId: area.id,
            cityName: city.nameEn,
            areaName: area.nameEn,
        };
    }
    async upsertClient(tx, phone, data) {
        const shared = {
            phoneCode: phone.code,
            phoneNational: phone.national,
            ...data,
        };
        try {
            const created = await tx.client.create({
                data: { phoneE164: phone.e164, ...shared },
                select: { id: true },
            });
            return created.id;
        }
        catch (e) {
            if (!(e instanceof generated_1.Prisma.PrismaClientKnownRequestError) ||
                e.code !== 'P2002') {
                throw e;
            }
            const existing = await tx.client.update({
                where: { phoneE164: phone.e164 },
                data: shared,
                select: { id: true },
            });
            return existing.id;
        }
    }
    async update(input, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        const knownCodes = await this.geo.knownDialCodes();
        let phone;
        try {
            phone = (0, phone_1.normalisePhone)(input.phone, input.phoneCode, knownCodes);
        }
        catch (e) {
            if (e instanceof phone_1.PhoneError)
                throw app_exception_1.AppException.validation(e.message);
            throw e;
        }
        const name = input.name.trim();
        if (!name)
            throw app_exception_1.AppException.validation('Client name is required');
        if (name.length > 120) {
            throw app_exception_1.AppException.validation('Client name is too long (max 120)');
        }
        const lat = OrderClientService_1.coordinate(input.lat, 90, 'Latitude');
        const lng = OrderClientService_1.coordinate(input.lng, 180, 'Longitude');
        if ((lat === null) !== (lng === null)) {
            throw app_exception_1.AppException.validation('Latitude and longitude must be given together');
        }
        const extraJson = OrderClientService_1.extra(input.extra);
        const trimmed = (v) => {
            const s = (v ?? '').trim();
            return s === '' ? null : s;
        };
        const touchedClients = [];
        await this.db.$transaction(async (tx) => {
            touchedClients.length = 0;
            const order = await tx.order.findFirst({
                where: { id: input.orderId, deletedAt: null },
                select: {
                    id: true,
                    status: true,
                    countryId: true,
                    clientId: true,
                    clientName: true,
                    clientPhone: true,
                    clientPhoneCode: true,
                    clientPhoneE164: true,
                    clientPhoneAlt: true,
                    clientEmail: true,
                    clientCityId: true,
                    clientAreaId: true,
                    clientNationalAddress: true,
                    clientAddress: true,
                    clientNote: true,
                },
            });
            if (!order)
                throw app_exception_1.AppException.notFound('Order not found');
            if (!(0, order_status_1.itemsEditable)(order.status)) {
                throw app_exception_1.AppException.validation('This order is locked — reset it before changing the client information');
            }
            const place = await this.resolvePlace(tx, order.countryId, input.cityId ?? null, input.areaId ?? null);
            const next = {
                clientName: name,
                clientPhone: phone.national,
                clientPhoneCode: phone.code,
                clientPhoneE164: phone.e164,
                clientPhoneAlt: trimmed(input.phoneAlt),
                clientEmail: trimmed(input.email),
                clientCityId: place.cityId,
                clientAreaId: place.areaId,
                clientNationalAddress: trimmed(input.nationalAddress),
                clientAddress: trimmed(input.address),
                clientLat: lat,
                clientLng: lng,
                clientNote: trimmed(input.note),
                extraJson,
            };
            const clientId = await this.upsertClient(tx, phone, {
                name,
                email: next.clientEmail,
                phoneAlt: next.clientPhoneAlt,
                countryId: order.countryId,
                cityId: place.cityId,
                areaId: place.areaId,
                nationalAddress: next.clientNationalAddress,
                address: next.clientAddress,
                lat,
                lng,
                note: next.clientNote,
            });
            await tx.order.update({
                where: { id: order.id },
                data: { ...next, clientId },
            });
            touchedClients.push(order.clientId, clientId);
            const diff = {};
            const note = (field, before, after) => {
                const b = before == null ? null : String(before);
                const a = after == null ? null : String(after);
                if (b !== a)
                    diff[field] = [b, a];
            };
            note('name', order.clientName, next.clientName);
            note('phone', order.clientPhoneE164 || order.clientPhone, next.clientPhoneE164);
            note('phoneAlt', order.clientPhoneAlt, next.clientPhoneAlt);
            note('email', order.clientEmail, next.clientEmail);
            note('city', order.clientCityId, place.cityId);
            note('area', order.clientAreaId, place.areaId);
            note('nationalAddress', order.clientNationalAddress, next.clientNationalAddress);
            note('address', order.clientAddress, next.clientAddress);
            note('note', order.clientNote, next.clientNote);
            if (Object.keys(diff).length > 0) {
                this.activity.record({
                    action: 'order.client_updated',
                    entityType: 'order',
                    entityId: order.id,
                    entityLabel: String(order.id),
                    summary: `Updated client information (${Object.keys(diff).join(', ')})`,
                    diff,
                    actorId,
                    actorLabel,
                });
            }
        });
        this.clientStats.touchClients(touchedClients);
        await this.cache.del((0, orders_cache_1.orderCacheKey)(input.orderId), (0, orders_cache_1.orderFinKey)(input.orderId));
        await (0, orders_cache_1.bumpOrderViews)(this.cache);
        await this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
        await this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
    }
};
exports.OrderClientService = OrderClientService;
exports.OrderClientService = OrderClientService = OrderClientService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        geo_service_1.GeoService,
        activity_service_1.ActivityService,
        cache_service_1.CacheService,
        actor_label_service_1.ActorLabelService,
        client_stats_service_1.ClientStatsService])
], OrderClientService);
//# sourceMappingURL=order-client.service.js.map