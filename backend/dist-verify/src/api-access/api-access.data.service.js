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
var ApiAccessDataService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiAccessDataService = exports.PAGE_SIZE = void 0;
exports.extraObject = extraObject;
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const orders_service_1 = require("../orders/orders.service");
const admin_args_1 = require("../admin/admin.args");
const product_status_1 = require("../catalog/product-status");
const catalog_product_service_1 = require("../catalog/catalog.product.service");
const catalog_models_1 = require("../catalog/catalog.models");
const app_exception_1 = require("../common/errors/app.exception");
exports.PAGE_SIZE = 20;
const MKT_TTL = 60;
const DATE_TYPES = ['created', 'updated', 'confirmed', 'assigned', 'delivered', 'cancelled'];
const iso = (v) => {
    if (v == null)
        return null;
    const d = v instanceof Date ? v : new Date(String(v));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const str = (v) => (v == null ? null : String(v));
function extraObject(json) {
    let v = json;
    if (typeof v === 'string') {
        try {
            v = JSON.parse(v);
        }
        catch {
            return {};
        }
    }
    if (!v || typeof v !== 'object' || Array.isArray(v))
        return {};
    const out = {};
    for (const [k, val] of Object.entries(v)) {
        if (val != null)
            out[k] = String(val);
    }
    return out;
}
const money = (v) => v == null ? null : Number(String(v)).toFixed(2);
let ApiAccessDataService = ApiAccessDataService_1 = class ApiAccessDataService {
    db;
    cache;
    orders;
    logger = new common_1.Logger(ApiAccessDataService_1.name);
    constructor(db, cache, orders) {
        this.db = db;
        this.cache = cache;
        this.orders = orders;
    }
    async resolvePlace(country, city) {
        let countryId = null;
        if (country) {
            const r = await this.db.$queryRaw `
        SELECT id FROM countries
        WHERE deleted_at IS NULL AND (name_en = ${country} OR name_ar = ${country} OR code = ${country})
        LIMIT 1`;
            if (r.length === 0)
                return { countryId: null, cityId: null, none: true };
            countryId = Number(r[0].id);
        }
        let cityId = null;
        if (city) {
            const r = await this.db.$queryRaw `
        SELECT id FROM cities
        WHERE deleted_at IS NULL AND (name_en = ${city} OR name_ar = ${city})
          AND (${countryId} IS NULL OR country_id = ${countryId})
        LIMIT 3`;
            if (r.length === 0)
                return { countryId, cityId: null, none: true };
            if (r.length > 1)
                throw new common_1.BadRequestException('Several cities share that name; also pass country.');
            cityId = String(r[0].id);
        }
        return { countryId, cityId, none: false };
    }
    splitExtra(raw) {
        const i = (raw ?? '').indexOf(':');
        if (i <= 0)
            return { extraKey: null, extraValue: null };
        return { extraKey: raw.slice(0, i).trim(), extraValue: raw.slice(i + 1).trim().slice(0, 190) };
    }
    async listOrders(merchantId, q) {
        const hasWindow = Boolean(q.dateFrom || q.dateTo);
        const place = await this.resolvePlace(q.country, q.city);
        if (place.none) {
            return { data: [], meta: { page: Math.max(1, q.page ?? 1), perPage: exports.PAGE_SIZE, total: 0, totalPages: 0 } };
        }
        const filter = {
            status: q.status ?? null,
            statuses: q.statuses ?? null,
            type: q.type ?? null,
            countryId: place.countryId,
            cityId: place.cityId,
            cancelReasonId: q.cancelReasonId ?? null,
            cancelReasonLike: q.reason?.trim().slice(0, 190) || null,
            ...this.splitExtra(q.extraSearch),
            productIds: null,
            callCount: null,
            payment: null,
            search: q.search ?? null,
            page: Math.max(1, q.page ?? 1),
            perPage: exports.PAGE_SIZE,
            sort: 'updatedAt',
            dir: admin_args_1.SortDir.desc,
            dateField: (DATE_TYPES.includes(q.dateType ?? '') ? q.dateType : 'created'),
            datePreset: hasWindow ? admin_args_1.DatePreset.custom : admin_args_1.DatePreset.all,
            dateFrom: q.dateFrom ?? null,
            dateTo: q.dateTo ?? null,
            merchantId: null,
            agentId: null,
            unassigned: null,
        };
        const res = await this.orders.list({ id: merchantId, canViewAll: false }, filter);
        return {
            data: res.rows.map((r) => ({
                id: r.id,
                reference: r.reference ?? null,
                type: r.type,
                status: r.status,
                countryId: r.countryId,
                currency: r.currencyCode,
                client: {
                    name: r.clientName,
                    phone: `${r.clientPhoneCode ?? ''}${r.clientPhone}`,
                },
                firstProduct: r.firstProductEn ?? null,
                total: r.payableTotal,
                payment: r.payment,
                callAttempts: r.callAttempts,
                createdAt: r.createdAt,
                updatedAt: r.updatedAt,
            })),
            meta: {
                page: res.pageInfo.page,
                perPage: res.pageInfo.perPage,
                total: res.pageInfo.total,
                totalPages: res.pageInfo.totalPages,
            },
        };
    }
    async findOrder(merchantId, by) {
        let orderId = null;
        if (by.id) {
            if (!/^\d{1,18}$/.test(by.id))
                throw app_exception_1.AppException.notFound('Order not found');
            const [r] = await this.db.$queryRaw `
        SELECT id FROM orders
         WHERE id = ${BigInt(by.id)} AND merchant_id = ${merchantId} AND deleted_at IS NULL LIMIT 1`;
            orderId = r?.id ?? null;
        }
        else if (by.reference) {
            const rows = await this.db.$queryRaw `
        SELECT id FROM orders
         WHERE merchant_id = ${merchantId} AND deleted_at IS NULL
           AND reference = BINARY ${by.reference}
         ORDER BY id DESC LIMIT 6`;
            if (rows.length > 1) {
                throw app_exception_1.AppException.conflict('More than one order has this reference; look it up by order id.', {
                    orderIds: rows.slice(0, 5).map((x) => x.id.toString()),
                });
            }
            orderId = rows[0]?.id ?? null;
        }
        if (orderId === null)
            throw app_exception_1.AppException.notFound('Order not found');
        const detail = await this.orders.detail({ id: merchantId, canViewAll: false }, orderId);
        const o = detail.order;
        const ship = await this.shipment(orderId);
        const flow = await this.statusHistory(orderId, o.createdAt, ship.events);
        const [ag] = await this.db.$queryRaw `
      SELECT TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS name, u.username AS username
        FROM orders o JOIN users u ON u.id = o.agent_id
       WHERE o.id = ${orderId} LIMIT 1`;
        const agent = ag?.name || ag?.username || null;
        const cancel = typeof o.cancelReason === 'string' ? o.cancelReason : (o.cancelReason?.content ?? null);
        return {
            data: {
                id: orderId.toString(),
                reference: str(o.reference),
                awb: ship.awb,
                agent,
                type: detail.type,
                status: detail.status,
                payment: detail.payment,
                country: str(o.countryName),
                currency: str(o.currencyCode),
                client: {
                    name: str(o.clientName),
                    phone: `${str(o.clientPhoneCode) ?? ''}${str(o.clientPhone) ?? ''}`,
                    altPhone: str(o.clientPhoneAlt),
                    email: str(o.clientEmail),
                    city: o.city?.nameEn ?? str(o.clientCity),
                    area: o.area?.nameEn ?? null,
                    address: str(o.clientAddress),
                    nationalAddress: str(o.clientNationalAddress),
                    note: str(o.clientNote),
                },
                totals: {
                    products: money(o.primaryTotal),
                    grand: money(o.grandTotal),
                    payable: money(o.finalTotal ?? o.grandTotal),
                },
                items: o.items.map((i) => ({
                    sku: i.sku?.skuList?.code ?? null,
                    title: i.sku?.products?.titleEn ?? null,
                    kind: i.kind,
                    quantity: i.qty,
                    unitPrice: money(i.unitPrice),
                    lineTotal: money(i.lineTotal),
                    variety: i.sku?.varietyJson ?? null,
                })),
                calls: {
                    attempts: Number(o.callAttempts ?? 0),
                    log: o.contacts.map((c) => ({
                        channel: c.channel,
                        result: c.result,
                        note: c.note,
                        at: iso(c.occurredAt),
                    })),
                },
                delayedTo: iso(o.delayedTo),
                cancelReason: cancel,
                extra: extraObject(o.extraJson),
                statusHistory: flow,
                createdAt: iso(o.createdAt),
                updatedAt: iso(o.updatedAt),
            },
        };
    }
    async shipment(orderId) {
        const [sh] = await this.db.$queryRaw `
      SELECT id, awb FROM qs_shipments
       WHERE order_id = ${orderId} AND awb IS NOT NULL
       ORDER BY epoch DESC, id DESC LIMIT 1`;
        if (!sh)
            return { awb: null, events: [] };
        const ev = await this.db.$queryRaw `SELECT status, event_at, reason, proof_url FROM qs_shipment_events
       WHERE shipment_id = ${sh.id} ORDER BY event_at ASC, id ASC LIMIT 200`;
        return {
            awb: sh.awb,
            events: ev.map((e) => ({
                status: e.status,
                at: e.event_at,
                reason: e.reason || null,
                proofUrl: e.proof_url || null,
            })),
        };
    }
    async statusHistory(id, createdAt, carrier) {
        const rows = await this.orders.statusFlowRows(id);
        const out = [
            { status: 'created', kind: 'created', label: FLOW_LABEL.created, at: iso(createdAt) },
        ];
        const diff = (j, f) => {
            if (!j)
                return null;
            try {
                const p = JSON.parse(j);
                const v = p[f];
                const [b, a] = Array.isArray(v) ? v : [null, v];
                return v === undefined ? null : { before: b == null ? null : String(b), after: a == null ? null : String(a) };
            }
            catch {
                return null;
            }
        };
        const status = (to, at, extra = {}) => ({
            status: to,
            kind: 'status',
            label: FLOW_LABEL[to] ?? to,
            at: iso(at),
            ...extra,
        });
        for (const r of rows) {
            if (r.action === 'order.contacted') {
                const to = /\(order moved to (\w+)\)/.exec(r.summary ?? '')?.[1];
                const dup = rows.some((o) => o.action === 'order.status_changed' &&
                    Math.abs(o.occurredAt.getTime() - r.occurredAt.getTime()) < 5000 &&
                    diff(o.diffJson, 'status')?.after === to);
                if (to && !dup)
                    out.push(status(to, r.occurredAt));
                continue;
            }
            if (r.action === 'order.dispatch_changed') {
                const stage = diff(r.diffJson, 'dispatchStage')?.after;
                if (stage && DISPATCH_LABEL[stage])
                    out.push({ status: stage, kind: 'dispatch', label: DISPATCH_LABEL[stage], at: iso(r.occurredAt) });
                continue;
            }
            const st = diff(r.diffJson, 'status');
            if (!st?.after)
                continue;
            if (r.action === 'order.reset') {
                out.push({
                    status: st.after,
                    kind: 'reset',
                    label: FLOW_LABEL.reset,
                    at: iso(r.occurredAt),
                    ...(st.before && FLOW_LABEL[st.before] ? { reason: `was ${FLOW_LABEL[st.before]}` } : {}),
                });
                continue;
            }
            const shown = r.action === 'order.refunded' ? 'refunded' : st.after;
            out.push(status(shown, r.occurredAt, shown === 'cancelled' ? { reason: diff(r.diffJson, 'cancelReason')?.after ?? null } : {}));
        }
        if (carrier.length > 0) {
            let k = -1;
            out.forEach((e, i) => {
                if (e.kind === 'status' && e.status === 'dip')
                    k = i;
            });
            if (k >= 0)
                out.splice(k, 1, ...carrier.map((c) => ({
                    status: c.status,
                    kind: 'carrier',
                    label: c.status,
                    at: c.at,
                    reason: c.reason,
                    proofUrl: c.proofUrl,
                })));
        }
        return out;
    }
    async productBySku(merchantId, sku, source) {
        const scope = source === 'own'
            ? generated_1.Prisma.sql `s.sale_type = 'wholesale' AND s.merchant_id = ${merchantId}
                     AND p.deleted_at IS NULL`
            : generated_1.Prisma.sql `s.sale_type = 'dropshipping' AND s.owner_key = 0 AND s.merchant_key = 0
                     AND s.active = 1 AND ${(0, product_status_1.publicProductSql)('p')}
                     AND EXISTS (SELECT 1 FROM product_country_offers o
                                  WHERE o.product_id = s.product_id AND o.country_id = s.country_id
                                    AND o.active = 1 AND o.deleted_at IS NULL)`;
        const rows = await this.db.$queryRaw `
      SELECT s.id AS sku_id, l.code, c.code AS country, c.currency_code AS currency, s.variety_key, s.trader_price, s.stock, s.virtual_stock,
             s.active, s.updated_at,
             p.id AS pid, p.title_ar, p.title_en, p.title_ru, p.description_en, p.description_ar,
             p.details, p.images, p.thumbnail
        FROM sku_list l
        JOIN product_skus s ON s.sku_list_id = l.id AND s.deleted_at IS NULL
        JOIN products p ON p.id = s.product_id
        JOIN countries c ON c.id = s.country_id
       WHERE l.code = ${sku} AND ${scope}
       ORDER BY c.code
       LIMIT 20`;
        if (!rows.length)
            throw app_exception_1.AppException.notFound('Product not found');
        return { data: rows.map((r) => this.hit(r, source)), meta: { source } };
    }
    hit(r, source) {
        const props = {};
        for (const s of (0, catalog_product_service_1.parseSpecs)(r.details, catalog_models_1.Locale.en, this.logger))
            props[s.key] = s.value;
        return {
            sku: r.code,
            country: r.country,
            currency: r.currency,
            variants: variantsOf(r.variety_key),
            product: {
                id: String(r.pid),
                title: r.title_en,
                titleAr: r.title_ar,
                description: r.description_en,
                images: (0, catalog_product_service_1.parseImages)(r.images, r.thumbnail),
                properties: props,
            },
            price: r.trader_price == null ? null : Number(r.trader_price).toFixed(2),
            stock: source === 'marketplace' ? Number(r.virtual_stock) : Number(r.stock),
            active: Number(r.active) === 1,
            stockUpdatedAt: iso(r.updated_at),
        };
    }
    async operationalFees() {
        const ver = await this.cache.version('catalog');
        return this.cache.getOrLoad(`apiacc:fees3:v${ver}`, 300, async () => {
            const rows = await this.db.$queryRaw `
        SELECT c.code, c.name_en, c.name_ar, c.currency_code, c.currency_symbol, c.exchange_rate,
               f.callcenter_fee, f.delivery_fee, f.rto_fee
          FROM country_fees f
          JOIN countries c ON c.id = f.country_id AND c.deleted_at IS NULL
         WHERE f.deleted_at IS NULL
           AND (f.callcenter_fee > 0 OR f.delivery_fee > 0 OR f.rto_fee > 0)
         ORDER BY c.sort_order, c.name_en`;
            const m = (v) => v.toFixed(2);
            const data = {};
            for (const r of rows) {
                data[r.code] = {
                    country: { code: r.code, nameEn: r.name_en, nameAr: r.name_ar },
                    currency: {
                        code: r.currency_code,
                        symbol: r.currency_symbol,
                        exchangeRate: r.exchange_rate.toFixed(6),
                    },
                    fees: {
                        callCenter: m(r.callcenter_fee),
                        delivery: m(r.delivery_fee),
                        rto: m(r.rto_fee),
                        totalOperation: m(r.callcenter_fee.add(r.delivery_fee)),
                    },
                };
            }
            return { data };
        });
    }
    async marketplace(merchantId, f) {
        const p = Math.max(1, Math.min(f.page, 5000));
        const own = f.source === 'own';
        const country = f.country?.toUpperCase();
        const search = f.search?.trim().toLowerCase().slice(0, 64) || undefined;
        const key = `apiacc:mkt:${own ? `own:${merchantId}` : 'mp'}:${country ?? '*'}:${search ?? ''}:${p}`;
        return this.cache.getOrLoad(key, MKT_TTL, async () => {
            const skuScope = own
                ? generated_1.Prisma.sql `s.sale_type = 'wholesale' AND s.merchant_id = ${merchantId} AND s.deleted_at IS NULL`
                : generated_1.Prisma.sql `s.sale_type = 'dropshipping' AND s.owner_key = 0 AND s.merchant_key = 0
                     AND s.active = 1 AND s.deleted_at IS NULL`;
            const offerJoin = own
                ? generated_1.Prisma.empty
                : generated_1.Prisma.sql `JOIN product_country_offers o ON o.product_id = s.product_id AND o.country_id = s.country_id
                      AND o.active = 1 AND o.deleted_at IS NULL`;
            const where = own
                ? generated_1.Prisma.sql `p.deleted_at IS NULL`
                : generated_1.Prisma.sql `${(0, product_status_1.publicProductSql)('p')} AND p.is_dropshipping = 1`;
            const countryCond = country ? generated_1.Prisma.sql `AND c.code = ${country}` : generated_1.Prisma.empty;
            let searchCond = generated_1.Prisma.empty;
            if (search) {
                const like = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
                const pre = `${search.replace(/[\\%_]/g, '\\$&')}%`;
                searchCond = generated_1.Prisma.sql `AND (LOWER(p.title_en) LIKE ${like} OR p.title_ar LIKE ${like} OR LOWER(l.code) LIKE ${pre})`;
            }
            const base = generated_1.Prisma.sql `
        FROM products p
        JOIN product_skus s ON s.product_id = p.id AND ${skuScope}
        JOIN sku_list l ON l.id = s.sku_list_id
        JOIN countries c ON c.id = s.country_id
        ${offerJoin}
       WHERE ${where} ${countryCond} ${searchCond}`;
            const [{ n }] = await this.db.$queryRaw `SELECT COUNT(DISTINCT p.id) AS n ${base}`;
            const total = Number(n);
            const totalPages = Math.max(1, Math.ceil(total / exports.PAGE_SIZE));
            const heads = await this.db.$queryRaw `
        SELECT p.id, MAX(s.updated_at) AS stock_updated_at ${base}
         GROUP BY p.id
         ORDER BY stock_updated_at DESC, p.id DESC
         LIMIT ${exports.PAGE_SIZE} OFFSET ${(p - 1) * exports.PAGE_SIZE}`;
            const ids = heads.map((h) => Number(h.id));
            const prods = ids.length
                ? await this.db.$queryRaw `
            SELECT id, title_ar, title_en, description_en, details, images, thumbnail
              FROM products WHERE id IN (${generated_1.Prisma.join(ids)})`
                : [];
            const skus = ids.length
                ? await this.db.$queryRaw `
            SELECT s.product_id, l.code, c.code AS country, c.currency_code AS currency, s.variety_key, s.trader_price, s.stock, s.virtual_stock, s.updated_at
              FROM product_skus s
              JOIN sku_list l ON l.id = s.sku_list_id
              JOIN countries c ON c.id = s.country_id
              ${offerJoin}
             WHERE s.product_id IN (${generated_1.Prisma.join(ids)})
               AND ${skuScope} ${countryCond}
             ORDER BY s.product_id, c.code, l.code`
                : [];
            const byProd = new Map(prods.map((r) => [Number(r.id), r]));
            const skuBy = new Map();
            for (const s of skus) {
                const k = Number(s.product_id);
                skuBy.set(k, [...(skuBy.get(k) ?? []), s]);
            }
            return {
                data: heads.flatMap((h) => {
                    const r = byProd.get(Number(h.id));
                    if (!r)
                        return [];
                    const props = {};
                    for (const sp of (0, catalog_product_service_1.parseSpecs)(r.details, catalog_models_1.Locale.en, this.logger))
                        props[sp.key] = sp.value;
                    return [
                        {
                            id: String(r.id),
                            title: r.title_en,
                            titleAr: r.title_ar,
                            description: r.description_en,
                            images: (0, catalog_product_service_1.parseImages)(r.images, r.thumbnail),
                            properties: props,
                            countries: [...new Set((skuBy.get(Number(h.id)) ?? []).map((s) => s.country))].sort(),
                            stockUpdatedAt: iso(h.stock_updated_at),
                            skus: (skuBy.get(Number(h.id)) ?? []).map((s) => ({
                                sku: s.code,
                                country: s.country,
                                currency: s.currency,
                                variants: variantsOf(s.variety_key),
                                price: s.trader_price == null ? null : Number(s.trader_price).toFixed(2),
                                stock: own ? Number(s.stock) : Number(s.virtual_stock),
                                updatedAt: iso(s.updated_at),
                            })),
                        },
                    ];
                }),
                meta: { page: p, perPage: exports.PAGE_SIZE, total, totalPages },
            };
        });
    }
};
exports.ApiAccessDataService = ApiAccessDataService;
exports.ApiAccessDataService = ApiAccessDataService = ApiAccessDataService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        orders_service_1.OrdersService])
], ApiAccessDataService);
function variantsOf(key) {
    return Object.fromEntries((0, catalog_product_service_1.parseVarietyKey)(key ?? '').map((v) => [v.key, v.value]));
}
const FLOW_LABEL = {
    created: 'Order Created',
    pending: 'Pending',
    processing: 'Processing',
    no_answer: 'No Answer',
    delayed: 'Delayed',
    confirmed: 'Confirmed',
    cancelled: 'Cancelled',
    duplicated: 'Duplicated',
    wfd: 'Waiting For Delivery',
    dip: 'Delivery in Progress',
    delivered: 'Delivered',
    returned: 'Returned',
    refunded: 'Refunded',
    reset: 'Order reset',
};
const DISPATCH_LABEL = {
    label_created: 'Delivery in Progress - Label Created',
    preparing: 'Delivery in Progress - Packing the batch',
    ready: 'Delivery in Progress - Ready to ship',
};
//# sourceMappingURL=api-access.data.service.js.map