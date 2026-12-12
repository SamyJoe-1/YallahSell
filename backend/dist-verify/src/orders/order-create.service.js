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
var OrderCreateService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderCreateService = void 0;
const in_house_merchants_service_1 = require("../settings/in-house-merchants.service");
const order_money_rollup_service_1 = require("./order-money-rollup.service");
const common_1 = require("@nestjs/common");
const order_mutations_service_1 = require("./order-mutations.service");
const fee_waiver_service_1 = require("./fee-waiver.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const activity_service_1 = require("../activity/activity.service");
const cache_service_1 = require("../cache/cache.service");
const geo_service_1 = require("../geo/geo.service");
const actor_label_service_1 = require("./actor-label.service");
const signals_service_1 = require("../signals/signals.service");
const phone_1 = require("./phone");
const order_intake_1 = require("./order-intake");
const drop_phases_1 = require("./drop-phases");
const orders_cache_1 = require("./orders.cache");
let OrderCreateService = OrderCreateService_1 = class OrderCreateService {
    db;
    geo;
    cache;
    activity;
    actorLabels;
    signals;
    rollup;
    inHouse;
    mutations;
    feeWaiver;
    constructor(db, geo, cache, activity, actorLabels, signals, rollup, inHouse, mutations, feeWaiver) {
        this.db = db;
        this.geo = geo;
        this.cache = cache;
        this.activity = activity;
        this.actorLabels = actorLabels;
        this.signals = signals;
        this.rollup = rollup;
        this.inHouse = inHouse;
        this.mutations = mutations;
        this.feeWaiver = feeWaiver;
    }
    grantFeeFree(tx, merchantId, n) {
        return this.feeWaiver.grant(tx, merchantId, n);
    }
    logger = new common_1.Logger(OrderCreateService_1.name);
    async coldAssignment(merchantId, actorId) {
        return (await this.inHouse.includes(merchantId))
            ? { agentId: actorId, assignedAt: new Date() }
            : {};
    }
    async resolveContext(type, merchantId, countryId, feeProfileId, dropProfileId = null) {
        if (dropProfileId && type !== 'drop_shipping') {
            throw app_exception_1.AppException.validation('A private drop-shipping profile only applies to drop-shipping orders.');
        }
        if ((0, order_intake_1.needsFeeProfile)(type) && !feeProfileId) {
            throw app_exception_1.AppException.validation('Pick a fee profile — it is what prices this kind of work.');
        }
        if (!(0, order_intake_1.needsFeeProfile)(type) && feeProfileId) {
            throw app_exception_1.AppException.validation('A drop-shipping order is billed by us and takes no fee profile.');
        }
        const [country, merchant, profile, dialCode] = await Promise.all([
            this.db.country.findFirst({
                where: { id: countryId, active: true, deletedAt: null },
                select: { id: true, currencyCode: true, exchangeRate: true },
            }),
            this.db.users.findFirst({
                where: { id: merchantId, deleted_at: null },
                select: { id: true, first_name: true, last_name: true, username: true },
            }),
            feeProfileId
                ? this.db.profileFee.findFirst({
                    where: { id: feeProfileId, agencyId: null },
                    select: {
                        id: true,
                        countryId: true,
                        operation: true,
                        public: true,
                        inventory: true,
                        payment: true,
                        deductCost: true,
                    },
                })
                : Promise.resolve(null),
            this.geo.dialCodeFor(countryId),
        ]);
        if (!country)
            throw app_exception_1.AppException.validation('That country is not available.');
        if (!merchant)
            throw app_exception_1.AppException.validation('That merchant does not exist.');
        if (feeProfileId) {
            if (!profile)
                throw app_exception_1.AppException.validation('That fee profile does not exist.');
            if (profile.countryId !== countryId) {
                throw app_exception_1.AppException.validation('That fee profile belongs to a different country.');
            }
            if (profile.operation !== type) {
                throw app_exception_1.AppException.validation('That fee profile prices a different kind of operation.');
            }
        }
        let dropProfile = dropProfileId
            ? await this.vetDropProfile(dropProfileId, countryId)
            : null;
        let effectiveProfile = profile;
        const agency = await this.activeAgencyOf(merchantId);
        const agencyId = agency?.id ?? null;
        if (agencyId !== null && merchantId !== agencyId) {
            if (type !== 'drop_shipping') {
                if (profile && profile.public) {
                    const ap = await this.agencyProfileFor(agencyId, countryId, type);
                    if (ap)
                        effectiveProfile = ap;
                }
            }
            else if (!dropProfile) {
                const ap = await this.agencyProfileFor(agencyId, countryId, 'dropshipping');
                if (ap)
                    dropProfile = await this.vetDropProfile(ap.id, countryId, true);
            }
        }
        let shape;
        try {
            shape = (0, order_intake_1.orderShape)(type, merchantId, effectiveProfile);
        }
        catch (e) {
            if (e instanceof order_intake_1.IntakeError)
                throw app_exception_1.AppException.validation(e.message);
            throw e;
        }
        return {
            countryId: country.id,
            currencyCode: country.currencyCode,
            exchangeRate: country.exchangeRate,
            dialCode,
            merchantId: merchant.id,
            merchantLabel: `#${merchant.id}`,
            feeProfileId: effectiveProfile?.id ?? null,
            feePayerId: agency && agency.billing && merchantId !== agency.id ? agency.id : null,
            dropProfile,
            shape,
        };
    }
    async activeAgencyOf(merchantId) {
        const rows = await this.db.$queryRaw `
      SELECT u.agency_id, a.billing_on_agency AS billing FROM users u
        JOIN agencies a ON a.user_id = u.agency_id AND a.active = 1
       WHERE u.id = ${merchantId} AND u.agency_id IS NOT NULL LIMIT 1`;
        return rows.length
            ? { id: BigInt(rows[0].agency_id), billing: Number(rows[0].billing) === 1 }
            : null;
    }
    async agencyProfileFor(agencyId, countryId, operation) {
        return this.db.profileFee.findFirst({
            where: { agencyId, countryId, operation },
            select: {
                id: true,
                countryId: true,
                operation: true,
                public: true,
                inventory: true,
                payment: true,
                deductCost: true,
            },
        });
    }
    async vetDropProfile(id, countryId, allowAgency = false) {
        const p = await this.db.profileFee.findFirst({
            where: allowAgency ? { id } : { id, agencyId: null },
            select: {
                id: true,
                countryId: true,
                operation: true,
                public: true,
                callCenterOn: true,
                logisticOn: true,
            },
        });
        if (!p)
            throw app_exception_1.AppException.validation('That fee profile does not exist.');
        if (p.operation !== 'dropshipping' || p.public) {
            throw app_exception_1.AppException.validation('Only a private drop-shipping profile can be attached to a drop-shipping order.');
        }
        if (p.countryId !== countryId) {
            throw app_exception_1.AppException.validation('That fee profile belongs to a different country.');
        }
        const phases = { callCenterOn: p.callCenterOn, logisticOn: p.logisticOn };
        if (!(0, drop_phases_1.phasesValid)(phases)) {
            throw app_exception_1.AppException.validation('That fee profile has both phases switched off.');
        }
        if (!p.logisticOn) {
            throw app_exception_1.AppException.validation('Call-center-only drop-shipping profiles are not supported yet.');
        }
        return { id: p.id, ...phases };
    }
    async feeProfiles(type, countryId) {
        if (!(0, order_intake_1.needsFeeProfile)(type)) {
            const rows = await this.db.profileFee.findMany({
                where: { countryId, operation: 'dropshipping', public: false, agencyId: null },
                select: { id: true, name: true, public: true, inventory: true, payment: true },
                orderBy: { name: 'asc' },
            });
            return rows.map((r) => ({
                id: r.id,
                name: r.name,
                isPublic: r.public,
                inventory: r.inventory,
                payment: r.payment,
            }));
        }
        const rows = await this.db.profileFee.findMany({
            where: { countryId, operation: type, agencyId: null },
            select: {
                id: true,
                name: true,
                public: true,
                inventory: true,
                payment: true,
            },
            orderBy: [{ public: 'desc' }, { name: 'asc' }],
        });
        return rows.map((r) => ({
            id: r.id,
            name: r.name,
            isPublic: r.public,
            inventory: r.inventory,
            payment: r.payment,
        }));
    }
    async feeProfileScope(id) {
        return this.db.profileFee.findUnique({
            where: { id },
            select: { id: true, countryId: true, operation: true },
        });
    }
    static async upsertClient(tx, phone, data) {
        const shared = {
            phoneCode: phone.code,
            phoneNational: phone.national,
            name: data.name,
            countryId: data.countryId,
            cityId: data.cityId,
            areaId: data.areaId,
            address: data.address,
            nationalAddress: data.nationalAddress ?? null,
            note: data.note ?? null,
            lat: data.lat,
            lng: data.lng,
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
    static coordinate(value, limit, label) {
        if (value == null || String(value).trim() === '')
            return null;
        const s = String(value).trim();
        if (!/^-?\d{1,3}(\.\d{1,8})?$/.test(s)) {
            throw app_exception_1.AppException.validation(`${label} must be a decimal number`);
        }
        const d = new generated_1.Prisma.Decimal(s);
        if (d.abs().greaterThan(limit)) {
            throw app_exception_1.AppException.validation(`${label} is outside the valid range`);
        }
        return d;
    }
    static assertCoordinatePair(lat, lng) {
        if ((lat === null) !== (lng === null)) {
            throw app_exception_1.AppException.validation('Latitude and longitude must be given together');
        }
    }
    async resolvePlace(tx, countryId, cityId, areaId) {
        if (!cityId) {
            if (areaId)
                throw app_exception_1.AppException.validation('Pick a city before picking an area');
            return { cityId: null, areaId: null, cityName: null };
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
        if (!areaId)
            return { cityId: city.id, areaId: null, cityName: city.nameEn };
        const area = await tx.area.findFirst({
            where: { id: areaId, deletedAt: null },
            select: { id: true, cityId: true },
        });
        if (!area)
            throw app_exception_1.AppException.validation('That area does not exist');
        if (area.cityId !== city.id) {
            throw app_exception_1.AppException.validation('That area is not in the selected city');
        }
        return { cityId: city.id, areaId: area.id, cityName: city.nameEn };
    }
    async create(input, actorId) {
        const name = input.clientName.trim();
        if (!name)
            throw app_exception_1.AppException.validation('Client name is required');
        if (name.length > 120) {
            throw app_exception_1.AppException.validation('Client name is too long (max 120)');
        }
        const [ctx, knownCodes, actorLabel] = await Promise.all([
            this.resolveContext(input.type, input.merchantId, input.countryId, input.feeProfileId ?? null, input.dropProfileId ?? null),
            this.geo.knownDialCodes(),
            this.actorLabels.labelFor(actorId),
        ]);
        let phone;
        try {
            phone = (0, phone_1.normalisePhone)(input.phone, input.phoneCode || ctx.dialCode, knownCodes);
        }
        catch (e) {
            if (e instanceof phone_1.PhoneError)
                throw app_exception_1.AppException.validation(e.message);
            throw e;
        }
        const lat = OrderCreateService_1.coordinate(input.lat, 90, 'Latitude');
        const lng = OrderCreateService_1.coordinate(input.lng, 180, 'Longitude');
        OrderCreateService_1.assertCoordinatePair(lat, lng);
        const trimmed = (v) => {
            const s = (v ?? '').trim();
            return s === '' ? null : s;
        };
        const address = trimmed(input.address);
        if (address && address.length > 500) {
            throw app_exception_1.AppException.validation('Address is too long (max 500)');
        }
        const nationalAddress = trimmed(input.nationalAddress);
        if (nationalAddress && nationalAddress.length > 190) {
            throw app_exception_1.AppException.validation('National address is too long (max 190)');
        }
        const cold = await this.coldAssignment(ctx.merchantId, actorId);
        const created = await this.db.$transaction(async (tx) => {
            const place = await this.resolvePlace(tx, ctx.countryId, input.cityId ?? null, input.areaId ?? null);
            const clientId = await OrderCreateService_1.upsertClient(tx, phone, {
                name,
                countryId: ctx.countryId,
                cityId: place.cityId,
                areaId: place.areaId,
                address,
                nationalAddress,
                lat,
                lng,
            });
            const free = (await this.grantFeeFree(tx, ctx.merchantId, 1)) > 0;
            return tx.order.create({
                data: {
                    type: input.type,
                    status: ctx.shape.status,
                    dispatchStage: ctx.shape.dispatchStage,
                    countryId: ctx.countryId,
                    currencyCode: ctx.currencyCode,
                    exchangeRate: ctx.exchangeRate,
                    merchantId: ctx.merchantId,
                    merchantKey: ctx.shape.merchantKey,
                    ...cold,
                    feeProfileId: ctx.feeProfileId,
                    feePayerId: ctx.feePayerId ?? null,
                    ...(0, drop_phases_1.dropColumns)(ctx.dropProfile),
                    stockManaged: ctx.shape.stockManaged,
                    financeManaged: ctx.shape.financeManaged,
                    deductCost: ctx.shape.deductCost,
                    feeFree: free,
                    clientId,
                    clientName: name,
                    clientPhone: phone.national,
                    clientPhoneCode: phone.code,
                    clientPhoneE164: phone.e164,
                    clientCityId: place.cityId,
                    clientAreaId: place.areaId,
                    clientCity: place.cityName,
                    clientAddress: address,
                    clientNationalAddress: nationalAddress,
                    clientLat: lat,
                    clientLng: lng,
                },
                select: { id: true },
            });
        });
        this.activity.record({
            action: 'order.created',
            entityType: 'order',
            entityId: created.id,
            entityLabel: String(created.id),
            summary: `Created a ${input.type.replace('_', ' ')} order for ${name}`,
            actorId,
            actorLabel,
        });
        void this.cache.bumpVersion(orders_cache_1.ORDER_COUNTS_NS);
        void (0, orders_cache_1.noteOrderCountry)(this.cache, ctx.countryId, ctx.merchantId);
        await (0, orders_cache_1.bumpOrderViews)(this.cache);
        void this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS);
        void this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
        void this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
        this.rollup.touch([created.id]);
        if ('agentId' in cold) {
            try {
                await this.mutations.logContact({ orderId: created.id, channel: 'phone', result: 'answered' }, cold.agentId);
            }
            catch (e) {
                this.logger.error(`Cold order ${created.id}: auto answered-call failed: ${e.message}`);
            }
        }
        void this.signals.recordIfExternal('order', actorId, {
            entityId: created.id,
            label: String(created.id),
            origin: 'integration',
            ownerId: ctx.merchantId,
        });
        return { id: created.id.toString() };
    }
};
exports.OrderCreateService = OrderCreateService;
exports.OrderCreateService = OrderCreateService = OrderCreateService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        geo_service_1.GeoService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        actor_label_service_1.ActorLabelService,
        signals_service_1.SignalsService,
        order_money_rollup_service_1.OrderMoneyRollupService,
        in_house_merchants_service_1.InHouseMerchantsService,
        order_mutations_service_1.OrderMutationsService,
        fee_waiver_service_1.FeeWaiverService])
], OrderCreateService);
//# sourceMappingURL=order-create.service.js.map