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
var OrderImportService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderImportService = void 0;
const order_money_rollup_service_1 = require("./order-money-rollup.service");
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const activity_service_1 = require("../activity/activity.service");
const geo_service_1 = require("../geo/geo.service");
const cache_service_1 = require("../cache/cache.service");
const actor_label_service_1 = require("./actor-label.service");
const orders_cache_1 = require("./orders.cache");
const phone_1 = require("./phone");
const order_create_service_1 = require("./order-create.service");
const order_intake_1 = require("./order-intake");
const order_import_constants_1 = require("./order-import.constants");
const drop_phases_1 = require("./drop-phases");
let OrderImportService = class OrderImportService {
    static { OrderImportService_1 = this; }
    db;
    geo;
    creates;
    activity;
    actorLabels;
    cache;
    rollup;
    static TX_TIMEOUT_MS = 60_000;
    static TX_MAX_WAIT_MS = 10_000;
    constructor(db, geo, creates, activity, actorLabels, cache, rollup) {
        this.db = db;
        this.geo = geo;
        this.creates = creates;
        this.activity = activity;
        this.actorLabels = actorLabels;
        this.cache = cache;
        this.rollup = rollup;
    }
    async plan(scope, rows) {
        if (rows.length === 0) {
            throw app_exception_1.AppException.validation('The sheet has no rows.');
        }
        if (rows.length > order_import_constants_1.IMPORT_MAX_ROWS) {
            throw app_exception_1.AppException.validation(`That sheet has ${rows.length.toLocaleString()} rows. Split it into files of ${order_import_constants_1.IMPORT_MAX_ROWS.toLocaleString()} or fewer.`);
        }
        const ctx = await this.resolve(scope);
        const knownCodes = await this.geo.knownDialCodes();
        const keys = new Set();
        const planned = rows.map((r) => {
            const ref = (r.reference ?? '').trim();
            let phoneE164 = null;
            let error = null;
            try {
                phoneE164 = (0, phone_1.normalisePhoneImport)(r.mobile ?? '', ctx.dialCode, knownCodes).e164;
            }
            catch (e) {
                if (!(e instanceof phone_1.PhoneError))
                    throw e;
                error = e.message;
            }
            const groupKey = ref
                ? `r:${ref.toLowerCase()}`
                : phoneE164
                    ? `p:${phoneE164}`
                    : `x:${r.row}`;
            keys.add(groupKey);
            return { row: r.row, groupKey, phoneE164, error };
        });
        return {
            totalRows: rows.length,
            groupCount: keys.size,
            rows: planned,
        };
    }
    async importChunk(scope, groups, seenPhones, actorId) {
        if (groups.length === 0) {
            return { created: 0, skipped: 0, outcomes: [], importedPhones: [] };
        }
        const ctx = await this.resolve(scope);
        const [knownCodes, cities] = await Promise.all([
            this.geo.knownDialCodes(),
            this.geo.cities(scope.countryId),
        ]);
        const outcomes = [];
        const staged = [];
        const codesWanted = new Set();
        const phonesWanted = new Set();
        const parsed = [];
        for (const group of groups) {
            const head = group.rows[0];
            if (!head)
                continue;
            const fail = (reason, detail, row = head.row) => {
                outcomes.push({
                    row,
                    groupKey: group.key,
                    ok: false,
                    reason,
                    message: (0, order_import_constants_1.skipMessage)(reason, detail),
                    orderId: null,
                    clientName: (head.name ?? '').trim(),
                    phone: (head.mobile ?? '').trim(),
                    products: group.rows.map((r) => (r.product ?? '').trim()).join(', '),
                });
            };
            let bad = false;
            for (const r of group.rows) {
                for (const [key, label] of [
                    ['product', 'Product'],
                    ['name', 'Name'],
                    ['mobile', 'Mobile'],
                    ['address', 'Address'],
                    ['quantity', 'Quantity'],
                    ['codAmount', 'COD Amount'],
                ]) {
                    if (String(r[key] ?? '').trim() === '') {
                        fail('missing_field', label, r.row);
                        bad = true;
                        break;
                    }
                }
                if (bad)
                    break;
            }
            if (bad)
                continue;
            let phone;
            try {
                phone = (0, phone_1.normalisePhoneImport)(head.mobile, ctx.dialCode, knownCodes);
            }
            catch (e) {
                if (!(e instanceof phone_1.PhoneError))
                    throw e;
                fail('invalid_phone', head.mobile.trim());
                continue;
            }
            const lines = [];
            for (const r of group.rows) {
                const raw = String(r.quantity).trim();
                const qty = Number(raw);
                if (!Number.isInteger(qty) || qty < 1 || qty > 100_000) {
                    fail('invalid_quantity', raw, r.row);
                    bad = true;
                    break;
                }
                lines.push({ code: String(r.product).trim(), qty, row: r.row });
            }
            if (bad)
                continue;
            const codRaw = String(head.codAmount).trim().replace(/[, ]/g, '');
            if (!/^\d+(\.\d{1,2})?$/.test(codRaw)) {
                fail('invalid_cod', String(head.codAmount).trim());
                continue;
            }
            const cod = new generated_1.Prisma.Decimal(codRaw);
            for (const l of lines)
                codesWanted.add(l.code);
            phonesWanted.add(phone.e164);
            parsed.push({
                group,
                row: head.row,
                name: String(head.name).trim().slice(0, 120),
                phone,
                cod,
                lines,
                first: head,
            });
        }
        const [skuRows, openOrders] = await Promise.all([
            codesWanted.size
                ? this.db.productSku.findMany({
                    where: { skuList: { code: { in: [...codesWanted] } }, deletedAt: null },
                    select: {
                        id: true,
                        productId: true,
                        skuList: { select: { code: true } },
                        countryId: true,
                        merchantKey: true,
                        saleType: true,
                        traderPrice: true,
                        active: true,
                    },
                })
                    .then((rows) => rows.map(({ skuList, ...r }) => ({ ...r, code: skuList.code })))
                : Promise.resolve([]),
            phonesWanted.size
                ? this.db.order.findMany({
                    where: { openPhoneKey: { in: [...phonesWanted] } },
                    select: { id: true, openPhoneKey: true },
                })
                : Promise.resolve([]),
        ]);
        const byCode = new Map();
        for (const s of skuRows) {
            const list = byCode.get(s.code);
            if (list)
                list.push(s);
            else
                byCode.set(s.code, [s]);
        }
        const openByPhone = new Map();
        for (const o of openOrders) {
            if (o.openPhoneKey && !openByPhone.has(o.openPhoneKey)) {
                openByPhone.set(o.openPhoneKey, o.id.toString());
            }
        }
        const wantedSaleType = (0, order_intake_1.saleTypeFor)(scope.type);
        const cityByName = new Map();
        for (const c of cities) {
            cityByName.set(c.nameEn.trim().toLowerCase(), { id: c.id, name: c.nameEn });
            cityByName.set(c.nameAr.trim().toLowerCase(), { id: c.id, name: c.nameEn });
        }
        const seen = new Map();
        for (const p of seenPhones)
            seen.set(p, 0);
        for (const p of parsed) {
            const label = p.lines.map((l) => l.code).join(', ');
            const fail = (reason, detail, row = p.row) => {
                outcomes.push({
                    row,
                    groupKey: p.group.key,
                    ok: false,
                    reason,
                    message: (0, order_import_constants_1.skipMessage)(reason, detail),
                    orderId: null,
                    clientName: p.name,
                    phone: `+${p.phone.code} ${p.phone.national}`,
                    products: label,
                });
            };
            const earlier = seen.get(p.phone.e164);
            if (earlier !== undefined) {
                fail('duplicate_in_file', earlier ? String(earlier) : 'an earlier chunk');
                continue;
            }
            const openRef = openByPhone.get(p.phone.e164);
            if (openRef) {
                fail('duplicate_open_order', openRef);
                continue;
            }
            const merged = new Map();
            let rejected = false;
            for (const line of p.lines) {
                const candidates = byCode.get(line.code) ?? [];
                if (candidates.length === 0) {
                    fail('unknown_sku', line.code, line.row);
                    rejected = true;
                    break;
                }
                const inScope = candidates.find((c) => c.saleType === wantedSaleType &&
                    c.merchantKey === ctx.shape.merchantKey &&
                    c.countryId === scope.countryId &&
                    c.active);
                if (!inScope) {
                    const wrongMerchant = candidates.some((c) => c.saleType === wantedSaleType && c.merchantKey !== ctx.shape.merchantKey);
                    const wrongCountry = candidates.some((c) => c.saleType === wantedSaleType &&
                        c.merchantKey === ctx.shape.merchantKey &&
                        c.countryId !== scope.countryId);
                    fail(wrongMerchant
                        ? 'merchant_mismatch'
                        : wrongCountry
                            ? 'sku_wrong_country'
                            : 'unknown_sku', line.code, line.row);
                    rejected = true;
                    break;
                }
                if (wantedSaleType === 'dropshipping' && inScope.traderPrice === null) {
                    fail('sku_unpriced', line.code, line.row);
                    rejected = true;
                    break;
                }
                const k = inScope.id.toString();
                const existing = merged.get(k);
                if (existing)
                    existing.qty += line.qty;
                else {
                    merged.set(k, {
                        skuId: inScope.id,
                        productId: inScope.productId,
                        qty: line.qty,
                        unitCost: inScope.traderPrice ?? new generated_1.Prisma.Decimal(0),
                    });
                }
            }
            if (rejected)
                continue;
            const rawCity = (p.first.city ?? '').trim();
            const match = rawCity ? cityByName.get(rawCity.toLowerCase()) : undefined;
            let lat = null;
            let lng = null;
            try {
                lat = order_create_service_1.OrderCreateService.coordinate(p.first.lat, 90, 'Latitude');
                lng = order_create_service_1.OrderCreateService.coordinate(p.first.lng, 180, 'Longitude');
                if ((lat === null) !== (lng === null)) {
                    lat = null;
                    lng = null;
                }
            }
            catch {
                lat = null;
                lng = null;
            }
            const clip = (v, n) => {
                const s = (v ?? '').trim();
                return s === '' ? null : s.slice(0, n);
            };
            seen.set(p.phone.e164, p.row);
            staged.push({
                key: p.group.key,
                externalRef: clip(p.first.reference, 190),
                row: p.row,
                phone: p.phone,
                name: p.name,
                cityId: match?.id ?? null,
                areaId: null,
                cityText: match?.name ?? clip(rawCity, 120),
                address: clip(p.first.address, 500),
                nationalAddress: clip(p.first.nationalAddress, 190),
                note: clip(p.first.note, 1000),
                lat,
                lng,
                cod: p.cod,
                lines: [...merged.values()],
                productLabel: label,
            });
        }
        if (staged.length === 0) {
            return {
                created: 0,
                skipped: outcomes.length,
                outcomes,
                importedPhones: [],
            };
        }
        const cold = await this.creates.coldAssignment(ctx.merchantId, actorId);
        const written = await this.writeStaged(staged, ctx, scope, cold);
        if (staged.length > 0) {
            void this.cache.bumpVersion(orders_cache_1.ORDER_COUNTS_NS);
            void (0, orders_cache_1.noteOrderCountry)(this.cache, scope.countryId, scope.merchantId);
        }
        await (0, orders_cache_1.bumpOrderViews)(this.cache);
        void this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS);
        void this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
        void this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
        this.rollup.touch([...written.values()].map((w) => w.id));
        for (const s of staged) {
            const hit = written.get(s.key);
            outcomes.push({
                row: s.row,
                groupKey: s.key,
                ok: true,
                reason: null,
                message: null,
                orderId: hit.id,
                clientName: s.name,
                phone: `+${s.phone.code} ${s.phone.national}`,
                products: s.productLabel,
            });
        }
        this.activity.record({
            action: 'order.imported',
            entityType: 'order',
            entityLabel: `${staged.length} orders`,
            summary: `Imported ${staged.length} ${scope.type.replace('_', ' ')} order(s) from a sheet`,
            actorId,
            actorLabel: await this.actorLabels.labelFor(actorId),
        });
        outcomes.sort((a, b) => a.row - b.row);
        return {
            created: staged.length,
            skipped: outcomes.length - staged.length,
            outcomes,
            importedPhones: staged.map((s) => s.phone.e164),
        };
    }
    async writeStaged(staged, ctx, scope, cold) {
        return this.db.$transaction(async (tx) => {
            const phones = staged.map((s) => s.phone.e164);
            await tx.client.createMany({
                data: staged.map((s) => ({
                    phoneE164: s.phone.e164,
                    phoneCode: s.phone.code,
                    phoneNational: s.phone.national,
                    name: s.name,
                    countryId: scope.countryId,
                    cityId: s.cityId,
                    areaId: s.areaId,
                    address: s.address,
                    nationalAddress: s.nationalAddress,
                    note: s.note,
                    lat: s.lat,
                    lng: s.lng,
                })),
                skipDuplicates: true,
            });
            const clientRows = await tx.client.findMany({
                where: { phoneE164: { in: phones } },
                select: { id: true, phoneE164: true },
            });
            const clientByPhone = new Map(clientRows.map((c) => [c.phoneE164, c.id]));
            const [{ m: rawBeforeId }] = await tx.$queryRaw `
          SELECT COALESCE(MAX(id), 0) AS m FROM orders
        `;
            const beforeId = BigInt(rawBeforeId.toString());
            const freeCount = await this.creates.grantFeeFree(tx, ctx.merchantId, staged.length);
            await tx.order.createMany({
                data: staged.map((s, i) => ({
                    ...cold,
                    reference: s.externalRef,
                    type: scope.type,
                    status: ctx.shape.status,
                    dispatchStage: ctx.shape.dispatchStage,
                    countryId: scope.countryId,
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
                    feeFree: i < freeCount,
                    clientId: clientByPhone.get(s.phone.e164) ?? null,
                    clientName: s.name,
                    clientPhone: s.phone.national,
                    clientPhoneCode: s.phone.code,
                    clientPhoneE164: s.phone.e164,
                    clientCityId: s.cityId,
                    clientAreaId: s.areaId,
                    clientCity: s.cityText,
                    clientAddress: s.address,
                    clientNationalAddress: s.nationalAddress,
                    clientNote: s.note,
                    clientLat: s.lat,
                    clientLng: s.lng,
                    primaryTotal: s.cod,
                    finalTotal: s.cod,
                    grandTotal: s.cod,
                    primaryCostTotal: ctx.shape.deductCost
                        ? s.lines.reduce((acc, l) => acc.add(l.unitCost.mul(l.qty)), new generated_1.Prisma.Decimal(0))
                        : new generated_1.Prisma.Decimal(0),
                })),
            });
            const orderRows = await tx.order.findMany({
                where: { id: { gt: beforeId }, clientPhoneE164: { in: phones } },
                select: { id: true, clientPhoneE164: true },
            });
            const idByPhone = new Map(orderRows.map((o) => [o.clientPhoneE164, o.id]));
            if (idByPhone.size !== staged.length) {
                throw new Error(`order import read-back mismatch: expected ${staged.length}, got ${idByPhone.size}`);
            }
            await tx.orderItem.createMany({
                data: staged.flatMap((s) => s.lines.map((l) => ({
                    orderId: idByPhone.get(s.phone.e164),
                    skuId: l.skuId,
                    productId: l.productId,
                    kind: 'primary',
                    merchantKey: ctx.shape.merchantKey,
                    qty: l.qty,
                    unitCost: l.unitCost,
                    unitPrice: null,
                    rateBp: 0,
                    lineTotal: new generated_1.Prisma.Decimal(0),
                }))),
            });
            return new Map(staged.map((s) => [s.key, { id: idByPhone.get(s.phone.e164).toString() }]));
        }, {
            timeout: OrderImportService_1.TX_TIMEOUT_MS,
            maxWait: OrderImportService_1.TX_MAX_WAIT_MS,
        });
    }
    resolve(scope) {
        return this.creates.resolveContext(scope.type, scope.merchantId, scope.countryId, scope.feeProfileId, scope.dropProfileId ?? null);
    }
};
exports.OrderImportService = OrderImportService;
exports.OrderImportService = OrderImportService = OrderImportService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        geo_service_1.GeoService,
        order_create_service_1.OrderCreateService,
        activity_service_1.ActivityService,
        actor_label_service_1.ActorLabelService,
        cache_service_1.CacheService,
        order_money_rollup_service_1.OrderMoneyRollupService])
], OrderImportService);
//# sourceMappingURL=order-import.service.js.map