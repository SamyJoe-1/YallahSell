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
exports.OrderMutationsService = void 0;
const order_money_rollup_service_1 = require("./order-money-rollup.service");
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const app_exception_1 = require("../common/errors/app.exception");
const activity_service_1 = require("../activity/activity.service");
const cache_service_1 = require("../cache/cache.service");
const order_apply_service_1 = require("./order-apply.service");
const retry_transaction_1 = require("../common/db/retry-transaction");
const order_status_1 = require("./order-status");
const drop_phases_1 = require("./drop-phases");
const orders_cache_1 = require("./orders.cache");
const wallet_cache_1 = require("../wallet/wallet.cache");
const invoices_cache_1 = require("../invoices/invoices.cache");
const actor_label_service_1 = require("./actor-label.service");
const orders_service_1 = require("./orders.service");
const dispatch_gate_1 = require("./dispatch-gate");
const notifications_service_1 = require("../notifications/notifications.service");
const CONTEXT_SELECT = {
    id: true,
    epoch: true,
    type: true,
    status: true,
    dispatchStage: true,
    merchantId: true,
    clientName: true,
    clientPhone: true,
    clientAddress: true,
    clientCity: true,
    clientCityId: true,
    agentId: true,
    stockManaged: true,
    financeManaged: true,
    deductCost: true,
    feeFree: true,
    feePayerId: true,
    payment: true,
    feeProfileId: true,
    dropProfileId: true,
    callCenterOn: true,
    logisticOn: true,
    primaryTotal: true,
    grandTotal: true,
    finalTotal: true,
    countryId: true,
    currencyCode: true,
    exchangeRate: true,
    deliveryFee: true,
    rtoFee: true,
    callcenterFee: true,
    liftSplitBp: true,
};
let OrderMutationsService = class OrderMutationsService {
    db;
    apply;
    activity;
    cache;
    actorLabels;
    orders;
    notifications;
    gates;
    rollup;
    perOrderLogger = new common_1.Logger('OrderBulk');
    constructor(db, apply, activity, cache, actorLabels, orders, notifications, gates, rollup) {
        this.db = db;
        this.apply = apply;
        this.activity = activity;
        this.cache = cache;
        this.actorLabels = actorLabels;
        this.orders = orders;
        this.notifications = notifications;
        this.gates = gates;
        this.rollup = rollup;
    }
    async load(tx, id) {
        const order = await tx.order.findFirst({
            where: { id, deletedAt: null },
            select: CONTEXT_SELECT,
        });
        if (!order)
            throw app_exception_1.AppException.notFound('Order not found');
        return order;
    }
    async moveStatus(tx, order, to, extra = {}) {
        const now = new Date();
        const from = order.status;
        const clocks = to === 'pending'
            ? { handledAt: null, wfdAt: null, shipHandledAt: null, dipAt: null, paidAt: null }
            : {
                ...(from === 'pending' ? { handledAt: now } : {}),
                ...(to === 'wfd' ? { wfdAt: now } : {}),
                ...(to === 'dip' ? { dipAt: now } : {}),
            };
        const affected = await tx.order.updateMany({
            where: {
                id: order.id,
                status: from,
                epoch: order.epoch,
            },
            data: { status: to, ...clocks, ...extra },
        });
        if (affected.count === 0) {
            throw app_exception_1.AppException.conflict('This order changed while you were working on it. Reload and try again.');
        }
        if (from === 'wfd')
            await this.stampShipHandled(tx, order.id, now);
    }
    async stampShipHandled(tx, id, at) {
        await tx.order.updateMany({
            where: { id, shipHandledAt: null },
            data: { shipHandledAt: at },
        });
    }
    async invalidate(id, countsMoved = false) {
        this.rollup.touch([id]);
        const ops = [
            this.cache.del((0, orders_cache_1.orderCacheKey)(id), (0, orders_cache_1.orderFinKey)(id)),
            (0, orders_cache_1.bumpOrderViews)(this.cache),
            this.cache.bumpVersion(orders_cache_1.OPS_PERF_CACHE_NS),
        ];
        if (countsMoved) {
            ops.push(this.bumpOwnerFees(id), this.cache.bumpVersion(wallet_cache_1.WALLET_LIST_NS), this.cache.bumpVersion(invoices_cache_1.INVOICES_LIST_NS), this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS), this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS), this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS));
        }
        await Promise.all(ops);
    }
    async bumpStockViews() {
        try {
            await Promise.all([
                this.cache.bumpVersion('admincount'),
                this.cache.bumpVersion('sellcfg'),
            ]);
        }
        catch {
        }
    }
    async bumpOwnerFees(id) {
        try {
            const owner = await this.db.order.findUnique({
                where: { id },
                select: { merchantId: true },
            });
            if (owner)
                await this.cache.bumpVersion((0, wallet_cache_1.walletFeesNs)(owner.merchantId));
        }
        catch {
        }
    }
    async transition(id, to, actorId, cancelReasonId, delayedTo, source = 'manual', deferInvalidate = false) {
        const dipGate = to === 'dip' ? await this.gates.active() : null;
        let carrierInvolved = false;
        if (dipGate) {
            try {
                carrierInvolved = (await dipGate.before(id, actorId, source)).involved;
            }
            catch (e) {
                await dipGate.record(id, actorId, source, false, e instanceof Error ? e.message : String(e));
                throw e;
            }
        }
        const actorLabel = await this.actorLabels.labelFor(actorId);
        let staged = [];
        let warnings = [];
        let stockMoved = false;
        try {
            await (0, retry_transaction_1.withDeadlockRetry)(() => this.db.$transaction(async (tx) => {
                staged = [];
                warnings = [];
                const order = await this.load(tx, id);
                const type = order.type;
                const from = order.status;
                if (!(0, order_status_1.canTransition)((0, drop_phases_1.machineType)(type, (0, drop_phases_1.phasesOf)(order)), from, to)) {
                    throw app_exception_1.AppException.validation(`An order cannot move from ${from} to ${to}`, { rule: 'illegal_transition' });
                }
                if (to === 'confirmed') {
                    const blank = (v) => !v || v.trim() === '';
                    const missing = [];
                    if (blank(order.clientPhone))
                        missing.push('phone');
                    if (!order.countryId)
                        missing.push('country');
                    if (!order.clientCityId && blank(order.clientCity))
                        missing.push('city');
                    if (blank(order.clientAddress))
                        missing.push('address');
                    if (missing.length > 0) {
                        throw app_exception_1.AppException.validation(`Cannot confirm — missing: ${missing.join(', ')}`, { field: missing[0], missing });
                    }
                    const payable = order.finalTotal ?? order.grandTotal;
                    if (!payable || payable.lessThanOrEqualTo(0)) {
                        throw app_exception_1.AppException.validation('Cannot confirm — the order price is 0. Set the order price first.', { field: 'price', rule: 'zero_price' });
                    }
                }
                if (to === 'cancelled' && !cancelReasonId) {
                    throw app_exception_1.AppException.validation('A cancellation reason is required', {
                        field: 'cancelReasonId',
                    });
                }
                if (to === 'delayed') {
                    if (!delayedTo) {
                        throw app_exception_1.AppException.validation('A call-back date is required', {
                            field: 'delayedTo',
                        });
                    }
                    const todayUtcMidnight = new Date();
                    todayUtcMidnight.setUTCHours(0, 0, 0, 0);
                    if (new Date(delayedTo).getTime() < todayUtcMidnight.getTime()) {
                        throw app_exception_1.AppException.validation('The call-back date cannot be in the past', { field: 'delayedTo' });
                    }
                }
                const now = new Date();
                await this.moveStatus(tx, order, to, {
                    ...(to === 'cancelled' ? { cancelReasonId } : {}),
                    ...(to === 'confirmed' ? { confirmedAt: now } : {}),
                    ...(to === 'delayed' ? { delayedTo } : {}),
                    ...(from === 'delayed' ? { delayedTo: null } : {}),
                    ...(to === 'delivered' ? { deliveredAt: now } : {}),
                    ...(to === 'cancelled' ? { cancelledAt: now } : {}),
                    ...(to === 'returned' ? { returnedAt: now } : {}),
                    ...(to === 'delivered' || to === 'returned' || to === 'cancelled'
                        ? { closedAt: now }
                        : {}),
                    ...(to === 'wfd'
                        ? { dispatchStage: (0, order_status_1.dispatchStageOnEnter)(type, 'wfd') }
                        : {}),
                    ...(from === 'wfd' ? { dispatchStage: null } : {}),
                });
                const ctx = { ...order, type, status: to };
                if (to === 'confirmed')
                    await this.apply.accrueFee(tx, ctx, 'order.confirmed');
                if (to === 'delivered')
                    await this.apply.accrueFee(tx, ctx, 'order.delivered');
                if (to === 'returned')
                    await this.apply.accrueFee(tx, ctx, 'order.returned');
                if (to === 'delivered' || to === 'returned')
                    await this.apply.accrueFee(tx, ctx, 'order.fulfilled');
                if (to === 'returned')
                    await this.apply.accrueFee(tx, ctx, 'order.rto_unpacking');
                if (to === 'cancelled' || to === 'delivered' || to === 'returned')
                    await this.apply.accrueFee(tx, ctx, 'order.handling');
                if (to === 'delivered')
                    await this.apply.accrueFee(tx, ctx, 'order.confirmed');
                if (to === 'delivered' ||
                    (to === 'confirmed' &&
                        (0, drop_phases_1.machineType)(type, (0, drop_phases_1.phasesOf)(order)) === 'call_center')) {
                    const items = await tx.orderItem.findMany({
                        where: { orderId: order.id },
                        select: { kind: true, qty: true },
                    });
                    const upsellQty = items
                        .filter((i) => i.kind === 'up_sell')
                        .reduce((s, i) => s + i.qty, 0);
                    const crosssellQty = items
                        .filter((i) => i.kind === 'cross_sell')
                        .reduce((s, i) => s + i.qty, 0);
                    if (upsellQty > 0)
                        await this.apply.accrueUnitFee(tx, ctx, 'order.upsell', upsellQty);
                    if (crosssellQty > 0)
                        await this.apply.accrueUnitFee(tx, ctx, 'order.crosssell', crosssellQty);
                }
                const outcome = await this.apply.onStatusEntered(tx, ctx, actorId);
                staged = outcome.staged;
                warnings = outcome.warnings;
                stockMoved = outcome.stockMoved === true;
                const cancelReasonText = to === 'cancelled' && cancelReasonId
                    ? ((await tx.reason.findUnique({
                        where: { id: cancelReasonId },
                        select: { content: true },
                    }))?.content ?? null)
                    : null;
                this.activity.record({
                    action: 'order.status_changed',
                    entityType: 'order',
                    entityId: order.id,
                    entityLabel: String(order.id),
                    summary: `Order ${order.id}: ${from} → ${to}`,
                    diff: {
                        status: [from, to],
                        ...(cancelReasonText ? { cancelReason: [null, cancelReasonText] } : {}),
                    },
                    actorId,
                    actorLabel,
                });
                if (to === 'confirmed' || to === 'delivered') {
                    staged.push(await this.notifications.stage(tx, {
                        type: to === 'confirmed' ? 'order.confirmed' : 'order.delivered',
                        entityType: 'order',
                        entityId: order.id,
                        targets: [order.merchantId, order.agentId],
                        title: to === 'confirmed'
                            ? `Order ${order.id} confirmed`
                            : `Order ${order.id} delivered`,
                        body: to === 'confirmed'
                            ? `${order.clientName} · items reserved`
                            : `${order.clientName} · delivered`,
                        data: {
                            orderId: order.id.toString(),
                            from,
                            to,
                        },
                        actorId,
                        actorLabel,
                    }));
                }
            }), 'order.transition');
        }
        catch (e) {
            if (dipGate && carrierInvolved) {
                await dipGate.record(id, actorId, source, false, e instanceof Error ? e.message : String(e));
            }
            throw e;
        }
        if (dipGate && carrierInvolved) {
            await dipGate.record(id, actorId, source, true, null);
        }
        this.notifications.publish(staged);
        if (!deferInvalidate)
            await this.invalidate(id, true);
        if (stockMoved)
            await this.bumpStockViews();
        return warnings;
    }
    async invalidateMany(ids, countsMoved = true) {
        if (ids.length === 0)
            return;
        this.rollup.touch(ids);
        const keys = ids.flatMap((i) => [(0, orders_cache_1.orderCacheKey)(i), (0, orders_cache_1.orderFinKey)(i)]);
        let merchants = [];
        if (countsMoved)
            try {
                const rows = await this.db.order.findMany({
                    where: { id: { in: ids } },
                    select: { merchantId: true },
                    distinct: ['merchantId'],
                });
                merchants = rows.map((r) => r.merchantId);
            }
            catch {
            }
        await Promise.all([
            this.cache.del(...keys),
            (0, orders_cache_1.bumpOrderViews)(this.cache),
            this.cache.bumpVersion(orders_cache_1.OPS_PERF_CACHE_NS),
            ...(countsMoved
                ? [
                    ...merchants.map((m) => this.cache.bumpVersion((0, wallet_cache_1.walletFeesNs)(m))),
                    this.cache.bumpVersion(wallet_cache_1.WALLET_LIST_NS),
                    this.cache.bumpVersion(invoices_cache_1.INVOICES_LIST_NS),
                    this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS),
                    this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS),
                    this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS),
                ]
                : []),
        ]);
    }
    async bulkTransition(orderIds, to, actorId, cancelReasonId, delayedTo, source = 'bulk') {
        const ids = [...new Set(orderIds.map((id) => id.toString()))].map((s) => BigInt(s));
        const rows = await this.db.order.findMany({
            where: { id: { in: ids }, deletedAt: null },
            select: { id: true },
        });
        const existing = new Set(rows.map((r) => r.id.toString()));
        const outcomes = new Array(ids.length);
        const warnByKey = new Map();
        const dipGate = to === 'dip' ? await this.gates.active() : null;
        const refused = dipGate
            ? await dipGate.prepare(ids.filter((i) => existing.has(i.toString())), actorId, source)
            : new Map();
        const POOL = 3;
        const movedIds = [];
        const t0 = Date.now();
        let slowest = 0;
        let cursor = 0;
        const worker = async () => {
            for (;;) {
                const i = cursor++;
                if (i >= ids.length)
                    return;
                const id = ids[i];
                const key = id.toString();
                if (!existing.has(key)) {
                    outcomes[i] = {
                        orderId: key,
                        kind: 'failed',
                        message: 'Order not found.',
                    };
                    continue;
                }
                const refusal = refused.get(key);
                if (refusal) {
                    outcomes[i] = { orderId: key, kind: 'failed', message: refusal };
                    continue;
                }
                const tOrder = Date.now();
                try {
                    const warnings = await this.transition(id, to, actorId, cancelReasonId ?? null, delayedTo ?? null, source, true);
                    slowest = Math.max(slowest, Date.now() - tOrder);
                    movedIds.push(id);
                    for (const w of warnings)
                        warnByKey.set(w.skuId.toString(), w);
                    outcomes[i] = { orderId: key, kind: 'moved', message: null };
                }
                catch (e) {
                    if (e instanceof app_exception_1.AppException) {
                        const illegal = e.details?.['rule'] === 'illegal_transition';
                        outcomes[i] = {
                            orderId: key,
                            kind: illegal ? 'skipped' : 'failed',
                            message: e.message,
                        };
                    }
                    else {
                        outcomes[i] = {
                            orderId: key,
                            kind: 'failed',
                            message: 'Something went wrong. Please try again.',
                        };
                    }
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(POOL, ids.length) }, worker));
        const tInv = Date.now();
        await this.invalidateMany(movedIds);
        console.log(`[bulkTransition] to=${to} n=${ids.length} moved=${movedIds.length} ` +
            `loop=${tInv - t0}ms slowestOrder=${slowest}ms invalidate=${Date.now() - tInv}ms`);
        const moved = outcomes.filter((o) => o.kind === 'moved').length;
        const skipped = outcomes.filter((o) => o.kind === 'skipped').length;
        const failed = outcomes.filter((o) => o.kind === 'failed').length;
        return {
            moved,
            skipped,
            failed,
            outcomes,
            stockWarnings: [...warnByKey.values()],
        };
    }
    async backToPending(id, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        await this.db.$transaction(async (tx) => {
            const order = await this.load(tx, id);
            const type = order.type;
            const from = order.status;
            if (!(0, order_status_1.canGoBackToPending)((0, drop_phases_1.machineType)(type, (0, drop_phases_1.phasesOf)(order)), from)) {
                throw app_exception_1.AppException.validation('Back to Pending is only available while the order is with the call centre. Use Reset instead.');
            }
            await this.moveStatus(tx, order, 'pending', {
                cancelReasonId: null,
                delayedTo: null,
                confirmedAt: null,
                deliveredAt: null,
                cancelledAt: null,
                returnedAt: null,
                closedAt: null,
            });
            this.activity.record({
                action: 'order.status_changed',
                entityType: 'order',
                entityId: order.id,
                entityLabel: String(order.id),
                summary: `Order ${order.id} sent back to pending from ${from}`,
                diff: { status: [from, 'pending'] },
                actorId,
                actorLabel,
            });
        });
        await this.invalidate(id, true);
    }
    async advanceDispatchStage(id, to, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        await this.db.$transaction(async (tx) => {
            const order = await this.load(tx, id);
            const from = order.dispatchStage ?? null;
            if (!(0, order_status_1.canAdvanceDispatch)(order.type, order.status, from, to)) {
                throw app_exception_1.AppException.validation(`Dispatch stage cannot move from ${from ?? 'none'} to ${to}`);
            }
            const affected = await tx.order.updateMany({
                where: {
                    id: order.id,
                    status: 'wfd',
                    epoch: order.epoch,
                    dispatchStage: from,
                },
                data: { dispatchStage: to },
            });
            if (affected.count === 0) {
                throw app_exception_1.AppException.conflict('This order changed while you were working on it. Reload and try again.');
            }
            await this.stampShipHandled(tx, order.id, new Date());
            this.activity.record({
                action: 'order.dispatch_changed',
                entityType: 'order',
                entityId: order.id,
                entityLabel: String(order.id),
                summary: `Order ${order.id}: dispatch ${from ?? 'none'} → ${to}`,
                diff: { dispatchStage: [from, to] },
                actorId,
                actorLabel,
            });
        });
        await this.invalidate(id);
    }
    async reset(id, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        await this.db.$transaction(async (tx) => {
            const order = await this.load(tx, id);
            const type = order.type;
            const from = order.status;
            const to = order_status_1.INITIAL_STATUS[type];
            const ctx = { ...order, type, status: from };
            await this.apply.reset(tx, ctx, to, actorId);
            this.activity.record({
                action: 'order.reset',
                entityType: 'order',
                entityId: order.id,
                entityLabel: String(order.id),
                summary: `Order ${order.id} reset from ${from} — stock and money unwound, epoch ${order.epoch} → ${order.epoch + 1}`,
                diff: {
                    status: [from, to],
                    epoch: [order.epoch, order.epoch + 1],
                },
                actorId,
                actorLabel,
            });
        });
        await this.invalidate(id, true);
        await this.bumpStockViews();
    }
    async runPerOrder(orderIds, fn) {
        const ids = [...new Set(orderIds.map((id) => id.toString()))].map((s) => BigInt(s));
        const rows = await this.db.order.findMany({
            where: { id: { in: ids }, deletedAt: null },
            select: { id: true },
        });
        const existing = new Set(rows.map((r) => r.id.toString()));
        const outcomes = new Array(ids.length);
        let cursor = 0;
        const worker = async () => {
            for (;;) {
                const i = cursor++;
                if (i >= ids.length)
                    return;
                const key = ids[i].toString();
                if (!existing.has(key)) {
                    outcomes[i] = { orderId: key, kind: 'failed', message: 'Order not found.' };
                    continue;
                }
                try {
                    const skip = await fn(ids[i]);
                    outcomes[i] = skip
                        ? { orderId: key, kind: 'skipped', message: skip }
                        : { orderId: key, kind: 'moved', message: null };
                }
                catch (e) {
                    if (!(e instanceof app_exception_1.AppException)) {
                        this.perOrderLogger.error(`bulk action failed for order #${key}: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`);
                    }
                    outcomes[i] = {
                        orderId: key,
                        kind: 'failed',
                        message: e instanceof app_exception_1.AppException
                            ? e.message
                            : 'Something went wrong. Please try again.',
                    };
                }
            }
        };
        await Promise.all(Array.from({ length: Math.min(3, ids.length) }, worker));
        return {
            moved: outcomes.filter((o) => o.kind === 'moved').length,
            skipped: outcomes.filter((o) => o.kind === 'skipped').length,
            failed: outcomes.filter((o) => o.kind === 'failed').length,
            outcomes,
            stockWarnings: [],
        };
    }
    async bulkMarkPaid(orderIds, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        const touched = [];
        const res = await this.runPerOrder(orderIds, async (id) => {
            let skip = null;
            await (0, retry_transaction_1.withDeadlockRetry)(() => this.db.$transaction(async (tx) => {
                skip = null;
                await tx.$queryRaw `SELECT id FROM orders WHERE id = ${id} FOR UPDATE`;
                const order = await this.load(tx, id);
                const ctx = {
                    ...order,
                    type: order.type,
                    status: order.status,
                };
                if (ctx.status !== 'delivered') {
                    skip = 'Only delivered orders can be set as paid.';
                    return;
                }
                if (!ctx.financeManaged) {
                    skip = 'Payment is off for this order — nothing to release.';
                    return;
                }
                if (ctx.payment === 'refunded') {
                    skip = 'Already refunded.';
                    return;
                }
                if (ctx.payment === 'paid') {
                    skip = 'Already paid.';
                    return;
                }
                if (!(await this.apply.markPaid(tx, ctx, actorId))) {
                    skip = 'This order changed while you were working on it.';
                    return;
                }
            }), `bulkMarkPaid #${id}`);
            if (skip === null) {
                await this.activity.recordCritical({
                    action: 'order.paid',
                    entityType: 'order',
                    entityId: id,
                    entityLabel: String(id),
                    summary: `Order ${id} set as paid — profit and fees released to the wallet`,
                    diff: { payment: ['unpaid', 'paid'] },
                    actorId,
                    actorLabel,
                });
                touched.push(id);
            }
            return skip;
        });
        await this.invalidateMany(touched);
        return res;
    }
    async bulkRefund(orderIds, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        const touched = [];
        const res = await this.runPerOrder(orderIds, async (id) => {
            let skip = null;
            await (0, retry_transaction_1.withDeadlockRetry)(() => this.db.$transaction(async (tx) => {
                skip = null;
                await tx.$queryRaw `SELECT id FROM orders WHERE id = ${id} FOR UPDATE`;
                const order = await this.load(tx, id);
                const ctx = {
                    ...order,
                    type: order.type,
                    status: order.status,
                };
                if (ctx.payment === 'refunded') {
                    skip = 'Already refunded.';
                    return;
                }
                if (ctx.status !== 'delivered') {
                    skip = 'Only delivered orders can be refunded.';
                    return;
                }
                if (!ctx.financeManaged || ctx.payment !== 'paid') {
                    skip = 'Only paid orders can be refunded — this one is not paid.';
                    return;
                }
                if (!(await this.apply.refund(tx, ctx, actorId))) {
                    skip = 'This order changed while you were working on it.';
                    return;
                }
            }), `bulkRefund #${id}`);
            if (skip === null) {
                await this.activity.recordCritical({
                    action: 'order.refunded',
                    entityType: 'order',
                    entityId: id,
                    entityLabel: String(id),
                    summary: `Order ${id} refunded — payout reversed in the wallet, stock returned`,
                    diff: {
                        payment: ['paid', 'refunded'],
                        status: ['delivered', 'returned'],
                    },
                    actorId,
                    actorLabel,
                });
                touched.push(id);
            }
            return skip;
        });
        await this.invalidateMany(touched);
        return res;
    }
    async bulkReset(orderIds, actorId) {
        return this.runPerOrder(orderIds, async (id) => {
            await (0, retry_transaction_1.withDeadlockRetry)(() => this.reset(id, actorId), `bulkReset #${id}`);
            return null;
        });
    }
    async assign(actorId, orderIds, agentId) {
        if (agentId !== null && !(await this.orders.isAssignableAgent(agentId))) {
            throw app_exception_1.AppException.validation('That user is not an operations agent and cannot own orders.');
        }
        const actorLabel = await this.actorLabels.labelFor(actorId);
        const targetLabel = agentId === null ? null : await this.actorLabels.labelFor(agentId);
        const affected = await this.db.order.updateMany({
            where: { id: { in: orderIds }, deletedAt: null },
            data: { agentId, assignedAt: agentId === null ? null : new Date() },
        });
        await this.invalidateMany(orderIds, false);
        if (affected.count > 0) {
            void (0, orders_cache_1.noteOrderAssignee)(this.cache, agentId);
            void this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS);
            void this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
            void this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
        }
        for (const id of orderIds) {
            this.activity.record({
                action: 'order.assigned',
                entityType: 'order',
                entityId: id,
                entityLabel: id.toString(),
                summary: agentId === null
                    ? 'Operator cleared'
                    : `Assigned to ${targetLabel ?? `user ${agentId}`}`,
                diff: { agentId: [null, agentId === null ? null : agentId.toString()] },
                actorId,
                actorLabel,
            });
        }
        return affected.count;
    }
    async logContact(input, actorId) {
        const actorLabel = await this.actorLabels.labelFor(actorId);
        let contactStaged = [];
        let statusMoved = false;
        await this.db.$transaction(async (tx) => {
            const order = await this.load(tx, input.orderId);
            const type = order.type;
            const from = order.status;
            const current = await tx.order.findUniqueOrThrow({
                where: { id: order.id },
                select: { noAnswerStreak: true, callAttempts: true },
            });
            const nowMs = Date.now();
            let occurredAt = input.occurredAt ?? new Date(nowMs);
            const FUTURE_TOLERANCE_MS = 5 * 60_000;
            if (occurredAt.getTime() > nowMs + FUTURE_TOLERANCE_MS) {
                throw app_exception_1.AppException.validation('A call cannot be logged in the future');
            }
            if (occurredAt.getTime() > nowMs)
                occurredAt = new Date(nowMs);
            await tx.orderContact.create({
                data: {
                    orderId: order.id,
                    epoch: order.epoch,
                    channel: input.channel,
                    result: input.result,
                    note: input.note ?? null,
                    occurredAt,
                    agentId: actorId,
                },
            });
            let streak = current.noAnswerStreak;
            let next = null;
            let cancelReasonId = null;
            if (input.result === 'no_answer') {
                const total = await tx.orderContact.count({
                    where: { orderId: order.id, result: 'no_answer' },
                });
                streak = Math.min(255, total);
            }
            if (input.result === 'answered') {
                if (from === 'pending' || from === 'no_answer')
                    next = 'processing';
            }
            else if (input.result === 'sent') {
                if (from === 'pending')
                    next = 'no_answer';
            }
            else if (input.result === 'no_answer') {
                if (from === 'pending' ||
                    from === 'processing' ||
                    from === 'no_answer') {
                    if (streak >= order_status_1.NO_ANSWER_STREAK_LIMIT) {
                        next = 'cancelled';
                        cancelReasonId = order_status_1.REASON_NO_ANSWER_STREAK;
                    }
                    else if (from !== 'no_answer') {
                        next = 'no_answer';
                    }
                }
            }
            await tx.order.update({
                where: { id: order.id },
                data: {
                    noAnswerStreak: streak,
                    callAttempts: { increment: 1 },
                },
            });
            const ctx = { ...order, type, status: from };
            const contactFeeKey = input.channel === 'phone' ? 'contact.call' : `contact.${input.channel}`;
            await this.apply.accruePerEventFee(tx, ctx, contactFeeKey);
            if (next && (0, order_status_1.canTransition)((0, drop_phases_1.machineType)(type, (0, drop_phases_1.phasesOf)(order)), from, next)) {
                statusMoved = true;
                await this.moveStatus(tx, order, next, {
                    ...(cancelReasonId
                        ? { cancelReasonId, cancelledAt: new Date(), closedAt: new Date() }
                        : {}),
                });
                this.activity.record({
                    action: 'order.status_changed',
                    entityType: 'order',
                    entityId: order.id,
                    entityLabel: String(order.id),
                    summary: `Order ${order.id}: ${from} → ${next}`,
                    diff: {
                        status: [from, next],
                        ...(cancelReasonId
                            ? {
                                cancelReason: [
                                    null,
                                    (await tx.reason.findUnique({
                                        where: { id: cancelReasonId },
                                        select: { content: true },
                                    }))?.content ?? null,
                                ],
                            }
                            : {}),
                    },
                    actorId,
                    actorLabel,
                });
                const entered = { ...ctx, status: next };
                contactStaged = (await this.apply.onStatusEntered(tx, entered, actorId))
                    .staged;
            }
            this.activity.record({
                action: 'order.contacted',
                entityType: 'order',
                entityId: order.id,
                entityLabel: String(order.id),
                summary: `${input.channel} — ${input.result}` +
                    (statusMoved && next ? ` (order moved to ${next})` : ''),
                diff: { channel: [null, input.channel], result: [null, input.result] },
                actorId,
                actorLabel,
            });
        });
        this.notifications.publish(contactStaged);
        await this.invalidate(input.orderId, statusMoved);
        void this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS);
        void this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS);
    }
    assertItemsEditable(status) {
        if (!(0, order_status_1.itemsEditable)(status)) {
            throw app_exception_1.AppException.validation('Products can only be changed while the order is pending or processing. Reset the order first.');
        }
    }
};
exports.OrderMutationsService = OrderMutationsService;
exports.OrderMutationsService = OrderMutationsService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        order_apply_service_1.OrderApplyService,
        activity_service_1.ActivityService,
        cache_service_1.CacheService,
        actor_label_service_1.ActorLabelService,
        orders_service_1.OrdersService,
        notifications_service_1.NotificationsService,
        dispatch_gate_1.DispatchGateRegistry,
        order_money_rollup_service_1.OrderMoneyRollupService])
], OrderMutationsService);
//# sourceMappingURL=order-mutations.service.js.map