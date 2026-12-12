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
var OrderIngestService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderIngestService = exports.IntakeRetryable = exports.IntakeTerminal = void 0;
const order_money_rollup_service_1 = require("./order-money-rollup.service");
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const geo_service_1 = require("../geo/geo.service");
const activity_service_1 = require("../activity/activity.service");
const signals_service_1 = require("../signals/signals.service");
const order_create_service_1 = require("./order-create.service");
const order_intake_1 = require("./order-intake");
const drop_phases_1 = require("./drop-phases");
const phone_1 = require("./phone");
const orders_cache_1 = require("./orders.cache");
const adapters_1 = require("../integrations/adapters");
class IntakeTerminal extends Error {
}
exports.IntakeTerminal = IntakeTerminal;
class IntakeRetryable extends Error {
}
exports.IntakeRetryable = IntakeRetryable;
const clip = (v, n) => {
    const s = (v ?? '').trim();
    return s === '' ? null : s.slice(0, n);
};
const errMsg = (e) => e instanceof Error ? e.message : String(e);
let OrderIngestService = class OrderIngestService {
    static { OrderIngestService_1 = this; }
    db;
    creates;
    geo;
    cache;
    activity;
    signals;
    rollup;
    static logger = new common_1.Logger(OrderIngestService_1.name);
    static TX_TIMEOUT_MS = 30_000;
    static TX_MAX_WAIT_MS = 10_000;
    constructor(db, creates, geo, cache, activity, signals, rollup) {
        this.db = db;
        this.creates = creates;
        this.geo = geo;
        this.cache = cache;
        this.activity = activity;
        this.signals = signals;
        this.rollup = rollup;
    }
    async run(job, opts = {}) {
        const body = (0, adapters_1.parseJsonObject)(job.rawPayload);
        if (!body)
            throw new IntakeTerminal('payload is not a JSON object');
        const integ = await this.db.integration.findFirst({
            where: { id: job.integrationId, deletedAt: null },
            select: {
                id: true,
                userId: true,
                countryId: true,
                feeProfileId: true,
                market: true,
                status: true,
                verifiedAt: true,
                feeProfile: { select: { operation: true, public: true } },
                type: true,
                label: true,
                shopify: { select: { storefrontUrl: true, storeName: true } },
                easyOrder: { select: { storefrontUrl: true, storeName: true } },
                salla: { select: { storefrontUrl: true, storeName: true } },
                lightfunnels: { select: { storefrontUrl: true, storeName: true } },
                custom: { select: { document: true, platformUrl: true, platformName: true } },
                googleSheet: {
                    select: {
                        columnMapping: true,
                        spreadsheetId: true,
                        sheetName: true,
                        spreadsheetTitle: true,
                    },
                },
            },
        });
        if (!integ)
            throw new IntakeTerminal('integration no longer exists');
        if (!integ.status && integ.verifiedAt) {
            throw new IntakeTerminal('integration is paused');
        }
        const op = integ.feeProfileId
            ? (integ.feeProfile?.operation ?? null)
            : null;
        const type = op === 'call_center' || op === 'logistic' || op === 'full_operation'
            ? op
            : 'drop_shipping';
        const feeProfileId = type === 'drop_shipping' ? null : integ.feeProfileId;
        const dropProfileId = type === 'drop_shipping' &&
            integ.feeProfile?.operation === 'dropshipping' &&
            integ.feeProfile.public === false
            ? integ.feeProfileId
            : null;
        const merchantId = integ.userId;
        const wantSaleType = (0, order_intake_1.saleTypeFor)(type);
        if (integ.market !== wantSaleType) {
            throw new IntakeTerminal(`connection market "${integ.market}" cannot produce a ${type} order`);
        }
        const canonical = this.adapt(job.source, body, this.headers(job), integ);
        if (job.source === 'google_sheet' ||
            job.source === 'excel' ||
            job.source === 'custom' ||
            job.source === 'partner_rest') {
            OrderIngestService_1.assertRequired(canonical);
        }
        let ctx;
        try {
            ctx = await this.creates.resolveContext(type, merchantId, integ.countryId, feeProfileId, dropProfileId);
        }
        catch (e) {
            throw new IntakeRetryable(errMsg(e));
        }
        let phone;
        try {
            phone = (0, phone_1.normalisePhoneLoose)(canonical.phone ?? '', canonical.phoneCodeHint || ctx.dialCode, await this.geo.knownDialCodes());
        }
        catch (e) {
            if (e instanceof phone_1.PhoneError) {
                throw new IntakeTerminal(`unusable phone number: ${e.message}`);
            }
            throw e;
        }
        const cities = await this.geo.cities(integ.countryId);
        const cityByName = new Map();
        for (const c of cities) {
            cityByName.set(c.nameEn.trim().toLowerCase(), {
                id: c.id,
                name: c.nameEn,
            });
            cityByName.set(c.nameAr.trim().toLowerCase(), {
                id: c.id,
                name: c.nameEn,
            });
        }
        const rawCity = (canonical.city ?? '').trim();
        const cityMatch = rawCity
            ? cityByName.get(rawCity.toLowerCase())
            : undefined;
        const wantedCodes = [
            ...new Set(canonical.lines
                .map((l) => l.sku)
                .filter((s) => !!s && s.trim() !== '')),
        ];
        if (wantedCodes.length === 0) {
            throw new IntakeTerminal('payload has no resolvable product lines');
        }
        const skuRows = await this.db.productSku.findMany({
            where: {
                skuList: { code: { in: wantedCodes } },
                deletedAt: null,
                saleType: wantSaleType,
                merchantKey: ctx.shape.merchantKey,
                countryId: integ.countryId,
                active: true,
            },
            select: {
                id: true,
                productId: true,
                skuList: { select: { code: true } },
                traderPrice: true,
            },
        });
        const byCode = new Map(skuRows.map((s) => [s.skuList.code, s]));
        const merged = new Map();
        for (const line of canonical.lines) {
            if (!line.sku)
                continue;
            const sku = byCode.get(line.sku);
            if (!sku) {
                throw new IntakeRetryable(`SKU "${line.sku}" was not found in the ${wantSaleType} catalogue for ` +
                    `this connection's country, or is inactive/deleted. ` +
                    `Publish or activate it, then retry.`);
            }
            if (wantSaleType === 'dropshipping' && sku.traderPrice === null) {
                throw new IntakeTerminal(`SKU "${line.sku}" has no trader price`);
            }
            const k = sku.id.toString();
            const existing = merged.get(k);
            if (existing)
                existing.qty += line.quantity;
            else {
                merged.set(k, {
                    skuId: sku.id,
                    productId: sku.productId,
                    qty: line.quantity,
                    unitCost: sku.traderPrice ?? new generated_1.Prisma.Decimal(0),
                });
            }
        }
        if (merged.size === 0) {
            throw new IntakeTerminal('no product line resolved to a stocked SKU');
        }
        const codRaw = (canonical.codAmount ?? '0').replace(/[, ]/g, '');
        const cod = /^\d+(\.\d{1,2})?$/.test(codRaw)
            ? new generated_1.Prisma.Decimal(codRaw)
            : new generated_1.Prisma.Decimal(0);
        const primaryCost = ctx.shape.deductCost
            ? [...merged.values()].reduce((acc, l) => acc.add(l.unitCost.mul(l.qty)), new generated_1.Prisma.Decimal(0))
            : new generated_1.Prisma.Decimal(0);
        let lat = null;
        let lng = null;
        try {
            lat = order_create_service_1.OrderCreateService.coordinate(canonical.lat, 90, 'Latitude');
            lng = order_create_service_1.OrderCreateService.coordinate(canonical.lng, 180, 'Longitude');
            if ((lat === null) !== (lng === null)) {
                lat = null;
                lng = null;
            }
        }
        catch {
            lat = null;
            lng = null;
        }
        const openDup = await this.db.order.findFirst({
            where: { openPhoneKey: phone.e164 },
            select: { id: true },
        });
        const name = (canonical.clientName ?? '').trim().slice(0, 120) || 'Unknown customer';
        const address = clip(canonical.address, 500);
        const nationalAddress = clip(canonical.nationalAddress, 190);
        const note = clip(canonical.note, 1000);
        const extra = {
            source: canonical.provenance.source,
        };
        for (const [k, v] of Object.entries(canonical.extras)) {
            if (v)
                extra[k] = String(v).slice(0, 500);
        }
        const integrationName = (integ.shopify?.storeName ??
            integ.easyOrder?.storeName ??
            integ.salla?.storeName ??
            integ.lightfunnels?.storeName ??
            integ.custom?.platformName ??
            integ.googleSheet?.spreadsheetTitle ??
            integ.googleSheet?.sheetName ??
            integ.label ??
            '').trim();
        if (integrationName)
            extra.integration_name = integrationName.slice(0, 190);
        extra.integration_type = String(integ.type);
        if (canonical.provenance.storeUrl)
            extra.store_url = canonical.provenance.storeUrl.slice(0, 500);
        if (canonical.provenance.utmSource)
            extra.utm_source = canonical.provenance.utmSource.slice(0, 190);
        if (canonical.provenance.externalRef)
            extra.external_ref = canonical.provenance.externalRef.slice(0, 190);
        if (openDup)
            extra.duplicate_of = openDup.id.toString();
        if (opts.dryRun) {
            return { orderId: '' };
        }
        const created = await this.db.$transaction(async (tx) => {
            const clientId = await order_create_service_1.OrderCreateService.upsertClient(tx, phone, {
                name,
                countryId: ctx.countryId,
                cityId: cityMatch?.id ?? null,
                areaId: null,
                address,
                nationalAddress,
                note,
                lat,
                lng,
            });
            const free = (await this.creates.grantFeeFree(tx, ctx.merchantId, 1)) > 0;
            const order = await tx.order.create({
                data: {
                    reference: canonical.provenance.externalRef
                        ? canonical.provenance.externalRef.slice(0, 190)
                        : null,
                    type,
                    status: ctx.shape.status,
                    dispatchStage: ctx.shape.dispatchStage,
                    countryId: ctx.countryId,
                    currencyCode: ctx.currencyCode,
                    exchangeRate: ctx.exchangeRate,
                    merchantId: ctx.merchantId,
                    merchantKey: ctx.shape.merchantKey,
                    feeProfileId: ctx.feeProfileId,
                    feePayerId: ctx.feePayerId ?? null,
                    ...(0, drop_phases_1.dropColumns)(ctx.dropProfile),
                    stockManaged: ctx.shape.stockManaged,
                    financeManaged: ctx.shape.financeManaged,
                    deductCost: ctx.shape.deductCost,
                    feeFree: free,
                    integrationId: integ.id,
                    extraJson: extra,
                    clientId,
                    clientName: name,
                    clientPhone: phone.national,
                    clientPhoneCode: phone.code,
                    clientPhoneE164: phone.e164,
                    clientCityId: cityMatch?.id ?? null,
                    clientAreaId: null,
                    clientCity: cityMatch?.name ?? (rawCity ? rawCity.slice(0, 120) : null),
                    clientAddress: address,
                    clientNationalAddress: nationalAddress,
                    clientNote: note,
                    clientLat: lat,
                    clientLng: lng,
                    primaryTotal: cod,
                    finalTotal: cod,
                    grandTotal: cod,
                    primaryCostTotal: primaryCost,
                },
                select: { id: true },
            });
            await tx.orderItem.createMany({
                data: [...merged.values()].map((l) => ({
                    orderId: order.id,
                    skuId: l.skuId,
                    productId: l.productId,
                    kind: 'primary',
                    merchantKey: ctx.shape.merchantKey,
                    qty: l.qty,
                    unitCost: l.unitCost,
                    unitPrice: null,
                    rateBp: 0,
                    lineTotal: new generated_1.Prisma.Decimal(0),
                })),
            });
            if (job.id !== 0n) {
                await tx.integrationIntakeJob.update({
                    where: { id: job.id },
                    data: { status: 'done', orderId: order.id, lastError: null },
                });
            }
            return order;
        }, {
            timeout: OrderIngestService_1.TX_TIMEOUT_MS,
            maxWait: OrderIngestService_1.TX_MAX_WAIT_MS,
        });
        void this.cache.bumpVersion(orders_cache_1.ORDER_COUNTS_NS);
        void (0, orders_cache_1.noteOrderCountry)(this.cache, ctx.countryId, ctx.merchantId);
        await (0, orders_cache_1.bumpOrderViews)(this.cache);
        void this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS);
        void this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
        void this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
        this.rollup.touch([created.id]);
        this.activity.record({
            action: 'order.created',
            entityType: 'order',
            entityId: created.id,
            entityLabel: String(created.id),
            summary: `${canonical.provenance.source} order for ${name}`,
            actorId: null,
            actorLabel: `Integration ${integ.id}`,
        });
        void this.signals.recordIfExternal('order', null, {
            entityId: created.id,
            label: String(created.id),
            origin: 'integration',
            ownerId: ctx.merchantId,
        });
        OrderIngestService_1.logger.log(`Integration ${integ.id}: job ${job.id} → order ${created.id} ` +
            `(${canonical.provenance.source}, ${merged.size} line(s))`);
        return { orderId: created.id.toString() };
    }
    static assertRequired(c) {
        const missing = [];
        const blank = (v) => v == null || v.trim() === '';
        if (blank(c.clientName))
            missing.push('Name');
        if (blank(c.phone))
            missing.push('Phone');
        if (blank(c.city))
            missing.push('City');
        if (blank(c.address))
            missing.push('Address');
        if (blank(c.codAmount))
            missing.push('COD Amount');
        const lines = c.lines ?? [];
        if (lines.length === 0) {
            missing.push('SKU');
        }
        else {
            lines.forEach((l, i) => {
                const n = lines.length > 1 ? ` (product ${i + 1})` : '';
                if (blank(l.sku))
                    missing.push(`SKU${n}`);
                if (!Number.isInteger(l.quantity) || l.quantity < 1) {
                    missing.push(`Pieces${n}`);
                }
            });
        }
        if (missing.length > 0) {
            throw new IntakeRetryable(`required field${missing.length === 1 ? '' : 's'} missing or empty: ` +
                `${[...new Set(missing)].join(', ')}. Fill the cell${missing.length === 1 ? '' : 's'} in the source and this row imports on the next sync.`);
        }
    }
    adapt(source, body, headers, integ) {
        switch (source) {
            case 'shopify':
                return (0, adapters_1.shopifyAdapter)(body, headers, {
                    storefrontUrl: integ.shopify?.storefrontUrl ?? null,
                });
            case 'salla':
                return (0, adapters_1.sallaAdapter)(body, {
                    storefrontUrl: integ.salla?.storefrontUrl ?? null,
                });
            case 'lightfunnels':
                return (0, adapters_1.lightfunnelsAdapter)(body, {
                    storefrontUrl: integ.lightfunnels?.storefrontUrl ?? null,
                });
            case 'easy_order':
                return (0, adapters_1.easyOrderAdapter)(body, {
                    storefrontUrl: integ.easyOrder?.storefrontUrl ?? null,
                });
            case 'custom': {
                if (!integ.custom?.document) {
                    throw new IntakeTerminal('custom connection has no mapping document');
                }
                return (0, adapters_1.customAdapter)(body, {
                    document: integ.custom.document,
                    platformUrl: integ.custom.platformUrl ?? null,
                });
            }
            case 'google_sheet':
            case 'excel': {
                if (!integ.googleSheet?.columnMapping) {
                    throw new IntakeTerminal('sheet connection has no column mapping');
                }
                return (0, adapters_1.sheetAdapter)(body, {
                    columnMapping: integ.googleSheet
                        .columnMapping,
                    sheetRef: [integ.googleSheet.spreadsheetId, integ.googleSheet.sheetName]
                        .filter(Boolean)
                        .join(' · ') || null,
                    source,
                });
            }
            case 'partner_rest': {
                const rawLines = Array.isArray(body.products)
                    ? body.products
                    : [];
                return {
                    clientName: (0, adapters_1.str)(body.name),
                    phone: (0, adapters_1.cleanPhone)(body.phone),
                    phoneCodeHint: null,
                    city: (0, adapters_1.str)(body.city),
                    area: (0, adapters_1.str)(body.area),
                    address: (0, adapters_1.str)(body.address),
                    nationalAddress: null,
                    note: null,
                    lat: null,
                    lng: null,
                    codAmount: (0, adapters_1.num)(body.amount),
                    lines: rawLines.map((li) => {
                        const line = li;
                        const qty = Number(line.quantity);
                        return {
                            sku: (0, adapters_1.str)(line.sku),
                            quantity: Number.isInteger(qty) && qty > 0 ? qty : 1,
                            unitPrice: (0, adapters_1.num)(line.price),
                        };
                    }),
                    provenance: {
                        source: 'custom',
                        storeUrl: (0, adapters_1.str)(body.store),
                        utmSource: null,
                        externalRef: (0, adapters_1.str)(body.reference),
                    },
                    extras: {},
                };
            }
        }
    }
    headers(job) {
        const h = job.headersJson;
        if (!h || typeof h !== 'object')
            return {};
        const out = {};
        for (const [k, v] of Object.entries(h)) {
            if (typeof v === 'string')
                out[k.toLowerCase()] = v;
        }
        return out;
    }
};
exports.OrderIngestService = OrderIngestService;
exports.OrderIngestService = OrderIngestService = OrderIngestService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        order_create_service_1.OrderCreateService,
        geo_service_1.GeoService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        signals_service_1.SignalsService,
        order_money_rollup_service_1.OrderMoneyRollupService])
], OrderIngestService);
//# sourceMappingURL=order-ingest.service.js.map