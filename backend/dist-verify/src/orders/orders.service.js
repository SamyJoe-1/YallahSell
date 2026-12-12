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
var OrdersService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrdersService = void 0;
const activity_types_1 = require("../activity/activity.types");
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const merchant_ref_1 = require("../common/merchant-ref");
const search_query_1 = require("../common/search-query");
const public_urls_1 = require("../common/public-urls");
const admin_util_1 = require("../admin/admin.util");
const order_prefix_1 = require("./order-prefix");
const admin_args_1 = require("../admin/admin.args");
const orders_cache_1 = require("./orders.cache");
const order_status_1 = require("./order-status");
const drop_phases_1 = require("./drop-phases");
const order_money_1 = require("./order-money");
const order_money_summary_1 = require("./order-money-summary");
const order_money_rollup_service_1 = require("./order-money-rollup.service");
const fee_projection_1 = require("./fee-projection");
const lift_fees_1 = require("./lift-fees");
const sell_price_service_1 = require("../pricing/sell-price.service");
const SORT_MAP = {
    id: (d) => [{ id: d }],
    createdAt: (d) => [{ createdAt: d }, { id: d }],
    updatedAt: (d) => [{ updatedAt: d }, { id: d }],
    grandTotal: (d) => [{ grandTotal: d }, { id: d }],
    status: (d) => [{ status: d }, { id: d }],
    calls: (d) => [{ callAttempts: d }, { id: d }],
};
const OPERATOR_ROLE_KEYS = ['agent', 'supervisor'];
function isUnpaid(o) {
    return (o.status === 'delivered' && o.financeManaged && o.payment === 'unpaid');
}
function hydrateOrderDoc(doc) {
    const big = (v) => v == null ? null : BigInt(v);
    const dec = (v) => v == null ? null : new generated_1.Prisma.Decimal(v);
    const date = (v) => v == null ? null : new Date(v);
    return {
        ...doc,
        merchantId: big(doc.merchantId),
        agentId: big(doc.agentId),
        primaryTotal: dec(doc.primaryTotal),
        deliveryFee: dec(doc.deliveryFee),
        rtoFee: dec(doc.rtoFee),
        callcenterFee: dec(doc.callcenterFee),
        feesTotal: dec(doc.feesTotal),
        finalTotal: dec(doc.finalTotal),
        clientLat: dec(doc.clientLat),
        clientLng: dec(doc.clientLng),
        createdAt: date(doc.createdAt),
        confirmedAt: date(doc.confirmedAt),
        stockAppliedAt: date(doc.stockAppliedAt),
        financeSettledAt: date(doc.financeSettledAt),
        items: doc.items.map((i) => ({
            ...i,
            unitCost: dec(i.unitCost),
            unitPrice: dec(i.unitPrice),
            lineTotal: dec(i.lineTotal),
        })),
        contacts: doc.contacts.map((c) => ({
            ...c,
            createdAt: date(c.createdAt),
            occurredAt: date(c.occurredAt ?? c.createdAt),
        })),
        fees: doc.fees.map((f) => ({ ...f, amount: dec(f.amount) })),
    };
}
const DATE_COLUMN = {
    created: 'createdAt',
    updated: 'updatedAt',
    confirmed: 'confirmedAt',
    assigned: 'assignedAt',
    delivered: 'deliveredAt',
    cancelled: 'cancelledAt',
};
let OrdersService = class OrdersService {
    static { OrdersService_1 = this; }
    db;
    cache;
    sellPrices;
    rollup;
    log = new common_1.Logger(OrdersService_1.name);
    constructor(db, cache, sellPrices, rollup) {
        this.db = db;
        this.cache = cache;
        this.sellPrices = sellPrices;
        this.rollup = rollup;
    }
    scopeFor(viewer) {
        if (viewer.canViewAll)
            return {};
        if (viewer.agency)
            return { merchantId: { in: viewer.agency.ids } };
        return { OR: [{ merchantId: viewer.id }, { agentId: viewer.id }] };
    }
    async assertVisible(viewer, id) {
        const hit = await this.db.order.findFirst({
            where: { id, deletedAt: null, ...this.scopeFor(viewer) },
            select: { id: true },
        });
        if (!hit)
            throw app_exception_1.AppException.notFound('Order not found');
    }
    static merchantSet(f) {
        const raw = [...(f.merchantIds ?? []), ...(f.merchantId ? [f.merchantId] : [])];
        return [...new Set(raw.filter((s) => /^\d+$/.test(s)))]
            .map((s) => BigInt(s))
            .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    }
    static coldClause(viewer) {
        const c = viewer.cold;
        if (!c)
            return null;
        if (!viewer.canViewAll && c.mode !== 'only')
            return null;
        if (c.mode === 'only')
            return { merchantId: { in: c.ids } };
        return c.ids.length ? { merchantId: { notIn: c.ids } } : null;
    }
    async whereFor(viewer, f) {
        const picked = (0, admin_util_1.numericIds)(f.ids ?? undefined);
        const merchants = OrdersService_1.merchantSet(f);
        const typeSet = (0, order_status_1.mergeOrderTypes)(f.type, f.types);
        const cold = OrdersService_1.coldClause(viewer);
        const items = OrdersService_1.itemsClause(f.productIds, f.skuIds);
        let search = OrdersService_1.searchClause(f.search);
        const awbOrders = await this.awbOrderIds(f.search);
        const extraArms = [
            ...(awbOrders.length ? [{ id: { in: awbOrders } }] : []),
            ...(await this.decoratedIdClauses(f.search)),
        ];
        if (extraArms.length) {
            search = Object.keys(search).length
                ? { OR: [search, ...extraArms] }
                : extraArms.length === 1
                    ? extraArms[0]
                    : { OR: extraArms };
        }
        const and = [
            ...(cold ? [cold] : []),
            ...(items.AND ?? []),
            ...(Object.keys(search).length ? [search] : []),
            ...(f.cancelReasonLike
                ? [{ cancelReason: { is: { content: { contains: f.cancelReasonLike } } } }]
                : []),
            ...OrdersService_1.extraClause(f.extraKey, f.extraValue),
            ...(f.payment === 'unpaid'
                ? [
                    {
                        status: 'delivered',
                        financeManaged: true,
                        payment: 'unpaid',
                    },
                ]
                : f.payment === 'paid' || f.payment === 'refunded'
                    ? [{ payment: f.payment }]
                    : []),
        ];
        if (f.failedShipping) {
            and.push({ status: 'wfd', id: { in: await this.failedShippingIds() } });
        }
        if (viewer.agency)
            and.unshift({ merchantId: { in: viewer.agency.ids } });
        return {
            deletedAt: null,
            ...(viewer.agency ? {} : this.scopeFor(viewer)),
            ...(and.length ? { AND: and } : {}),
            ...(picked ? { id: { in: picked.map((n) => BigInt(n)) } } : {}),
            ...(f.statuses && f.statuses.length
                ? { status: { in: f.statuses } }
                : f.status
                    ? { status: f.status }
                    : {}),
            ...(typeSet
                ? { type: typeSet.length === 1 ? typeSet[0] : { in: typeSet } }
                : {}),
            ...(f.countryId ? { countryId: f.countryId } : {}),
            ...(f.cityId ? { clientCityId: BigInt(f.cityId) } : {}),
            ...(merchants.length === 1
                ? { merchantId: merchants[0] }
                : merchants.length
                    ? { merchantId: { in: merchants } }
                    : {}),
            ...(f.unassigned
                ? { agentId: null }
                : f.agentId
                    ? { agentId: BigInt(f.agentId) }
                    : {}),
            ...(f.cancelReasonId ? { cancelReasonId: f.cancelReasonId } : {}),
            ...OrdersService_1.callCountClause(f.callCount),
            ...(picked
                ? {}
                : OrdersService_1.dateClause(f.datePreset, f.dateFrom, f.dateTo, f.dateField)),
        };
    }
    static extraClause(key, value) {
        if (!key || value == null || value === '' || !/^[A-Za-z0-9_ .\-]{1,64}$/.test(key))
            return [];
        const path = `$."${key}"`;
        const arms = [{ extraJson: { path, string_contains: value } }];
        if (value.trim() !== '' && Number.isFinite(Number(value))) {
            arms.push({ extraJson: { path, equals: Number(value) } });
        }
        return [{ OR: arms }];
    }
    static callCountClause(v) {
        if (!v)
            return {};
        if (v === '9plus')
            return { callAttempts: { gte: 9 } };
        const n = Number(v);
        return Number.isInteger(n) && n >= 0 && n <= 8 ? { callAttempts: n } : {};
    }
    static itemsClause(productIds, skuIds) {
        const and = [];
        if (productIds?.length) {
            and.push({ items: { some: { productId: { in: productIds } } } });
        }
        if (skuIds?.length) {
            and.push({
                items: { some: { skuId: { in: skuIds.map((s) => BigInt(s)) } } },
            });
        }
        return and.length ? { AND: and } : {};
    }
    static digitTermClause(digits) {
        const or = [];
        if (digits.length <= 15)
            or.push({ id: BigInt(digits) });
        const nat = OrdersService_1.nationalDigits(digits);
        if (nat)
            or.push({ clientPhone: { startsWith: nat } });
        or.push({ reference: digits });
        return { OR: or };
    }
    async awbOrderIds(term) {
        const q = term?.trim();
        if (!q)
            return [];
        const tokens = [...new Set(q.split(/[\s,]+/).filter(Boolean))]
            .filter((t) => t.length >= 5 && t.length <= 40 && /^[A-Za-z0-9_-]+$/.test(t))
            .slice(0, OrdersService_1.MAX_SEARCH_TOKENS);
        if (!tokens.length)
            return [];
        try {
            const rows = await this.db.$queryRaw `
        SELECT DISTINCT order_id FROM qs_shipments
         WHERE awb IN (${generated_1.Prisma.join(tokens)})`;
            return rows.map((r) => BigInt(r.order_id));
        }
        catch (e) {
            this.log.error(`AWB search lookup failed: ${e instanceof Error ? e.message : String(e)}`);
            return [];
        }
    }
    async failedShippingIds() {
        const rows = await this.db.$queryRaw `
      SELECT o.id FROM orders o
        JOIN qs_move_attempts a
          ON a.id = (SELECT MAX(x.id) FROM qs_move_attempts x WHERE x.order_id = o.id)
       WHERE o.status = 'wfd' AND o.deleted_at IS NULL AND a.ok = 0`;
        return rows.map((r) => BigInt(r.id));
    }
    async shipFailuresFor(orderIds) {
        const out = new Map();
        if (orderIds.length === 0)
            return out;
        const hits = await this.cache.mgetStrings(orderIds.map((id) => `qs:fail:${id}`));
        const missing = [];
        orderIds.forEach((id, i) => {
            const raw = hits[i];
            if (raw === null)
                return void missing.push(id);
            try {
                const v = JSON.parse(raw);
                if (v)
                    out.set(id.toString(), v);
            }
            catch {
                missing.push(id);
            }
        });
        if (missing.length === 0)
            return out;
        try {
            const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
        SELECT a.order_id, a.ok, a.message, a.source, a.created_at FROM qs_move_attempts a
         WHERE a.id IN (SELECT MAX(id) FROM qs_move_attempts
                         WHERE order_id IN (${generated_1.Prisma.join(missing)}) GROUP BY order_id)`);
            for (const r of rows) {
                if (Number(r.ok) === 1)
                    continue;
                out.set(r.order_id.toString(), {
                    m: r.message ?? 'Unknown error',
                    at: r.created_at.toISOString(),
                    s: r.source,
                });
            }
        }
        catch (e) {
            this.log.error(`Shipping-failure lookup failed: ${e instanceof Error ? e.message : String(e)}`);
            return out;
        }
        await this.cache.msetEx(missing.map((id) => [
            `qs:fail:${id}`,
            JSON.stringify(out.get(id.toString()) ?? null),
        ]), 30 * 24 * 3600);
        return out;
    }
    async invalidateShipFail(orderId) {
        await this.cache.del(`qs:fail:${orderId}`);
        await this.cache.bumpVersion(orders_cache_1.ORDER_LIST_NS);
    }
    async prefixMap() {
        const rows = await (0, orders_cache_1.getOrLoadStamped)(this.cache, 'ord:pfxsfx:all', 30 * 24 * 60 * 60, (0, orders_cache_1.nsStamp)(this.cache, [orders_cache_1.ORDER_FIN_NS]), async () => {
            const found = await this.db.profileFee.findMany({
                where: { OR: [{ idPrefix: { not: null } }, { idSuffix: { not: null } }] },
                select: { id: true, idPrefix: true, idSuffix: true },
            });
            return found.map((p) => [p.id, { prefix: p.idPrefix ?? null, suffix: p.idSuffix ?? null }]);
        });
        return new Map(rows);
    }
    static prefixOf(prefixes, feeProfileId, dropProfileId) {
        const pid = feeProfileId ?? dropProfileId;
        const entry = pid == null ? null : (prefixes.get(pid) ?? null);
        return { idPrefix: entry?.prefix ?? null, idSuffix: entry?.suffix ?? null };
    }
    async decoratedIdClauses(term) {
        const q = term?.trim();
        if (!q)
            return [];
        const parts = [...new Set(q.split(/[\s,]+/).filter(Boolean))]
            .slice(0, OrdersService_1.MAX_SEARCH_TOKENS)
            .map((t) => (0, order_prefix_1.splitDecoratedId)(t))
            .filter((s) => s !== null);
        if (!parts.length)
            return [];
        const prefixes = await this.prefixMap();
        if (!prefixes.size)
            return [];
        const groups = new Map();
        for (const p of parts) {
            const key = `${p.prefix?.toLowerCase() ?? ''}\u0000${p.suffix?.toLowerCase() ?? ''}`;
            const group = groups.get(key) ?? { prefix: p.prefix, suffix: p.suffix, ids: [] };
            if (!group.ids.includes(p.id))
                group.ids.push(p.id);
            groups.set(key, group);
        }
        const out = [];
        for (const group of groups.values()) {
            const profileIds = [...prefixes]
                .filter(([, v]) => (group.prefix === null || (v.prefix ?? '').toLowerCase() === group.prefix.toLowerCase()) &&
                (group.suffix === null || (v.suffix ?? '').toLowerCase() === group.suffix.toLowerCase()))
                .map(([id]) => id);
            if (!profileIds.length)
                continue;
            out.push({
                id: { in: group.ids },
                OR: [
                    { feeProfileId: { in: profileIds } },
                    { dropProfileId: { in: profileIds } },
                ],
            });
        }
        return out;
    }
    static MAX_SEARCH_TOKENS = 500;
    static searchClause(term) {
        const q = term?.trim();
        if (!q)
            return {};
        if (/^\d+$/.test(q))
            return OrdersService_1.digitTermClause(q);
        const isPhone = /^[\d +()-]+$/.test(q) && (/^(\+|00)/.test(q) || !/\s/.test(q));
        if (isPhone) {
            const nat = OrdersService_1.nationalDigits(q);
            const ref = { reference: q };
            return nat ? { OR: [{ clientPhone: { startsWith: nat } }, ref] } : ref;
        }
        const looksLikeCode = (s) => s.includes('-') && /\d/.test(s);
        const tokens = [...new Set(q.split(/[\s,]+/).filter(Boolean))].slice(0, OrdersService_1.MAX_SEARCH_TOKENS);
        if (tokens.length <= 1) {
            const one = tokens[0] ?? q;
            if (/^\d+$/.test(one))
                return OrdersService_1.digitTermClause(one);
            const or = [
                { clientName: { contains: one } },
                { reference: one },
            ];
            if (looksLikeCode(one)) {
                or.push({
                    items: { some: { sku: { skuList: { code: { contains: one } } } } },
                });
            }
            return { OR: or };
        }
        const ids = [];
        const skuCodes = [];
        for (const tok of tokens) {
            if (/^\d+$/.test(tok))
                ids.push(BigInt(tok));
            else if (looksLikeCode(tok))
                skuCodes.push(tok);
        }
        const or = [];
        if (ids.length)
            or.push({ id: { in: ids } });
        if (skuCodes.length) {
            or.push({
                items: { some: { sku: { skuList: { code: { in: skuCodes } } } } },
            });
        }
        or.push({ reference: { in: tokens } });
        const nameShaped = tokens.length <= 5 &&
            q.length <= 60 &&
            tokens.every((t) => !/\d/.test(t) && !looksLikeCode(t));
        if (nameShaped)
            or.push({ clientName: { contains: tokens.join(' ') } });
        return { OR: or };
    }
    static dateClause(preset, from, to, field) {
        const w = (0, admin_util_1.resolveDateWindow)(preset ?? admin_args_1.DatePreset.all, from ?? undefined, to ?? undefined);
        if (!w.gte && !w.lt)
            return {};
        const col = DATE_COLUMN[field ?? 'created'];
        return {
            [col]: {
                ...(w.gte ? { gte: w.gte } : {}),
                ...(w.lt ? { lt: w.lt } : {}),
            },
        };
    }
    static nationalDigits(raw) {
        let d = raw.replace(/\D/g, '');
        if (/^(\+|00)/.test(raw.trim()))
            d = d.replace(/^0+/, '');
        for (const code of [
            '966',
            '971',
            '974',
            '973',
            '965',
            '968',
            '964',
            '962',
            '218',
        ]) {
            if (d.startsWith(code) && d.length > code.length) {
                d = d.slice(code.length);
                break;
            }
        }
        return d.replace(/^0+/, '');
    }
    signature(viewer, f) {
        const c = viewer.cold ?? null;
        const scope = viewer.agency
            ? viewer.agency.token
            : viewer.canViewAll
                ? c && (c.mode === 'only' || c.ids.length)
                    ? `all:${c.mode === 'only' ? 'c' : 'x'}${c.ids.join('.')}`
                    : 'all'
                :
                    c?.mode === 'only'
                        ? `u${viewer.id}:c${c.ids.join('.')}`
                        : `u${viewer.id}`;
        return [
            scope,
            f.statuses && f.statuses.length
                ? [...f.statuses].sort().join('+')
                : (f.status ?? '-'),
            (0, order_status_1.mergeOrderTypes)(f.type, f.types)?.join('+') ?? '-',
            f.countryId ?? '-',
            f.cityId ?? '-',
            OrdersService_1.merchantSet(f).join(',') || '-',
            f.unassigned ? 'unassigned' : (f.agentId ?? '-'),
            f.cancelReasonId ?? '-',
            f.cancelReasonLike?.trim().toLowerCase() || '-',
            f.extraKey ? `${f.extraKey}=${f.extraValue ?? ''}` : '-',
            f.productIds?.length
                ? [...f.productIds].sort((a, b) => a - b).join(',')
                : '-',
            f.skuIds?.length ? [...f.skuIds].sort().join(',') : '-',
            f.callCount ?? '-',
            f.payment ?? '-',
            f.failedShipping ? 'shipfail' : '-',
            f.search?.trim() || '-',
            `p${f.page ?? 1}`,
            `n${f.perPage ?? 25}`,
            `${f.sort ?? 'createdAt'}.${f.dir ?? 'desc'}`,
            `${f.dateField ?? 'created'}.${f.datePreset ?? 'all'}.${f.dateFrom ?? ''}.${f.dateTo ?? ''}`,
        ].join(':');
    }
    async failedShippingCount(viewer) {
        return (0, orders_cache_1.getOrLoadStamped)(this.cache, `ord:shipfail:count:${viewer.canViewAll ? 'all' : viewer.id}`, orders_cache_1.ORDER_LIST_TTL, (0, orders_cache_1.nsStamp)(this.cache, [orders_cache_1.ORDER_LIST_NS]), async () => this.db.order.count({
            where: await this.whereFor(viewer, { failedShipping: true }),
        }));
    }
    async list(viewer, f) {
        const key = (0, orders_cache_1.orderListStableKey)(this.signature(viewer, f));
        return (0, orders_cache_1.getOrLoadStamped)(this.cache, key, orders_cache_1.ORDER_LIST_TTL, (0, orders_cache_1.nsStamp)(this.cache, [orders_cache_1.ORDER_LIST_NS, ...orders_cache_1.ORDER_DOC_DEP_NS]), async () => {
            const where = await this.whereFor(viewer, f);
            const total = await this.db.order.count({ where });
            const { skip, take, info } = (0, admin_util_1.paginate)({ page: f.page ?? 1, perPage: f.perPage ?? 25 }, total);
            const dir = f.dir === 'asc' ? 'asc' : 'desc';
            const rows = await this.db.order.findMany({
                where,
                orderBy: (SORT_MAP[f.sort ?? ''] ?? SORT_MAP.createdAt)(dir),
                skip,
                take,
                select: {
                    id: true,
                    reference: true,
                    type: true,
                    status: true,
                    dispatchStage: true,
                    countryId: true,
                    currencyCode: true,
                    merchantId: true,
                    agentId: true,
                    assignedAt: true,
                    clientName: true,
                    clientPhone: true,
                    clientPhoneCode: true,
                    grandTotal: true,
                    finalTotal: true,
                    integrationId: true,
                    callAttempts: true,
                    noAnswerStreak: true,
                    stockManaged: true,
                    financeManaged: true,
                    payment: true,
                    feeProfileId: true,
                    dropProfileId: true,
                    confirmedAt: true,
                    cancelledAt: true,
                    closedAt: true,
                    deliveredAt: true,
                    returnedAt: true,
                    paidAt: true,
                    createdAt: true,
                    updatedAt: true,
                },
            });
            const prefixes = await this.prefixMap();
            const orderIds = rows.map((o) => o.id);
            const firstItems = orderIds.length
                ? await this.db.orderItem.findMany({
                    where: { orderId: { in: orderIds }, kind: 'primary' },
                    orderBy: { id: 'asc' },
                    distinct: ['orderId'],
                    select: {
                        orderId: true,
                        sku: {
                            select: {
                                products: { select: { titleEn: true, titleAr: true } },
                            },
                        },
                    },
                })
                : [];
            const firstByOrder = new Map(firstItems.map((i) => [
                i.orderId.toString(),
                {
                    en: i.sku?.products.titleEn ?? null,
                    ar: i.sku?.products.titleAr ?? null,
                },
            ]));
            const symCodes = [...new Set(rows.map((o) => o.currencyCode))];
            const symRows = symCodes.length
                ? await this.db.country.findMany({
                    where: {
                        currencyCode: { in: symCodes },
                        currencySymbol: { not: null },
                    },
                    select: { currencyCode: true, currencySymbol: true },
                })
                : [];
            const symbolByCode = new Map(symRows.map((c) => [c.currencyCode, c.currencySymbol]));
            const fin = await this.finBadgesFor(orderIds);
            const pendingReq = orderIds.length
                ? new Map((await this.db.orderFinalPriceRequest.findMany({
                    where: { orderId: { in: orderIds }, status: 'pending' },
                    select: { id: true, orderId: true },
                })).map((r) => [r.orderId.toString(), r.id.toString()]))
                : new Map();
            return {
                rows: rows.map((o) => {
                    const first = firstByOrder.get(o.id.toString()) ?? {
                        en: null,
                        ar: null,
                    };
                    const badge = fin.get(o.id.toString()) ?? null;
                    const { feeProfileId, dropProfileId, confirmedAt, cancelledAt, closedAt, deliveredAt, returnedAt, paidAt, ...rest } = o;
                    const payment = o.payment ?? 'unpaid';
                    const finished = o.type === 'call_center'
                        ? o.status === 'confirmed'
                            ? confirmedAt
                            : o.status === 'cancelled'
                                ? (cancelledAt ?? closedAt)
                                : null
                        : o.status === 'returned'
                            ? returnedAt
                            : o.status === 'delivered' &&
                                !(o.financeManaged && payment === 'unpaid')
                                ? payment === 'paid'
                                    ? (paidAt ?? deliveredAt)
                                    : deliveredAt
                                : null;
                    return {
                        ...rest,
                        finishedAt: finished?.toISOString() ?? null,
                        ...OrdersService_1.prefixOf(prefixes, feeProfileId, dropProfileId),
                        finalRequestId: pendingReq.get(o.id.toString()) ?? null,
                        profitKind: badge?.kind ?? null,
                        profitAmount: badge?.amount ?? null,
                        payment: o.payment ??
                            (o.paid ? 'paid' : 'unpaid'),
                        id: o.id.toString(),
                        currencySymbol: symbolByCode.get(o.currencyCode) ?? o.currencyCode,
                        merchantId: o.merchantId.toString(),
                        clientPhoneCode: o.clientPhoneCode ?? '',
                        agentId: o.agentId?.toString() ?? null,
                        dispatchStage: o.dispatchStage ?? null,
                        grandTotal: o.grandTotal.toString(),
                        payableTotal: (o.finalTotal ?? o.grandTotal).toFixed(2),
                        integrationId: o.integrationId ?? null,
                        firstProductEn: first.en,
                        firstProductAr: first.ar,
                        createdAt: o.createdAt.toISOString(),
                        updatedAt: o.updatedAt.toISOString(),
                        assignedAt: o.assignedAt?.toISOString() ?? null,
                    };
                }),
                pageInfo: info,
            };
        });
    }
    async qsInfoFor(orderIds) {
        const out = new Map();
        if (orderIds.length === 0)
            return out;
        const keys = orderIds.map((id) => `qs:info:${id}`);
        const hits = await this.cache.mgetStrings(keys);
        const missing = [];
        orderIds.forEach((id, i) => {
            const raw = hits[i];
            if (raw === null)
                return void missing.push(id);
            try {
                const v = JSON.parse(raw);
                out.set(id.toString(), { awb: v.a ?? null, sub: v.s ?? null });
            }
            catch {
                missing.push(id);
            }
        });
        if (missing.length === 0)
            return out;
        const loaded = new Map();
        try {
            const rows = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT order_id, awb, qs_substatus FROM qs_shipments
           WHERE order_id IN (${generated_1.Prisma.join(missing)}) AND awb IS NOT NULL
           ORDER BY epoch DESC, id DESC`);
            for (const r of rows) {
                const k = r.order_id.toString();
                if (!loaded.has(k)) {
                    loaded.set(k, { awb: r.awb, sub: r.qs_substatus || null });
                }
            }
        }
        catch {
            for (const id of missing)
                out.set(id.toString(), { awb: null, sub: null });
            return out;
        }
        const entries = [];
        for (const id of missing) {
            const info = loaded.get(id.toString()) ?? { awb: null, sub: null };
            out.set(id.toString(), info);
            entries.push([
                `qs:info:${id}`,
                JSON.stringify({ a: info.awb, s: info.sub }),
            ]);
        }
        await this.cache.msetEx(entries, 30 * 24 * 3600);
        return out;
    }
    async invalidateQs(...orderIds) {
        await this.cache.del(...orderIds.map((id) => `qs:info:${id}`));
    }
    async invalidateAwbWrite(orderId) {
        await this.invalidateQs(orderId);
        await this.cache.bumpVersion(orders_cache_1.ORDER_LIST_NS);
    }
    async invalidateQsByShipment(shipmentId) {
        try {
            const [r] = await this.db.$queryRaw `
        SELECT order_id FROM qs_shipments WHERE id = ${shipmentId}`;
            if (r)
                await this.invalidateQs(BigInt(r.order_id));
        }
        catch {
        }
    }
    async qsAwbFor(orderId) {
        return ((await this.qsInfoFor([orderId])).get(orderId.toString())?.awb ?? null);
    }
    async exportPage(viewer, f, page, perPage) {
        const where = await this.whereFor(viewer, f);
        const total = await this.db.order.count({ where });
        const { skip, take, info } = (0, admin_util_1.paginate)({ page, perPage }, total);
        const dir = f.dir === 'asc' ? 'asc' : 'desc';
        const rows = await this.db.order.findMany({
            where,
            orderBy: (SORT_MAP[f.sort ?? ''] ?? SORT_MAP.createdAt)(dir),
            skip,
            take,
            select: {
                id: true,
                reference: true,
                type: true,
                status: true,
                dispatchStage: true,
                countryId: true,
                country: { select: { nameEn: true } },
                currencyCode: true,
                merchantId: true,
                agentId: true,
                assignedAt: true,
                clientName: true,
                clientPhone: true,
                clientPhoneCode: true,
                clientPhoneAlt: true,
                clientEmail: true,
                clientCity: true,
                clientAddress: true,
                area: { select: { nameEn: true } },
                primaryTotal: true,
                liftTotal: true,
                grandTotal: true,
                finalTotal: true,
                deliveryFee: true,
                rtoFee: true,
                callAttempts: true,
                noAnswerStreak: true,
                cancelReason: { select: { content: true } },
                confirmedAt: true,
                deliveredAt: true,
                cancelledAt: true,
                createdAt: true,
                updatedAt: true,
                feeProfileId: true,
                dropProfileId: true,
                _count: { select: { items: true } },
            },
        });
        const prefixes = await this.prefixMap();
        const orderIds = rows.map((o) => o.id);
        const allItems = orderIds.length
            ? await this.db.orderItem.findMany({
                where: { orderId: { in: orderIds } },
                orderBy: { id: 'asc' },
                select: {
                    orderId: true,
                    kind: true,
                    qty: true,
                    unitPrice: true,
                    sku: {
                        select: {
                            skuList: { select: { code: true } },
                            products: {
                                select: {
                                    id: true,
                                    titleEn: true,
                                    titleAr: true,
                                    thumbnail: true,
                                },
                            },
                        },
                    },
                },
            })
            : [];
        const KIND_RANK = {
            primary: 0,
            up_sell: 1,
            cross_sell: 2,
            free_gift: 3,
        };
        const linesByOrder = new Map();
        for (const i of allItems) {
            const k = i.orderId.toString();
            const list = linesByOrder.get(k) ?? [];
            list.push({
                kind: i.kind,
                sku: i.sku?.skuList.code ?? '',
                pieces: i.qty,
                unitPrice: i.unitPrice ? i.unitPrice.toFixed(2) : '',
                product: i.sku?.products.titleEn ?? i.sku?.products.titleAr ?? '',
                productId: i.sku?.products.id?.toString() ?? '',
                thumbnail: (0, public_urls_1.absoluteMediaUrl)(i.sku?.products.thumbnail),
            });
            linesByOrder.set(k, list);
        }
        for (const list of linesByOrder.values()) {
            list.sort((x, y) => (KIND_RANK[x.kind] ?? 9) - (KIND_RANK[y.kind] ?? 9));
        }
        const qsByOrder = await this.qsInfoFor(orderIds);
        const NO_LINE = {
            kind: '',
            sku: '',
            pieces: 0,
            unitPrice: '',
            product: '',
            productId: '',
            thumbnail: undefined,
        };
        return {
            consumed: rows.length,
            rows: rows.flatMap((o) => {
                const base = {
                    id: (0, order_prefix_1.displayOrderId)(o.id, OrdersService_1.prefixOf(prefixes, o.feeProfileId, o.dropProfileId).idPrefix, OrdersService_1.prefixOf(prefixes, o.feeProfileId, o.dropProfileId).idSuffix),
                    reference: o.reference ?? '',
                    awb: qsByOrder.get(o.id.toString())?.awb ?? '',
                    type: o.type,
                    status: o.status,
                    dispatchStage: o.dispatchStage ?? '',
                    country: o.country?.nameEn ?? '',
                    currencyCode: o.currencyCode,
                    merchantId: o.merchantId.toString(),
                    agentId: o.agentId?.toString() ?? null,
                    assignedAt: o.assignedAt?.toISOString() ?? null,
                    clientName: o.clientName,
                    clientPhone: o.clientPhone,
                    mobile: `${o.clientPhoneCode}${o.clientPhone}`.replace(/\D/g, ''),
                    clientPhoneAlt: o.clientPhoneAlt ?? '',
                    clientEmail: o.clientEmail ?? '',
                    clientCity: o.clientCity ?? '',
                    clientAddress: o.clientAddress ?? '',
                    area: o.area?.nameEn ?? '',
                    paymentType: 'COD',
                    weight: '',
                    itemCount: o._count.items,
                    primaryTotal: o.primaryTotal.toFixed(2),
                    liftTotal: o.liftTotal.toFixed(2),
                    grandTotal: o.grandTotal.toFixed(2),
                    payableTotal: (o.finalTotal ?? o.grandTotal).toFixed(2),
                    deliveryFee: o.deliveryFee.toFixed(2),
                    rtoFee: o.rtoFee.toFixed(2),
                    callAttempts: o.callAttempts,
                    noAnswerStreak: o.noAnswerStreak,
                    cancelReason: o.cancelReason?.content ?? '',
                    confirmedAt: o.confirmedAt?.toISOString() ?? null,
                    deliveredAt: o.deliveredAt?.toISOString() ?? null,
                    cancelledAt: o.cancelledAt?.toISOString() ?? null,
                    createdAt: o.createdAt.toISOString(),
                    updatedAt: o.updatedAt.toISOString(),
                };
                const lines = linesByOrder.get(o.id.toString());
                return (lines?.length ? lines : [NO_LINE]).map((l) => ({
                    ...base,
                    lineKind: l.kind,
                    sku: l.sku,
                    pieces: l.pieces,
                    unitPrice: l.unitPrice,
                    product: l.product,
                    productId: l.productId,
                    productThumb: l.thumbnail,
                }));
            }),
            total: info.total,
        };
    }
    async counts(viewer, f) {
        const listOnly = {
            ...f,
            status: null,
            statuses: null,
            page: null,
            perPage: null,
            sort: null,
            dir: null,
        };
        const sig = this.signature(viewer, listOnly);
        return (0, orders_cache_1.getOrLoadStamped)(this.cache, (0, orders_cache_1.orderCountsStableKey)(sig), orders_cache_1.ORDER_COUNTS_TTL, (0, orders_cache_1.nsStamp)(this.cache, [orders_cache_1.ORDER_COUNTS_NS]), async () => {
            const grouped = await this.db.order.groupBy({
                by: ['status'],
                where: await this.whereFor(viewer, listOnly),
                _count: { _all: true },
            });
            const byStatus = new Map(grouped.map((g) => [g.status, g._count._all]));
            return order_status_1.ORDER_STATUSES.map((s) => ({
                status: s,
                count: byStatus.get(s) ?? 0,
            }));
        });
    }
    rollupScope(viewer, f) {
        const typeSet = (0, order_status_1.mergeOrderTypes)(f.type, f.types);
        if (f.search?.trim() ||
            f.productIds?.length ||
            f.skuIds?.length ||
            f.cityId ||
            f.callCount ||
            f.payment ||
            f.cancelReasonId ||
            f.ids?.length ||
            (typeSet && typeSet.length > 1) ||
            (f.dateField && f.dateField !== 'created')) {
            return null;
        }
        const w = (0, admin_util_1.resolveDateWindow)(f.datePreset ?? admin_args_1.DatePreset.all, f.dateFrom ?? undefined, f.dateTo ?? undefined);
        if ((w.gte && !(0, order_money_rollup_service_1.isLocalMidnight)(w.gte)) || (w.lt && !(0, order_money_rollup_service_1.isLocalMidnight)(w.lt))) {
            return null;
        }
        return {
            viewerId: viewer.canViewAll || viewer.agency ? null : viewer.id,
            merchantIn: viewer.agency
                ? viewer.agency.ids
                : viewer.cold?.mode === 'only'
                    ? viewer.cold.ids
                    : null,
            merchantNotIn: viewer.canViewAll && viewer.cold?.mode === 'exclude'
                ? viewer.cold.ids
                : null,
            merchantIds: OrdersService_1.merchantSet(f),
            agentId: f.agentId ? BigInt(f.agentId) : null,
            unassigned: !!f.unassigned,
            countryId: f.countryId ?? null,
            type: typeSet?.[0] ?? null,
            fromDay: w.gte ? (0, order_money_rollup_service_1.localDay)(w.gte) : null,
            toDay: w.lt ? (0, order_money_rollup_service_1.localDay)(w.lt) : null,
        };
    }
    async moneySummary(viewer, f) {
        const scope = this.rollupScope(viewer, f);
        if (scope && (await this.rollup.isReady())) {
            return this.moneyFromRollup(viewer, f, scope);
        }
        return this.moneyLive(viewer, f);
    }
    async moneyFromRollup(viewer, f, scope) {
        const listOnly = {
            ...f,
            page: null,
            perPage: null,
            sort: null,
            dir: null,
        };
        const v = await this.cache.version(orders_cache_1.ORDER_MONEY_NS);
        return this.cache.getOrLoad((0, orders_cache_1.orderMoneyKey)(v, this.signature(viewer, listOnly)), orders_cache_1.ORDER_MONEY_TTL, async () => {
            const all = await this.rollup.groups(scope);
            const wanted = f.statuses?.length ? f.statuses : f.status ? [f.status] : null;
            const groups = wanted ? all.filter((g) => wanted.includes(g.status)) : all;
            const symbols = await this.currencySymbols(groups.map((g) => g.currencyCode));
            return (0, order_money_summary_1.foldRollup)(groups, (code) => symbols.get(code) ?? null);
        });
    }
    async currencySymbols(codes) {
        const symbols = new Map();
        await Promise.all([...new Set(codes)].map(async (code) => {
            const row = await this.db.country.findFirst({
                where: { currencyCode: code, currencySymbol: { not: null } },
                select: { currencySymbol: true },
            });
            symbols.set(code, row?.currencySymbol ?? null);
        }));
        return symbols;
    }
    async moneyLive(viewer, f) {
        const listOnly = {
            ...f,
            page: null,
            perPage: null,
            sort: null,
            dir: null,
        };
        const sig = this.signature(viewer, listOnly);
        return (0, orders_cache_1.getOrLoadStamped)(this.cache, (0, orders_cache_1.orderMoneyFallbackKey)(sig), orders_cache_1.ORDER_COUNTS_TTL, (0, orders_cache_1.nsStamp)(this.cache, [orders_cache_1.ORDER_COUNTS_NS, ...orders_cache_1.ORDER_DOC_DEP_NS]), async () => {
            const grouped = await this.db.order.groupBy({
                by: ['status', 'currencyCode', 'exchangeRate', 'financeManaged', 'payment'],
                where: await this.whereFor(viewer, listOnly),
                _count: { _all: true },
                _sum: {
                    grandTotal: true,
                    primaryCostTotal: true,
                    liftCostTotal: true,
                    freeGiftCost: true,
                    deliveryFee: true,
                    callcenterFee: true,
                    rtoFee: true,
                    feesTotal: true,
                },
            });
            const symbols = await this.currencySymbols(grouped.map((g) => g.currencyCode));
            return (0, order_money_summary_1.foldMoneySummary)(grouped.map((g) => ({
                status: g.status,
                currencyCode: g.currencyCode,
                exchangeRate: g.exchangeRate,
                count: g._count._all,
                awaitingPayment: g.status === 'delivered' &&
                    g.financeManaged &&
                    g.payment === 'unpaid',
                ...g._sum,
            })), (code) => symbols.get(code) ?? null);
        });
    }
    async countriesWithOrders(viewer) {
        const scope = viewer.agency
            ? viewer.agency.token
            : viewer.canViewAll
                ? 'all'
                : `u:${viewer.id}`;
        return this.cache.getOrLoad((0, orders_cache_1.orderCountriesKey)(scope), orders_cache_1.ORDER_COUNTRIES_TTL, async () => {
            const countries = await this.db.country.findMany({
                where: { deletedAt: null },
                select: { id: true },
            });
            const scoped = this.scopeFor(viewer);
            const probes = await Promise.all(countries.map(async (c) => ({
                id: c.id,
                has: !!(await this.db.order.findFirst({
                    where: { countryId: c.id, deletedAt: null, ...scoped },
                    select: { id: true },
                })),
            })));
            return probes.filter((p) => p.has).map((p) => p.id);
        });
    }
    async agentOptions() {
        return this.cache.getOrLoad(orders_cache_1.ORDER_AGENTS_KEY, orders_cache_1.ORDER_AGENTS_TTL, async () => {
            const rows = await this.db.users.findMany({
                where: {
                    deleted_at: null,
                    status: 'active',
                    user_roles: {
                        some: { roles: { key: { in: [...OPERATOR_ROLE_KEYS] } } },
                    },
                },
                select: {
                    id: true,
                    first_name: true,
                    last_name: true,
                    username: true,
                },
                orderBy: [{ first_name: 'asc' }, { username: 'asc' }],
                take: 500,
            });
            return rows.map((u) => ({
                id: u.id.toString(),
                label: `${u.first_name} ${u.last_name}`.trim() || u.username,
            }));
        });
    }
    async isAssignableAgent(agentId) {
        const options = await this.agentOptions();
        return options.some((o) => o.id === agentId.toString());
    }
    async neighbors(viewer, id) {
        const base = {
            deletedAt: null,
            status: { in: ['pending', 'processing', 'delayed'] },
            ...this.scopeFor(viewer),
            ...(OrdersService_1.coldClause(viewer)
                ? { AND: [OrdersService_1.coldClause(viewer)] }
                : {}),
        };
        const [prev, next] = await Promise.all([
            this.db.order.findFirst({
                where: { ...base, id: { lt: id } },
                orderBy: { id: 'desc' },
                select: { id: true },
            }),
            this.db.order.findFirst({
                where: { ...base, id: { gt: id } },
                orderBy: { id: 'asc' },
                select: { id: true },
            }),
        ]);
        return {
            prevId: prev?.id.toString() ?? null,
            nextId: next?.id.toString() ?? null,
        };
    }
    static optLimit(limit) {
        return Math.min(Math.max(limit ?? 20, 1), 50);
    }
    async marketerOptions(search, limit, canViewPii = false, agency = null) {
        const q = (search ?? '').trim();
        const take = OrdersService_1.optLimit(limit);
        return (0, orders_cache_1.getOrLoadStamped)(this.cache, (0, orders_cache_1.orderFilterOptKey)('mkt', `${agency ? agency.token : 'all'}:${canViewPii ? 'pii' : 'nopii'}:${q.toLowerCase()}:${take}`), orders_cache_1.ORDER_FILTER_OPT_TTL, (0, orders_cache_1.nsStamp)(this.cache, ['admincount']), async () => {
            const found = (0, search_query_1.searchWhere)(q, (tok) => [
                { first_name: { contains: tok } },
                { last_name: { contains: tok } },
                { username: { contains: tok } },
                ...(canViewPii
                    ? [{ email: { contains: tok } }, { phone: { contains: tok } }]
                    : []),
            ], (id) => ({ id }));
            const rows = await this.db.users.findMany({
                where: {
                    deleted_at: null,
                    ...(agency
                        ? {
                            AND: [{ OR: [{ agency_id: agency.id }, { id: agency.id }] }, ...(found ? [found] : [])],
                        }
                        : {
                            user_roles: { some: { roles: { key: { in: ['merchant', 'agency'] } } } },
                            ...(found ?? {}),
                        }),
                },
                select: { id: true, username: true },
                orderBy: [{ first_name: 'asc' }, { username: 'asc' }],
                take,
            });
            return rows.map((u) => ({
                id: u.id.toString(),
                label: (0, merchant_ref_1.merchantRef)(u.id, u.username, canViewPii),
            }));
        });
    }
    async productOptions(search, limit) {
        const q = (search ?? '').trim();
        const take = OrdersService_1.optLimit(limit);
        return (0, orders_cache_1.getOrLoadStamped)(this.cache, (0, orders_cache_1.orderFilterOptKey)('prod', `${q.toLowerCase()}:${take}`), orders_cache_1.ORDER_FILTER_OPT_TTL, (0, orders_cache_1.nsStamp)(this.cache, ['catalog']), async () => {
            const rows = await this.db.product.findMany({
                where: {
                    deletedAt: null,
                    ...((0, search_query_1.searchWhere)(q, (w) => [
                        { titleEn: { contains: w } },
                        { titleAr: { contains: w } },
                    ], (id) => {
                        const n = (0, search_query_1.intId)(id);
                        return n === null ? null : { id: n };
                    }) ?? {}),
                },
                select: { id: true, titleEn: true, titleAr: true, thumbnail: true },
                orderBy: { titleEn: 'asc' },
                take,
            });
            return rows.map((p) => ({
                productId: p.id,
                titleEn: p.titleEn,
                titleAr: p.titleAr,
                thumbnail: p.thumbnail,
            }));
        });
    }
    async skuOptions(search, limit) {
        const q = (search ?? '').trim();
        const take = OrdersService_1.optLimit(limit);
        return (0, orders_cache_1.getOrLoadStamped)(this.cache, (0, orders_cache_1.orderFilterOptKey)('sku', `${q.toLowerCase()}:${take}`), orders_cache_1.ORDER_FILTER_OPT_TTL, (0, orders_cache_1.nsStamp)(this.cache, ['catalog']), async () => {
            const rows = await this.db.productSku.findMany({
                where: {
                    deletedAt: null,
                    ...(q
                        ? {
                            OR: [
                                { skuList: { code: { contains: q } } },
                                { products: { titleEn: { contains: q } } },
                                { products: { titleAr: { contains: q } } },
                            ],
                        }
                        : {}),
                },
                select: {
                    id: true,
                    skuList: { select: { code: true } },
                    varietyJson: true,
                    products: { select: { titleEn: true, titleAr: true } },
                },
                orderBy: { skuList: { code: 'asc' } },
                take,
            });
            return rows.map((s) => ({
                skuId: s.id.toString(),
                code: s.skuList.code,
                titleEn: s.products?.titleEn ?? '',
                titleAr: s.products?.titleAr ?? '',
                variety: OrdersService_1.skuVariety(s.varietyJson),
            }));
        });
    }
    async quickSearch(viewer, termRaw) {
        const term = (termRaw ?? '').trim();
        if (term.length < 2)
            return { orders: [], products: [] };
        const scope = viewer.agency
            ? viewer.agency.token
            : viewer.canViewAll
                ? 'all'
                : `u${viewer.id}`;
        const adminV = await this.cache.version('admincount');
        const key = (0, orders_cache_1.orderFilterOptKey)('quick', `v${adminV}:${scope}:${term.toLowerCase()}`);
        const take = OrdersService_1.QUICK_LIMIT;
        const plan = OrdersService_1.quickPlan(term);
        return (0, orders_cache_1.getOrLoadStamped)(this.cache, key, orders_cache_1.ORDER_FILTER_OPT_TTL, (0, orders_cache_1.nsStamp)(this.cache, [orders_cache_1.ORDER_LIST_NS, 'catalog']), async () => {
            const [orderRows, productRows] = await Promise.all([
                plan.orderWhere
                    ? this.db.order.findMany({
                        where: {
                            deletedAt: null,
                            AND: [this.scopeFor(viewer), plan.orderWhere],
                        },
                        orderBy: { id: 'desc' },
                        take,
                        select: { id: true, clientName: true, clientPhone: true },
                    })
                    : Promise.resolve([]),
                plan.productWhere
                    ? this.db.product.findMany({
                        where: { deletedAt: null, AND: [plan.productWhere] },
                        orderBy: { titleEn: 'asc' },
                        take,
                        select: {
                            id: true,
                            titleEn: true,
                            titleAr: true,
                            slug: true,
                            thumbnail: true,
                            price: true,
                        },
                    })
                    : Promise.resolve([]),
            ]);
            const orderIds = orderRows.map((o) => o.id);
            const firstItems = orderIds.length
                ? await this.db.orderItem.findMany({
                    where: { orderId: { in: orderIds }, kind: 'primary' },
                    orderBy: { id: 'asc' },
                    distinct: ['orderId'],
                    select: {
                        orderId: true,
                        sku: {
                            select: { products: { select: { thumbnail: true } } },
                        },
                    },
                })
                : [];
            const thumbByOrder = new Map(firstItems.map((i) => [
                i.orderId.toString(),
                (0, public_urls_1.absoluteMediaUrl)(i.sku?.products.thumbnail) ?? null,
            ]));
            return {
                orders: orderRows.map((o) => ({
                    id: o.id.toString(),
                    clientName: o.clientName,
                    phone: o.clientPhone ?? null,
                    thumbnail: thumbByOrder.get(o.id.toString()) ?? null,
                })),
                products: productRows.map((p) => ({
                    id: p.id.toString(),
                    titleEn: p.titleEn,
                    titleAr: p.titleAr,
                    slug: p.slug,
                    thumbnail: (0, public_urls_1.absoluteMediaUrl)(p.thumbnail) ?? null,
                    price: p.price != null ? p.price.toFixed(2) : null,
                })),
            };
        });
    }
    static QUICK_LIMIT = 6;
    static quickPlan(q) {
        const skuWhere = {
            product_skus: { some: { skuList: { code: { contains: q } } } },
        };
        if (/^\d+$/.test(q)) {
            const or = [];
            if (q.length <= 15)
                or.push({ id: BigInt(q) });
            or.push({ clientPhone: { startsWith: q } });
            or.push({ reference: q });
            return { orderWhere: { OR: or }, productWhere: skuWhere };
        }
        if (/^[\d+()\s-]+$/.test(q) && /\d/.test(q)) {
            const nat = OrdersService_1.nationalDigits(q);
            const ref = { reference: q };
            return {
                orderWhere: nat
                    ? { OR: [{ clientPhone: { startsWith: nat } }, ref] }
                    : ref,
                productWhere: null,
            };
        }
        if (q.includes('-') && /\d/.test(q)) {
            return { orderWhere: { reference: q }, productWhere: skuWhere };
        }
        return {
            orderWhere: { OR: [{ clientName: { contains: q } }, { reference: q }] },
            productWhere: {
                OR: [
                    { titleEn: { contains: q } },
                    { titleAr: { contains: q } },
                    { titleRu: { contains: q } },
                    { descriptionEn: { contains: q } },
                    { descriptionAr: { contains: q } },
                    { descriptionRu: { contains: q } },
                    { product_skus: { some: { skuList: { code: { contains: q } } } } },
                ],
            },
        };
    }
    static skuVariety(json) {
        if (!json)
            return null;
        let v = json;
        if (typeof v === 'string') {
            try {
                v = JSON.parse(v);
            }
            catch {
                return null;
            }
        }
        if (!v || typeof v !== 'object')
            return null;
        const parts = Object.values(v)
            .filter((x) => typeof x === 'string' && x.trim() !== '')
            .map((x) => x.trim());
        return parts.length ? parts.join(' / ') : null;
    }
    async itemOfferability(merchantKey, items) {
        const out = new Map();
        const primaries = items.filter((i) => i.kind === 'primary');
        for (const i of items) {
            out.set(i.id, {
                canUpsell: false,
                canCrossSell: false,
                upsellPrice: null,
                primaryMinPrice: null,
                primaryPickerPrice: null,
            });
        }
        if (primaries.length === 0)
            return out;
        const crossSellSources = await this.sellPrices.crossSellSources(merchantKey, primaries.map((i) => i.skuId));
        const skuRows = await this.db.productSku.findMany({
            where: { id: { in: primaries.map((i) => i.skuId) } },
            select: { id: true, traderPrice: true, countryId: true },
        });
        const priceable = skuRows
            .filter((s) => s.traderPrice !== null)
            .map((s) => ({
            id: s.id,
            traderPrice: s.traderPrice,
            countryId: s.countryId,
        }));
        const upsellPrices = await this.sellPrices.upSellMap(merchantKey, skuRows.map((s) => ({
            id: s.id,
            traderPrice: s.traderPrice,
            countryId: s.countryId,
        })));
        const primaryFloors = await this.sellPrices.primaryMap(priceable, merchantKey);
        for (const i of primaries) {
            out.set(i.id, {
                canUpsell: upsellPrices.has(i.skuId),
                canCrossSell: crossSellSources.has(i.skuId),
                upsellPrice: upsellPrices.get(i.skuId) ?? null,
                primaryMinPrice: primaryFloors?.get(i.skuId)?.floor ?? null,
                primaryPickerPrice: primaryFloors?.get(i.skuId)?.suggested ?? null,
            });
        }
        return out;
    }
    async dropLiftRates(countryId, pinnedProfileId) {
        const profiles = await this.db.profileFee.findMany({
            where: {
                OR: [
                    ...(pinnedProfileId !== null ? [{ id: pinnedProfileId }] : []),
                    { operation: 'dropshipping', countryId },
                ],
            },
            select: { id: true, countryId: true, public: true, details: true },
        });
        const id = (0, lift_fees_1.pickDropProfileId)(profiles, countryId, pinnedProfileId);
        const row = profiles.find((p) => p.id === id);
        return row
            ? (0, lift_fees_1.liftRatesOf)(row.details)
            : null;
    }
    async estimateShipmentFees(countryId, primaryProductIds, drop) {
        if (drop) {
            const p = await this.db.profileFee.findUnique({
                where: { id: drop.profileId },
                select: { details: true },
            });
            const legs = (0, drop_phases_1.profileLegs)(p?.details, drop.phases);
            return {
                deliveryFee: new generated_1.Prisma.Decimal(legs.deliveryFee).toFixed(2),
                callcenterFee: new generated_1.Prisma.Decimal(legs.callcenterFee).toFixed(2),
            };
        }
        const cf = await this.db.countryFee.findUnique({
            where: { countryId },
            select: { deliveryFee: true, callcenterFee: true },
        });
        let deliveryFee = cf?.deliveryFee ?? new generated_1.Prisma.Decimal(0);
        const callcenterFee = cf?.callcenterFee ?? new generated_1.Prisma.Decimal(0);
        const productIds = [...new Set(primaryProductIds)];
        if (productIds.length === 1) {
            const pco = await this.db.productCountryOffer.findUnique({
                where: { productId_countryId: { productId: productIds[0], countryId } },
                select: { deliveryFeeOverride: true },
            });
            if (pco?.deliveryFeeOverride != null)
                deliveryFee = pco.deliveryFeeOverride;
        }
        return {
            deliveryFee: deliveryFee.toFixed(2),
            callcenterFee: callcenterFee.toFixed(2),
        };
    }
    async finBadgesFor(orderIds) {
        const out = new Map();
        if (orderIds.length === 0)
            return out;
        const finVer = await this.cache.version(orders_cache_1.ORDER_FIN_NS);
        const keys = orderIds.map((id) => (0, orders_cache_1.orderFinKey)(id));
        const hits = await this.cache.mgetStrings(keys);
        const missing = [];
        orderIds.forEach((id, i) => {
            const raw = hits[i];
            if (raw === null)
                return void missing.push(id);
            try {
                const w = JSON.parse(raw);
                if (w.v !== finVer)
                    return void missing.push(id);
                out.set(id.toString(), w.b
                    ? { kind: w.b.k, amount: w.b.a }
                    : null);
            }
            catch {
                missing.push(id);
            }
        });
        if (missing.length === 0)
            return out;
        const ZERO = new generated_1.Prisma.Decimal(0);
        const orders = await this.db.order.findMany({
            where: { id: { in: missing } },
            select: {
                id: true,
                type: true,
                status: true,
                countryId: true,
                feeProfileId: true,
                dropProfileId: true,
                callCenterOn: true,
                logisticOn: true,
                financeManaged: true,
                deductCost: true,
                feeFree: true,
                feePayerId: true,
                payment: true,
                epoch: true,
                primaryTotal: true,
                deliveryFee: true,
                rtoFee: true,
                callcenterFee: true,
                liftSplitBp: true,
                feesTotal: true,
                grandTotal: true,
                finalTotal: true,
                integration: { select: { feeProfileId: true } },
                items: {
                    select: {
                        kind: true,
                        qty: true,
                        unitCost: true,
                        unitPrice: true,
                        sku: { select: { productId: true } },
                    },
                },
            },
        });
        const feeRows = await this.db.orderFee.findMany({
            where: { orderId: { in: missing } },
            select: { orderId: true, epoch: true, feeKey: true, amount: true },
        });
        const epochOf = new Map(orders.map((o) => [o.id.toString(), o.epoch]));
        const accruedBy = new Map();
        const keysBy = new Map();
        for (const f of feeRows) {
            const k = f.orderId.toString();
            if (epochOf.get(k) !== f.epoch)
                continue;
            accruedBy.set(k, (accruedBy.get(k) ?? ZERO).add(f.amount));
            const m = keysBy.get(k) ?? new Map();
            m.set(f.feeKey, f.amount);
            keysBy.set(k, m);
        }
        const OPEN_END = ['delivered', 'returned', 'cancelled'];
        const profileIds = [
            ...new Set(orders
                .filter((o) => o.feeProfileId !== null)
                .map((o) => o.feeProfileId)),
        ];
        const profiles = profileIds.length
            ? await this.db.profileFee.findMany({
                where: { id: { in: profileIds } },
                select: { id: true, details: true, payment: true },
            })
            : [];
        const paymentBy = new Map(profiles.map((p) => [p.id, p.payment]));
        const detailsBy = new Map(profiles.map((p) => [
            p.id,
            p.details,
        ]));
        const projectDeliveredFees = (o) => {
            if (o.feeFree || o.feePayerId != null)
                return new generated_1.Prisma.Decimal(0);
            const qty = (kind) => o.items.filter((i) => i.kind === kind).reduce((n, i) => n + i.qty, 0);
            return (0, fee_projection_1.sumFeeLines)((0, fee_projection_1.projectDeliveredFeeLines)({
                details: detailsBy.get(o.feeProfileId) ?? null,
                accrued: keysBy.get(o.id.toString()) ?? new Map(),
                upsellQty: qty('up_sell'),
                crosssellQty: qty('cross_sell'),
            }));
        };
        const needsRate = orders.filter((o) => o.type === 'drop_shipping' &&
            !o.feeFree &&
            (isUnpaid(o) ||
                (o.status !== 'delivered' &&
                    o.status !== 'returned' &&
                    o.status !== 'cancelled')));
        const countryIds = [...new Set(needsRate.map((o) => o.countryId))];
        const cfs = countryIds.length
            ? await this.db.countryFee.findMany({
                where: { countryId: { in: countryIds } },
                select: { countryId: true, deliveryFee: true, callcenterFee: true },
            })
            : [];
        const cfBy = new Map(cfs.map((c) => [c.countryId, c]));
        const productOf = (o) => {
            const ids = [
                ...new Set(o.items.filter((i) => i.kind === 'primary').map((i) => i.sku.productId)),
            ];
            return ids.length === 1 ? ids[0] : null;
        };
        const offerProductIds = [
            ...new Set(needsRate.map(productOf).filter((p) => p !== null)),
        ];
        const offers = offerProductIds.length
            ? await this.db.productCountryOffer.findMany({
                where: {
                    productId: { in: offerProductIds },
                    countryId: { in: countryIds },
                },
                select: {
                    productId: true,
                    countryId: true,
                    deliveryFeeOverride: true,
                },
            })
            : [];
        const offerBy = new Map(offers.map((p) => [`${p.productId}:${p.countryId}`, p.deliveryFeeOverride]));
        const dropOrders = orders.filter((o) => o.type === 'drop_shipping' && o.feeProfileId === null);
        const pinnedIds = [
            ...new Set(dropOrders
                .map((o) => o.dropProfileId ?? o.integration?.feeProfileId)
                .filter((p) => typeof p === 'number')),
        ];
        const dropProfiles = dropOrders.length
            ? await this.db.profileFee.findMany({
                where: {
                    OR: [
                        {
                            operation: 'dropshipping',
                            countryId: { in: [...new Set(dropOrders.map((o) => o.countryId))] },
                        },
                        ...(pinnedIds.length ? [{ id: { in: pinnedIds } }] : []),
                    ],
                },
                select: { id: true, countryId: true, public: true, details: true },
            })
            : [];
        const projectedLiftFee = (o) => {
            if (o.feePayerId != null)
                return ZERO;
            const pid = (0, lift_fees_1.pickDropProfileId)(dropProfiles, o.countryId, o.dropProfileId ?? o.integration?.feeProfileId ?? null);
            const row = dropProfiles.find((p) => p.id === pid);
            if (!row)
                return ZERO;
            const qty = (kind) => o.items.filter((i) => i.kind === kind).reduce((n, i) => n + i.qty, 0);
            return (0, lift_fees_1.sumLiftFeeLines)((0, lift_fees_1.projectLiftFeeLines)((0, lift_fees_1.liftRatesOf)(row.details), { upsell: qty('up_sell'), crosssell: qty('cross_sell') }));
        };
        const entries = [];
        for (const o of orders) {
            const payerPays = o.feePayerId != null;
            const accrued = payerPays ? ZERO : (accruedBy.get(o.id.toString()) ?? ZERO);
            const feesNow = payerPays ? ZERO : (o.feesTotal ?? accrued);
            let badge = null;
            if (o.status === 'returned') {
                const kept = o.payment === 'refunded' && feesNow.isZero() && !payerPays
                    ? o.deliveryFee.add(o.callcenterFee ?? ZERO)
                    : feesNow;
                badge = payerPays
                    ? null
                    : { kind: 'fees', amount: o.rtoFee.add(kept).toFixed(2) };
            }
            else if (o.status === 'cancelled') {
                if (accrued.gt(0))
                    badge = { kind: 'fees', amount: accrued.toFixed(2) };
            }
            else if (o.feeProfileId !== null) {
                const open = !OPEN_END.includes(o.status);
                const fees = open ? projectDeliveredFees(o) : feesNow;
                const paymentOn = paymentBy.get(o.feeProfileId) ?? o.financeManaged;
                if (paymentOn) {
                    const payable = o.finalTotal ?? o.grandTotal;
                    const t = (0, order_money_1.rollUp)(o.items, o.primaryTotal, o.deductCost);
                    const cost = t.primaryCostTotal
                        .add(t.liftCostTotal)
                        .add(t.freeGiftCost);
                    badge = {
                        kind: open || isUnpaid(o) ? 'estimated' : 'actual',
                        amount: payable.minus(fees).minus(cost).toFixed(2),
                    };
                }
                else {
                    badge = { kind: 'fees', amount: fees.toFixed(2) };
                }
            }
            else {
                const totals = (0, order_money_1.rollUp)(o.items, o.primaryTotal, o.deductCost);
                let deliveryFee = payerPays ? ZERO : o.deliveryFee;
                let callcenterFee = payerPays ? ZERO : (o.callcenterFee ?? ZERO);
                if (needsRate.includes(o) && !payerPays) {
                    const cf = cfBy.get(o.countryId);
                    deliveryFee = cf?.deliveryFee ?? ZERO;
                    callcenterFee = cf?.callcenterFee ?? ZERO;
                    const pid = productOf(o);
                    const ov = pid === null ? null : offerBy.get(`${pid}:${o.countryId}`);
                    if (ov != null)
                        deliveryFee = ov;
                    if (o.dropProfileId) {
                        const legs = (0, drop_phases_1.profileLegs)(dropProfiles.find((p) => p.id === o.dropProfileId)?.details, (0, drop_phases_1.phasesOf)(o));
                        deliveryFee = new generated_1.Prisma.Decimal(legs.deliveryFee);
                        callcenterFee = new generated_1.Prisma.Decimal(legs.callcenterFee);
                    }
                }
                const s = (0, order_money_1.settle)({
                    primaryTotal: o.primaryTotal,
                    primaryCostTotal: totals.primaryCostTotal,
                    deliveryFee,
                    rtoFee: payerPays ? ZERO : (o.rtoFee ?? ZERO),
                    callcenterFee,
                    liftTotal: totals.liftTotal,
                    liftCostTotal: totals.liftCostTotal,
                    freeGiftCost: totals.freeGiftCost,
                });
                const hasAccruedLift = [...(keysBy.get(o.id.toString())?.keys() ?? [])].some((k) => lift_fees_1.LIFT_FEE_KEYS.includes(k));
                const dropLift = o.feeProfileId === null &&
                    !o.feeFree &&
                    !hasAccruedLift &&
                    (o.status !== 'delivered' || isUnpaid(o))
                    ? projectedLiftFee(o)
                    : ZERO;
                const fees = o.feeProfileId !== null && !OPEN_END.includes(o.status)
                    ? projectDeliveredFees(o)
                    : feesNow.add(dropLift);
                badge = {
                    kind: o.status === 'delivered' && !isUnpaid(o) ? 'actual' : 'estimated',
                    amount: s.payout.minus(fees).toFixed(2),
                };
            }
            out.set(o.id.toString(), badge);
            entries.push([
                (0, orders_cache_1.orderFinKey)(o.id),
                JSON.stringify({
                    v: finVer,
                    b: badge ? { k: badge.kind, a: badge.amount } : null,
                }),
            ]);
        }
        await this.cache.msetEx(entries, orders_cache_1.ORDER_FIN_TTL);
        return out;
    }
    async estimatedFeesFor(order, status) {
        if (order.feeProfileId === null || order.feeFree)
            return { lines: [], paymentOn: order.financeManaged };
        const profile = await this.db.profileFee.findUnique({
            where: { id: order.feeProfileId },
            select: { details: true, payment: true },
        });
        const paymentOn = profile?.payment ?? order.financeManaged;
        if (['delivered', 'returned', 'cancelled'].includes(status))
            return { lines: [], paymentOn };
        const accrued = new Map();
        for (const f of order.fees ?? [])
            if (f.epoch === order.epoch)
                accrued.set(f.feeKey, f.amount);
        const qty = (kind) => order.items.filter((i) => i.kind === kind).reduce((n, i) => n + i.qty, 0);
        const lines = (0, fee_projection_1.projectDeliveredFeeLines)({
            details: (profile?.details ?? null),
            accrued,
            upsellQty: qty('up_sell'),
            crosssellQty: qty('cross_sell'),
        });
        return {
            lines: lines.map((l) => ({
                feeKey: l.feeKey,
                label: l.label,
                amount: l.amount.toFixed(2),
            })),
            paymentOn,
        };
    }
    async orderDocDeps() {
        const vs = await this.cache.mgetStrings(orders_cache_1.ORDER_DOC_DEP_NS.map((n) => `ver:${n}`));
        return vs.map((v) => v ?? '0').join('.');
    }
    async detail(viewer, id) {
        const key = (0, orders_cache_1.orderCacheKey)(id);
        const load = async () => {
            const deps = await this.orderDocDeps();
            const order = await this.db.order.findFirst({
                where: { id, deletedAt: null },
                include: {
                    items: {
                        orderBy: [{ kind: 'asc' }, { id: 'asc' }],
                        include: {
                            sku: {
                                select: {
                                    skuList: { select: { code: true } },
                                    varietyJson: true,
                                    products: {
                                        select: { titleEn: true, titleAr: true, thumbnail: true },
                                    },
                                },
                            },
                        },
                    },
                    contacts: {
                        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
                        take: 50,
                    },
                    fees: { orderBy: { createdAt: 'asc' } },
                    cancelReason: true,
                    city: { select: { id: true, nameEn: true, nameAr: true } },
                    area: { select: { id: true, nameEn: true, nameAr: true } },
                    integration: {
                        select: {
                            id: true,
                            label: true,
                            type: true,
                            feeProfileId: true,
                            shopify: {
                                select: {
                                    storeName: true,
                                    storefrontUrl: true,
                                    shopDomain: true,
                                },
                            },
                            easyOrder: {
                                select: {
                                    storeName: true,
                                    storefrontUrl: true,
                                    shopDomain: true,
                                },
                            },
                            custom: { select: { platformName: true, platformUrl: true } },
                            googleSheet: { select: { sheetName: true } },
                        },
                    },
                },
            });
            if (!order)
                throw app_exception_1.AppException.notFound('Order not found');
            const currencyRow = await this.db.country.findFirst({
                where: {
                    currencyCode: order.currencyCode,
                    currencySymbol: { not: null },
                },
                select: { currencySymbol: true },
            });
            const currencySymbol = currencyRow?.currencySymbol ?? order.currencyCode;
            const countryRow = await this.db.country.findUnique({
                where: { id: order.countryId },
                select: { nameEn: true },
            });
            const agentIds = [
                ...new Set(order.contacts
                    .map((c) => c.agentId)
                    .filter((id) => id != null)
                    .map((id) => id.toString())),
            ];
            const agents = agentIds.length
                ? await this.db.users.findMany({
                    where: { id: { in: agentIds.map((id) => BigInt(id)) } },
                    select: {
                        id: true,
                        first_name: true,
                        last_name: true,
                        username: true,
                    },
                })
                : [];
            const offerability = await this.itemOfferability(order.merchantKey, order.items);
            const estimatedFees = order.feeFree
                ? { deliveryFee: '0.00', callcenterFee: '0.00' }
                : order.type === 'drop_shipping'
                    ? await this.estimateShipmentFees(order.countryId, order.items
                        .filter((i) => i.kind === 'primary')
                        .map((i) => i.productId), order.dropProfileId
                        ? { profileId: order.dropProfileId, phases: (0, drop_phases_1.phasesOf)(order) }
                        : null)
                    : null;
            const liftFeeRates = order.type === 'drop_shipping' && !order.feeFree
                ? await this.dropLiftRates(order.countryId, order.dropProfileId ?? order.integration?.feeProfileId ?? null)
                : null;
            return {
                ...order,
                ...OrdersService_1.prefixOf(await this.prefixMap(), order.feeProfileId, order.dropProfileId),
                currencySymbol,
                countryName: countryRow?.nameEn ?? null,
                liftFeeRates,
                estimatedDeliveryFee: estimatedFees?.deliveryFee ?? null,
                estimatedCallcenterFee: estimatedFees?.callcenterFee ?? null,
                items: order.items.map((i) => ({
                    ...i,
                    ...(offerability.get(i.id) ?? {
                        canUpsell: false,
                        canCrossSell: false,
                        upsellPrice: null,
                        primaryMinPrice: null,
                        primaryPickerPrice: null,
                    }),
                    priceEditable: order.merchantKey === 0n &&
                        (i.kind === 'up_sell' || i.kind === 'cross_sell'),
                })),
                agentLabels: Object.fromEntries(agents.map((u) => [
                    u.id.toString(),
                    `${u.first_name} ${u.last_name}`.trim() || u.username,
                ])),
                __deps: deps,
            };
        };
        let raw = await this.cache.getOrLoad(key, orders_cache_1.ORDER_TTL, load);
        if (raw.__deps !== (await this.orderDocDeps())) {
            await this.cache.del(key);
            raw = await this.cache.getOrLoad(key, orders_cache_1.ORDER_TTL, load);
        }
        const doc = hydrateOrderDoc(raw);
        if (viewer.agency) {
            if (!viewer.agency.ids.some((i) => i === doc.merchantId)) {
                throw app_exception_1.AppException.notFound('Order not found');
            }
        }
        else if (!viewer.canViewAll &&
            doc.merchantId !== viewer.id &&
            doc.agentId !== viewer.id) {
            throw app_exception_1.AppException.forbidden();
        }
        const type = doc.type;
        const status = doc.status;
        const baseTotals = (0, order_money_1.rollUp)(doc.items, doc.primaryTotal, doc.deductCost ?? true);
        const finalPrice = doc.finalTotal;
        const totals = doc.feeProfileId != null &&
            doc.financeManaged &&
            finalPrice != null
            ? {
                ...baseTotals,
                liftTotal: finalPrice.gt(doc.primaryTotal)
                    ? finalPrice.sub(doc.primaryTotal)
                    : new generated_1.Prisma.Decimal(0),
                grandTotal: finalPrice,
            }
            : baseTotals;
        const legacy = doc;
        const payment = doc.payment ??
            ((legacy.paid ?? doc.financeSettledAt !== null) ? 'paid' : 'unpaid');
        const awaitingPayment = status === 'delivered' && doc.financeManaged && payment === 'unpaid';
        const liveFees = awaitingPayment && type === 'drop_shipping'
            ? {
                delivery: new generated_1.Prisma.Decimal(doc.estimatedDeliveryFee ?? 0),
                callcenter: new generated_1.Prisma.Decimal(doc.estimatedCallcenterFee ?? 0),
            }
            : null;
        const payerPays = doc.feePayerId != null;
        const projected = (0, order_money_1.settle)({
            primaryTotal: doc.primaryTotal,
            primaryCostTotal: totals.primaryCostTotal,
            deliveryFee: payerPays
                ? new generated_1.Prisma.Decimal(0)
                : (liveFees?.delivery ?? doc.deliveryFee),
            rtoFee: payerPays ? new generated_1.Prisma.Decimal(0) : (doc.rtoFee ?? new generated_1.Prisma.Decimal(0)),
            callcenterFee: payerPays
                ? new generated_1.Prisma.Decimal(0)
                : (liveFees?.callcenter ?? doc.callcenterFee ?? new generated_1.Prisma.Decimal(0)),
            liftTotal: totals.liftTotal,
            liftCostTotal: totals.liftCostTotal,
            freeGiftCost: totals.freeGiftCost,
        });
        return {
            order: doc,
            type,
            status,
            totals,
            projected,
            nextStatuses: (0, order_status_1.nextStatuses)((0, drop_phases_1.machineType)(type, (0, drop_phases_1.phasesOf)(doc)), status),
            itemsEditable: (0, order_status_1.itemsEditable)(status),
            canBackToPending: (0, order_status_1.canGoBackToPending)((0, drop_phases_1.machineType)(type, (0, drop_phases_1.phasesOf)(doc)), status),
            dispatchStage: doc.dispatchStage ?? null,
            dispatchStageLabelKey: doc.dispatchStage
                ? (0, order_status_1.DISPATCH_STAGE_LABEL_KEY)(doc.dispatchStage)
                : null,
            nextDispatchStages: (0, order_status_1.nextDispatchStages)(type, status, doc.dispatchStage ?? null),
            settled: doc.financeSettledAt !== null,
            payment,
            awaitingPayment,
        };
    }
    async activity(id, limit = 50) {
        return this.cache.getOrLoad((0, activity_types_1.entityFeedKey)('order', id), orders_cache_1.ORDER_ACTIVITY_TTL, async () => {
            const rows = await this.db.$queryRaw `
          SELECT id, occurred_at AS occurredAt, actor_id AS actorId,
                 actor_label AS actorLabel, action, summary,
                 diff_json AS diffJson
            FROM activity_log
           WHERE entity_type = 'order' AND entity_id = ${id.toString()}
           ORDER BY occurred_at DESC, id DESC
           LIMIT ${limit}
        `;
            return rows.map((r) => ({
                id: r.id.toString(),
                occurredAt: r.occurredAt.toISOString(),
                actorId: r.actorId?.toString() ?? null,
                actorLabel: r.actorLabel,
                action: r.action,
                summary: r.summary,
                diffJson: r.diffJson,
            }));
        });
    }
    async statusFlowRows(id, limit = 200) {
        return this.db.$queryRaw `
      SELECT occurred_at AS occurredAt, actor_label AS actorLabel, action,
             summary, diff_json AS diffJson
        FROM activity_log
       WHERE entity_type = 'order' AND entity_id = ${id.toString()}
         AND (action IN ('order.status_changed', 'order.reset', 'order.dispatch_changed', 'order.refunded')
              OR (action = 'order.contacted' AND summary LIKE '%(order moved to %'))
       ORDER BY occurred_at ASC, id ASC
       LIMIT ${limit}
    `;
    }
    async cancelReasons() {
        return this.cache.getOrLoad(orders_cache_1.REASONS_KEY, orders_cache_1.REASONS_TTL, () => this.db.reason.findMany({
            where: { type: 0, active: true, deletedAt: null },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            select: { id: true, content: true },
        }));
    }
    async deletePreview(viewer, ids) {
        const uniq = [...new Set(ids.map((v) => v.toString()))].map((v) => BigInt(v));
        if (uniq.length === 0) {
            return { archivable: 0, blockers: [], links: [] };
        }
        const visible = await this.db.order.findMany({
            where: {
                AND: [this.scopeFor(viewer), { id: { in: uniq }, deletedAt: null }],
            },
            select: { id: true, financeSettledAt: true },
        });
        const blockers = visible
            .filter((o) => o.financeSettledAt !== null)
            .map((o) => ({
            id: o.id.toString(),
            reason: 'Financially settled — archiving it would hide a paid order from the wallet ledger. Reset or cancel it first.',
        }));
        const archivableIds = visible
            .filter((o) => o.financeSettledAt === null)
            .map((o) => o.id);
        if (archivableIds.length === 0) {
            return { archivable: 0, blockers, links: [] };
        }
        const scope = { orderId: { in: archivableIds } };
        const [lines, calls, ledger, fees, stock] = await Promise.all([
            this.db.orderItem.count({ where: scope }),
            this.db.orderContact.count({ where: scope }),
            this.db.orderLedger.count({ where: scope }),
            this.db.orderFee.count({ where: scope }),
            this.db.orderStockMove.groupBy({
                by: ['skuId'],
                where: scope,
                _sum: { qty: true },
            }),
        ]);
        const heldUnits = stock.reduce((a, s) => a + Math.max(0, -(s._sum.qty ?? 0)), 0);
        const links = [
            { label: 'Product lines', count: lines },
            { label: 'Logged calls', count: calls },
            { label: 'Units still held', count: heldUnits },
            { label: 'Fee accruals', count: fees },
            { label: 'Wallet ledger entries', count: ledger },
        ].filter((l) => l.count > 0);
        return { archivable: archivableIds.length, blockers, links };
    }
};
exports.OrdersService = OrdersService;
exports.OrdersService = OrdersService = OrdersService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        sell_price_service_1.SellPriceService,
        order_money_rollup_service_1.OrderMoneyRollupService])
], OrdersService);
//# sourceMappingURL=orders.service.js.map