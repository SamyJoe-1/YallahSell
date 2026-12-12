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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var OrdersResolver_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrdersResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const permissions_guard_1 = require("../authz/permissions.guard");
const permissions_decorator_1 = require("../authz/permissions.decorator");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const authz_service_1 = require("../authz/authz.service");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const merchant_scope_1 = require("../scope/merchant-scope");
const app_exception_1 = require("../common/errors/app.exception");
const orders_service_1 = require("./orders.service");
const in_house_merchants_service_1 = require("../settings/in-house-merchants.service");
const order_mutations_service_1 = require("./order-mutations.service");
const order_items_service_1 = require("./order-items.service");
const final_price_requests_service_1 = require("./final-price-requests.service");
const order_client_service_1 = require("./order-client.service");
const order_picker_service_1 = require("./order-picker.service");
const actor_label_service_1 = require("./actor-label.service");
const orders_mappers_1 = require("./orders.mappers");
const admin_export_service_1 = require("../admin/admin.export.service");
const admin_models_1 = require("../admin/admin.models");
const orders_models_1 = require("./orders.models");
const FAILED_SHIPPING = 'orders.failedShipping.view';
let OrdersResolver = class OrdersResolver {
    static { OrdersResolver_1 = this; }
    orders;
    mutations;
    items;
    finalRequests;
    client;
    picker;
    authz;
    mapper;
    labels;
    exports;
    inHouse;
    scope;
    constructor(orders, mutations, items, finalRequests, client, picker, authz, mapper, labels, exports, inHouse, scope) {
        this.orders = orders;
        this.mutations = mutations;
        this.items = items;
        this.finalRequests = finalRequests;
        this.client = client;
        this.picker = picker;
        this.authz = authz;
        this.mapper = mapper;
        this.labels = labels;
        this.exports = exports;
        this.inHouse = inHouse;
        this.scope = scope;
    }
    async viewer(me) {
        const canViewAll = await this.authz.hasAll(me.id, ['orders.viewAll']);
        if (canViewAll)
            return { id: me.id, canViewAll };
        const held = await this.authz.getEffectivePermissions(me.id);
        if (held.has('orders.viewAgency')) {
            const sc = await this.scope.resolve(me.id, {
                all: 'orders.viewAll',
                agency: 'orders.viewAgency',
                self: 'orders.view',
            }, held);
            if (sc.kind === 'agency') {
                return { id: me.id, canViewAll: false, agency: { ids: sc.ids, token: (0, merchant_scope_1.cacheToken)(sc) } };
            }
        }
        return { id: me.id, canViewAll };
    }
    async applyAgencyFilter(viewer, args) {
        const want = args.agencyId;
        args.agencyId = undefined;
        if (!want || !viewer.canViewAll || !/^\d{1,18}$/.test(want))
            return;
        const { ids } = await this.scope.idsOfAgency(BigInt(want));
        const set = new Set(ids.map(String));
        const picked = [...(args.merchantIds ?? []), ...(args.merchantId ? [args.merchantId] : [])];
        const next = picked.length ? picked.filter((p) => set.has(p)) : [...set];
        args.merchantId = undefined;
        args.merchantIds = (next.length ? next : ['0']);
    }
    async queueViewerFor(me, args) {
        const v = await this.queueViewer(me, args.cold);
        await this.applyAgencyFilter(v, args);
        return v;
    }
    async queueViewer(me, cold) {
        const base = await this.viewer(me);
        if (base.agency)
            return base;
        if (!base.canViewAll && !cold)
            return base;
        const ids = await this.inHouse.ids();
        if (ids.includes(me.id))
            return base;
        if (!base.canViewAll)
            return { ...base, cold: { mode: 'only', ids } };
        return { ...base, cold: { mode: cold ? 'only' : 'exclude', ids } };
    }
    capabilities(perms, d) {
        const has = (k) => perms.has(k);
        return {
            editItems: has('orders.items.edit') && d.itemsEditable,
            editClient: has('orders.client.edit') && d.itemsEditable,
            editPrimaryTotal: has('orders.primaryTotal.edit') && d.itemsEditable,
            editSellPrice: has('orders.sellPrice.edit') && d.itemsEditable,
            editFinalTotal: has('orders.finalTotal.edit'),
            requestFinalTotal: has('orders.finalTotal.request') && !has('orders.finalTotal.edit'),
            advanceStatus: has('orders.status.advance') && d.nextStatuses.length > 0,
            cancelOrder: has('orders.status.cancel') && d.nextStatuses.includes('cancelled'),
            backToPending: has('orders.status.back') && d.canBackToPending,
            resetOrder: has('orders.reset'),
            logContact: has('orders.status.advance'),
            advanceDispatch: has('orders.dispatch.advance') && d.nextDispatchStages.length > 0,
            viewFees: has('orders.finance.viewFees') || d.isOrderMerchant,
            viewMarketerFinance: has('orders.finance.viewMarketer'),
            viewCompanyFinance: has('orders.finance.viewCompany'),
            viewMerchant: has('orders.viewAll') || has('orders.viewAgency'),
        };
    }
    async listOrders(args, me) {
        const canSeeFail = await this.authz.hasAll(me.id, [FAILED_SHIPPING]);
        if (args.failedShipping && !canSeeFail) {
            throw app_exception_1.AppException.forbidden('You cannot view failed shipping orders.');
        }
        let viewer;
        if (args.failedShipping) {
            viewer = await this.viewer(me);
            await this.applyAgencyFilter(viewer, args);
        }
        else {
            viewer = await this.queueViewerFor(me, args);
        }
        const page = await this.orders.list(viewer, args);
        const fails = canSeeFail
            ? await this.orders.shipFailuresFor(page.rows.filter((r) => r.status === 'wfd').map((r) => BigInt(r.id)))
            : null;
        const canViewPii = await this.authz.hasAll(me.id, ['users.viewPii']);
        const labels = await this.labels.merchantRefForMany(page.rows.map((r) => BigInt(r.merchantId)), canViewPii);
        const qs = await this.orders.qsInfoFor(page.rows.map((r) => BigInt(r.id)));
        return this.mapper.toPage({
            ...page,
            rows: page.rows.map((r) => ({
                ...r,
                merchantLabel: labels.get(String(r.merchantId)) ?? null,
                hasAwb: !!qs.get(String(r.id))?.awb,
                shipFailMessage: fails?.get(String(r.id))?.m ?? null,
                shipFailAt: fails?.get(String(r.id))?.at ?? null,
                shipFailSource: fails?.get(String(r.id))?.s ?? null,
                qsSubstatus: r.status === 'dip' ? (qs.get(String(r.id))?.sub ?? null) : null,
            })),
        });
    }
    async failedShippingCount(me) {
        return this.orders.failedShippingCount(await this.viewer(me));
    }
    async orderStatusCounts(args, me) {
        return (await this.orders.counts(await this.queueViewerFor(me, args), args));
    }
    async orderMoneySummary(args, me) {
        return this.orders.moneySummary(await this.queueViewerFor(me, args), args);
    }
    async quickSearch(q, me) {
        const perms = await this.authz.getEffectivePermissions(me.id);
        const canOrders = perms.has('orders.view');
        const canProducts = perms.has('products.view');
        if (!canOrders && !canProducts)
            return { orders: [], products: [] };
        const hits = await this.orders.quickSearch(await this.viewer(me), q);
        return {
            orders: canOrders ? hits.orders : [],
            products: canProducts ? hits.products : [],
        };
    }
    async order(id, me) {
        const [detail, perms] = await Promise.all([
            this.orders.detail(await this.viewer(me), BigInt(id)),
            this.authz.getEffectivePermissions(me.id),
        ]);
        const can = this.capabilities(perms, {
            ...detail,
            isOrderMerchant: detail.order.merchantId === me.id,
        });
        const merchantLabel = await this.labels.merchantRefFor(detail.order.merchantId, perms.has('users.viewPii'));
        const qs = (await this.orders.qsInfoFor([detail.order.id])).get(String(detail.order.id));
        const shipFail = detail.status === 'wfd' && perms.has(FAILED_SHIPPING)
            ? (await this.orders.shipFailuresFor([detail.order.id])).get(String(detail.order.id))
            : null;
        const out = this.mapper.toDetail({
            ...detail,
            shipFail,
            can,
            merchantLabel,
            qsAwb: qs?.awb ?? null,
            qsSubstatus: detail.status === 'dip' ? (qs?.sub ?? null) : null,
        });
        const est = await this.orders.estimatedFeesFor(detail.order, detail.status);
        out.estimatedFees = est.lines;
        out.paymentOn = est.paymentOn;
        if (!(perms.has('orders.status.advance') || perms.has('orders.viewAll'))) {
            for (const c of out.contacts) {
                c.agentId = null;
                c.agentLabel = null;
            }
        }
        return out;
    }
    async orderNeighbors(id, me, cold) {
        return this.orders.neighbors(await this.queueViewer(me, cold), BigInt(id));
    }
    async orderActivity(orderId, me) {
        await this.orders.detail(await this.viewer(me), BigInt(orderId));
        const rows = await this.orders.activity(BigInt(orderId));
        return rows.map((r) => ({
            id: r.id,
            occurredAt: new Date(r.occurredAt),
            actorId: r.actorId,
            actorLabel: r.actorLabel,
            action: r.action,
            summary: r.summary,
            changes: this.mapper.toActivityChanges(r.diffJson),
        }));
    }
    async orderStatusFlow(orderId, me) {
        const detail = await this.orders.detail(await this.viewer(me), BigInt(orderId));
        const order = detail.order;
        const perms = await this.authz.getEffectivePermissions(me.id);
        const showActor = perms.has('orders.status.advance') || perms.has('orders.viewAll');
        const logistic = detail.type === 'logistic';
        const rows = await this.orders.statusFlowRows(BigInt(orderId));
        const out = [
            {
                at: new Date(order.createdAt),
                kind: 'created',
                status: null,
                fromStatus: null,
                dispatchStage: null,
                actorLabel: null,
                cancelReason: null,
            },
        ];
        for (const r of rows) {
            const at = r.occurredAt;
            const actor = showActor ? r.actorLabel : null;
            const ch = this.mapper.toActivityChanges(r.diffJson);
            const get = (f) => ch.find((c) => c.field === f);
            if (r.action === 'order.contacted') {
                const to = /\(order moved to (\w+)\)/.exec(r.summary ?? '')?.[1];
                if (!to)
                    continue;
                const dup = rows.some((o) => o.action === 'order.status_changed' &&
                    Math.abs(o.occurredAt.getTime() - at.getTime()) < 5000 &&
                    this.mapper.toActivityChanges(o.diffJson).find((c) => c.field === 'status')?.after === to);
                if (!dup)
                    out.push(this.flowEntry(at, 'status', to, null, null, actor));
            }
            else if (r.action === 'order.dispatch_changed') {
                const to = get('dispatchStage')?.after;
                if (to)
                    out.push(this.flowEntry(at, 'dispatch', null, null, to, actor));
            }
            else {
                const st = get('status');
                if (!st?.after)
                    continue;
                const isReset = r.action === 'order.reset';
                const shown = r.action === 'order.refunded' ? 'refunded' : st.after;
                const entry = this.flowEntry(at, isReset ? 'reset' : 'status', shown, isReset ? st.before : null, null, actor);
                if (!isReset && shown === 'cancelled') {
                    entry.cancelReason = get('cancelReason')?.after ?? null;
                }
                out.push(entry);
                if (isReset && logistic && st.after === 'wfd') {
                    out.push(this.flowEntry(at, 'dispatch', null, null, 'label_created'));
                }
            }
        }
        const current = detail.order.cancelReason;
        const currentText = typeof current === 'string' ? current : (current?.content ?? null);
        if (currentText && detail.status === 'cancelled') {
            for (let i = out.length - 1; i >= 0; i--) {
                if (out[i].kind === 'status' && out[i].status === 'cancelled') {
                    out[i].cancelReason ??= currentText;
                    break;
                }
            }
        }
        return out;
    }
    flowEntry(at, kind, status, fromStatus, dispatchStage, actorLabel = null) {
        return { at, kind, status, fromStatus, dispatchStage, actorLabel, cancelReason: null };
    }
    async orderDeletePreview(orderIds, me) {
        const ids = [...new Set(orderIds)].slice(0, 200).map((id) => BigInt(id));
        return this.orders.deletePreview(await this.viewer(me), ids);
    }
    async orderCancelReasons() {
        return this.orders.cancelReasons();
    }
    async orderCrossSellOptions(orderId) {
        return this.mapper.toProductOptions(await this.items.crossSellOptions(BigInt(orderId)));
    }
    async orderFreeGiftOptions() {
        return this.mapper.toProductOptions(await this.items.freeGiftOptions());
    }
    async orderProductPicker(args) {
        return this.mapper.toPicker(await this.picker.search({
            orderId: BigInt(args.orderId),
            kind: args.kind,
            sourceSkuId: args.sourceSkuId ? BigInt(args.sourceSkuId) : null,
            search: args.search ?? null,
            categoryId: args.categoryId ?? null,
            limit: args.limit ?? undefined,
        }));
    }
    async orderCountries(me) {
        return this.orders.countriesWithOrders(await this.viewer(me));
    }
    async orderAgents() {
        return this.orders.agentOptions();
    }
    async orderMarketers(args, me) {
        const sc = await this.scope.resolve(me.id, {
            all: 'orders.viewAll',
            agency: 'orders.viewAgency',
        });
        if (sc.kind === 'self')
            throw app_exception_1.AppException.forbidden();
        return this.orders.marketerOptions(args.search ?? null, args.limit ?? null, await this.authz.hasAll(me.id, ['users.viewPii']), sc.kind === 'agency' ? { id: sc.agencyId, token: (0, merchant_scope_1.cacheToken)(sc) } : null);
    }
    async orderFilterProducts(args) {
        return this.orders.productOptions(args.search ?? null, args.limit ?? null);
    }
    async orderFilterSkus(args) {
        return this.orders.skuOptions(args.search ?? null, args.limit ?? null);
    }
    async assignOrders(input, me) {
        return this.mutations.assign(me.id, input.orderIds.map((id) => BigInt(id)), input.agentId ? BigInt(input.agentId) : null);
    }
    async transitionOrder(input, me) {
        if (input.to === 'cancelled') {
            if (!(await this.authz.hasAll(me.id, ['orders.status.cancel']))) {
                throw app_exception_1.AppException.forbidden('You do not have permission to cancel orders');
            }
        }
        const stockWarnings = await this.mutations.transition(BigInt(input.orderId), input.to, me.id, input.cancelReasonId ?? null, input.delayedTo ?? null);
        return { ok: true, stockWarnings };
    }
    async bulkTransitionOrders(input, me) {
        if (input.to === 'cancelled') {
            if (!(await this.authz.hasAll(me.id, ['orders.status.cancel']))) {
                throw app_exception_1.AppException.forbidden('You do not have permission to cancel orders');
            }
        }
        const res = await this.mutations.bulkTransition(input.orderIds.map((id) => BigInt(id)), input.to, me.id, input.cancelReasonId ?? null, input.delayedTo ?? null);
        return {
            ...res,
            outcomes: res.outcomes.map((o) => ({
                ...o,
                kind: o.kind,
            })),
        };
    }
    async backToPending(orderId, me) {
        await this.mutations.backToPending(BigInt(orderId), me.id);
        return true;
    }
    async advanceOrderDispatch(input, me) {
        await this.mutations.advanceDispatchStage(BigInt(input.orderId), input.to, me.id);
        return true;
    }
    async resetOrder(orderId, me) {
        await this.mutations.reset(BigInt(orderId), me.id);
        return true;
    }
    async bulkSetOrdersPaid(input, me) {
        const res = await this.mutations.bulkMarkPaid(input.orderIds.map((id) => BigInt(id)), me.id);
        return {
            ...res,
            outcomes: res.outcomes.map((o) => ({
                ...o,
                kind: o.kind,
            })),
        };
    }
    async bulkRefundOrders(input, me) {
        const res = await this.mutations.bulkRefund(input.orderIds.map((id) => BigInt(id)), me.id);
        return {
            ...res,
            outcomes: res.outcomes.map((o) => ({
                ...o,
                kind: o.kind,
            })),
        };
    }
    async bulkResetOrders(input, me) {
        const res = await this.mutations.bulkReset(input.orderIds.map((id) => BigInt(id)), me.id);
        return {
            ...res,
            outcomes: res.outcomes.map((o) => ({
                ...o,
                kind: o.kind,
            })),
        };
    }
    async logOrderContact(input, me) {
        await this.mutations.logContact({
            orderId: BigInt(input.orderId),
            channel: input.channel,
            result: input.result,
            note: input.note ?? null,
            occurredAt: input.occurredAt ?? null,
        }, me.id);
        return true;
    }
    async addOrderItem(input, me) {
        await this.items.addItem({
            orderId: BigInt(input.orderId),
            skuId: BigInt(input.skuId),
            kind: input.kind,
            qty: input.qty,
            unitPrice: input.unitPrice ?? null,
            canEditPrice: (await this.authz.getEffectivePermissions(me.id)).has('orders.sellPrice.edit'),
        }, me.id);
        return true;
    }
    async updateOrderItem(input, me) {
        await this.items.updateItem(BigInt(input.itemId), {
            qty: input.qty ?? null,
            unitPrice: input.unitPrice ?? null,
            canEditPrice: (await this.authz.getEffectivePermissions(me.id)).has('orders.sellPrice.edit'),
        }, me.id);
        return true;
    }
    async removeOrderItem(itemId, me) {
        await this.items.removeItem(BigInt(itemId), me.id);
        return true;
    }
    async setOrderPrimaryTotal(input, me) {
        await this.items.setPrimaryTotal(BigInt(input.orderId), input.total, me.id);
        return true;
    }
    async setOrderFinalTotal(input, me) {
        await this.items.setFinalTotal(BigInt(input.orderId), input.total ?? null, me.id);
        return true;
    }
    async requestOrderFinalTotal(input, me) {
        const id = BigInt(input.orderId);
        await this.orders.assertVisible(await this.viewer(me), id);
        await this.finalRequests.request(id, input.total, me.id);
        return true;
    }
    async decideOrderFinalTotalRequest(input, me) {
        const req = await this.finalRequests.byId(BigInt(input.requestId));
        if (!req)
            throw app_exception_1.AppException.notFound('Request not found');
        await this.orders.assertVisible(await this.viewer(me), BigInt(req.orderId));
        await this.finalRequests.decide(BigInt(input.requestId), input.approve, input.reason ?? null, me.id);
        return true;
    }
    async orderFinalPriceRequest(orderId, requestId, me) {
        const req = requestId
            ? await this.finalRequests.byId(BigInt(requestId))
            : orderId
                ? await this.finalRequests.latestForOrder(BigInt(orderId))
                : null;
        if (!req)
            return null;
        await this.orders.assertVisible(await this.viewer(me), BigInt(req.orderId));
        return req;
    }
    async updateOrderClient(input, me) {
        await this.client.update({
            orderId: BigInt(input.orderId),
            name: input.name,
            phoneCode: input.phoneCode,
            phone: input.phone,
            phoneAlt: input.phoneAlt ?? null,
            email: input.email ?? null,
            cityId: input.cityId ? BigInt(input.cityId) : null,
            areaId: input.areaId ? BigInt(input.areaId) : null,
            nationalAddress: input.nationalAddress ?? null,
            address: input.address ?? null,
            lat: input.lat ?? null,
            lng: input.lng ?? null,
            note: input.note ?? null,
            extra: input.extra ?? null,
        }, me.id);
        return true;
    }
    static EXPORT_COLUMNS = [
        { key: 'product', label: 'Product Description', width: 34 },
        { key: 'sku', label: 'SKU', width: 20 },
        { key: 'id', label: 'Reference', type: 'int', width: 12 },
        { key: 'reference', label: 'Ext. Reference', width: 18 },
        { key: 'awb', label: 'AWB', width: 18 },
        { key: 'clientName', label: 'Name', width: 24 },
        { key: 'mobile', label: 'Mobile', width: 18 },
        { key: 'clientCity', label: 'City', width: 18 },
        { key: 'area', label: 'Area', width: 18 },
        { key: 'clientAddress', label: 'Address', width: 40 },
        { key: 'country', label: 'Country', width: 18 },
        { key: 'paymentType', label: 'Payment Type', width: 14 },
        { key: 'payableTotal', label: 'COD Amount', type: 'plain', width: 14 },
        { key: 'pieces', label: 'Pieces', type: 'int', width: 8 },
        { key: 'unitPrice', label: 'Price', type: 'plain', width: 14 },
        { key: 'weight', label: 'Weight', width: 10 },
        { key: 'status', label: 'status', width: 14 },
        { key: 'createdAt', label: 'created_at', type: 'date', width: 20 },
        { key: 'updatedAt', label: 'updated_at', type: 'date', width: 20 },
        { key: 'type', label: 'Type', width: 16 },
        { key: 'lineKind', label: 'Line type', width: 12 },
        { key: 'productThumb', label: 'Thumbnail', type: 'image' },
        { key: 'productId', label: 'Product ID', type: 'int', width: 11 },
        { key: 'primaryTotal', label: 'Primary total', type: 'plain', width: 14 },
        { key: 'liftTotal', label: 'Lift total', type: 'plain', width: 12 },
        { key: 'deliveryFee', label: 'Delivery fee', type: 'plain', width: 12 },
        { key: 'rtoFee', label: 'RTO fee', type: 'plain', width: 12 },
        { key: 'currencyCode', label: 'Currency', width: 10 },
        { key: 'merchant', label: 'Merchant', width: 24 },
        { key: 'agent', label: 'Operator', width: 24 },
        { key: 'assignedAt', label: 'Assigned', type: 'date', width: 20 },
        { key: 'callAttempts', label: 'Calls', type: 'int', width: 8 },
        { key: 'cancelReason', label: 'Cancel reason', width: 28 },
        { key: 'confirmedAt', label: 'Confirmed', type: 'date', width: 20 },
        { key: 'deliveredAt', label: 'Delivered', type: 'date', width: 20 },
        { key: 'cancelledAt', label: 'Cancelled', type: 'date', width: 20 },
    ];
    async ordersStartExport(args, me) {
        const wanted = new Set(args.columns ?? []);
        const picked = OrdersResolver_1.EXPORT_COLUMNS.filter((c) => wanted.has(c.key));
        const sheetColumns = picked.length ? picked : OrdersResolver_1.EXPORT_COLUMNS;
        const viewer = await this.queueViewerFor(me, args);
        const canViewPii = await this.authz.hasAll(me.id, ['users.viewPii']);
        const fetcher = async (page, perPage) => {
            const { rows, total, consumed } = await this.orders.exportPage(viewer, args, page, perPage);
            const [merchantLabels, agentLabels] = await Promise.all([
                this.labels.merchantRefForMany(rows.map((r) => BigInt(r.merchantId)), canViewPii),
                this.labels.labelForMany(rows.map((r) => (r.agentId ? BigInt(r.agentId) : null))),
            ]);
            return {
                total,
                consumed,
                rows: rows.map((r) => ({
                    ...r,
                    merchant: merchantLabels.get(r.merchantId) ?? `#${r.merchantId}`,
                    agent: r.agentId
                        ? (agentLabels.get(r.agentId) ?? `#${r.agentId}`)
                        : '',
                })),
            };
        };
        return this.exports.start({ kind: 'orders', columns: sheetColumns, args, ownerId: me.id }, fetcher);
    }
    ordersExportJob(id, me) {
        return this.exports.get(id, me.id);
    }
};
exports.OrdersResolver = OrdersResolver;
__decorate([
    (0, graphql_1.Query)(() => orders_models_1.OrderPageModel, {
        name: 'orders',
        description: 'The order queue. Cursor-paginated; never returns an unbounded list.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.OrderListArgs, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "listOrders", null);
__decorate([
    (0, graphql_1.Query)(() => graphql_1.Int, {
        description: 'How many WFD orders are currently stuck in Failed Shipping.',
    }),
    (0, permissions_decorator_1.Permissions)(FAILED_SHIPPING),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "failedShippingCount", null);
__decorate([
    (0, graphql_1.Query)(() => [orders_models_1.OrderStatusCountModel], {
        description: 'Per-status counts for the tab bar. Cached apart from the list at 5m — they are the expensive half and tolerate lag.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.OrderListArgs, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderStatusCounts", null);
__decorate([
    (0, graphql_1.Query)(() => orders_models_1.OrderMoneySummaryModel, {
        description: 'Revenue / Earnings / Returns cards above the queue. Same filters as orderStatusCounts, cached with them.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.OrderListArgs, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderMoneySummary", null);
__decorate([
    (0, graphql_1.Query)(() => orders_models_1.QuickSearchModel, {
        name: 'quickSearch',
        description: 'Navbar omni-search: ≤6 orders + ≤6 products for a 2+ char term. Orders are scoped by `orders.viewAll` exactly like the queue. Cached 5m per (scope, term).',
    }),
    __param(0, (0, graphql_1.Args)('q', { type: () => String })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "quickSearch", null);
__decorate([
    (0, graphql_1.Query)(() => orders_models_1.OrderDetailModel),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "order", null);
__decorate([
    (0, graphql_1.Query)(() => orders_models_1.OrderNeighborsModel, {
        description: "Prev/Next targets for the order-view pager: the caller's pending/processing queue, ordered by id, no wrap. null at the ends.",
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __param(2, (0, graphql_1.Args)('cold', { type: () => Boolean, nullable: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Boolean]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderNeighbors", null);
__decorate([
    (0, graphql_1.Query)(() => [orders_models_1.OrderActivityModel], {
        description: 'This order’s timeline: status changes, resets, calls and line edits, newest first.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)('orderId', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderActivity", null);
__decorate([
    (0, graphql_1.Query)(() => [orders_models_1.OrderStatusFlowEntryModel], {
        description: 'The marketer-facing status flow of one order, oldest first: creation, then every status / dispatch-stage movement and reset. The mover is named only to viewers who are not the order’s own merchant.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)('orderId', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderStatusFlow", null);
__decorate([
    (0, graphql_1.Query)(() => orders_models_1.OrderDeletePreviewModel, {
        description: 'What is attached to these orders, and may they be archived at all — drives the Delete confirmation.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.delete'),
    __param(0, (0, graphql_1.Args)('orderIds', { type: () => [graphql_1.ID] })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Array, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderDeletePreview", null);
__decorate([
    (0, graphql_1.Query)(() => [orders_models_1.CancelReasonModel], {
        description: 'The cancellation picklist. Reference tier — cached 30 days.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderCancelReasons", null);
__decorate([
    (0, graphql_1.Query)(() => [orders_models_1.ProductOptionModel], {
        description: 'Cross-sells reachable from the primary products already on this order. One-directional by design.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.items.edit'),
    __param(0, (0, graphql_1.Args)('orderId', { type: () => graphql_1.ID })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderCrossSellOptions", null);
__decorate([
    (0, graphql_1.Query)(() => [orders_models_1.ProductOptionModel], {
        description: 'The global free-gift pool.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.items.edit'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderFreeGiftOptions", null);
__decorate([
    (0, graphql_1.Query)(() => orders_models_1.OrderPickerResultModel, {
        description: 'The product picker behind Add Primary / Free-Gift / Up-sell / Cross-sell. Scoped to THIS order’s country and stock pool; every row it returns is one addOrderItem will accept.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.items.edit'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.OrderPickerArgs]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderProductPicker", null);
__decorate([
    (0, graphql_1.Query)(() => [graphql_1.Int], {
        description: 'Ids of countries with at least one live order in the caller’s scope — feeds the sidebar’s All Orders sub-toggler. Cached 30d, invalidated by order-creating writes.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderCountries", null);
__decorate([
    (0, graphql_1.Query)(() => [orders_models_1.OrderAgentOptionModel], {
        description: 'Staff who may be set as an order’s operator — the Assign picker. Operations roles only; cached 24h.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.viewAll'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderAgents", null);
__decorate([
    (0, graphql_1.Query)(() => [orders_models_1.OrderMarketerOptionModel], {
        description: 'Marketer / merchant accounts for the queue’s Marketer filter. Server-searched (debounced typeahead); cached 5m.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.OrderFilterOptionArgs, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderMarketers", null);
__decorate([
    (0, graphql_1.Query)(() => [orders_models_1.OrderProductFilterOptionModel], {
        description: 'Products for the queue’s Product filter. Matches title in either language. Server-searched; cached 5m.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.OrderFilterOptionArgs]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderFilterProducts", null);
__decorate([
    (0, graphql_1.Query)(() => [orders_models_1.OrderSkuFilterOptionModel], {
        description: 'SKUs for the queue’s SKU filter. Matches the SKU code or the parent product’s title. Server-searched; cached 5m.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.OrderFilterOptionArgs]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderFilterSkus", null);
__decorate([
    (0, graphql_1.Mutation)(() => graphql_1.Int, {
        description: 'Assign (or clear, with a null agentId) the operator on one or more orders. Returns rows changed.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.viewAll'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.AssignOrdersInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "assignOrders", null);
__decorate([
    (0, graphql_1.Mutation)(() => orders_models_1.OrderTransitionResultModel, {
        description: 'Advance one legal edge. Refusals are errors; `stockWarnings` carries the ' +
            'low-stock SKUs a successful dispatch left behind.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.status.advance'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.TransitionOrderInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "transitionOrder", null);
__decorate([
    (0, graphql_1.Mutation)(() => orders_models_1.BulkTransitionResultModel, {
        description: 'Move up to 200 orders to one status. Per-order: `moved`, `skipped` ' +
            '(not a legal edge from where it is), or `failed` (legal but refused). ' +
            'No order rolls back another.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.status.advance'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.BulkTransitionOrdersInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "bulkTransitionOrders", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Call-center correction. Refused once the order has entered logistics — use resetOrder, which unwinds stock and money properly.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.status.back'),
    __param(0, (0, graphql_1.Args)('orderId', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "backToPending", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Move a logistic order’s dispatch sub-stage forward (label_created → preparing → ready) while it sits in wfd. Presentation/warehouse tracking only — no stock, no money, not the status machine. Recorded on activity.v1 like every status change.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.dispatch.advance'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.AdvanceOrderDispatchInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "advanceOrderDispatch", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Unwind the order completely: stock returned, money reversed, epoch bumped, status back to the type’s starting point. Available from any status.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.reset'),
    __param(0, (0, graphql_1.Args)('orderId', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "resetOrder", null);
__decorate([
    (0, graphql_1.Mutation)(() => orders_models_1.BulkTransitionResultModel, {
        description: '"Set as paid" — BULK ONLY. Confirms the COD cash for delivered, Payment-on orders arrived and releases profit − fees to the wallet. Per-order: `moved` (settled), `skipped` (not delivered / Payment off / already paid), `failed`.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.markPaid'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.BulkOrderIdsInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "bulkSetOrdersPaid", null);
__decorate([
    (0, graphql_1.Mutation)(() => orders_models_1.BulkTransitionResultModel, {
        description: '"Refund" — BULK ONLY. For delivered, PAID orders: posts a negative `refund` wallet transaction mirroring the payout (the payout itself is untouched), moves the order to `returned` and puts its stock back — one transaction per order, all or nothing. Per-order: `moved` (refunded), `skipped` (not delivered / not paid / already refunded), `failed`.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.refund'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.BulkOrderIdsInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "bulkRefundOrders", null);
__decorate([
    (0, graphql_1.Mutation)(() => orders_models_1.BulkTransitionResultModel, {
        description: 'Reset up to 200 orders: each one has stock returned, money reversed (including `payment` back to unpaid), epoch bumped and status sent back to its start. Per-order result; no order rolls back another.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.reset'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.BulkOrderIdsInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "bulkResetOrders", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Log a contact attempt. May move the order by itself: answered → processing, no-answer → no_answer, and the 9th consecutive miss cancels with reason 56.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.status.advance'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.LogContactInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "logOrderContact", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('orders.items.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.AddOrderItemInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "addOrderItem", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('orders.items.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.UpdateOrderItemInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "updateOrderItem", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    (0, permissions_decorator_1.Permissions)('orders.items.edit'),
    __param(0, (0, graphql_1.Args)('itemId', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "removeOrderItem", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'The marketer’s declared total for the whole order. Its own permission: it moves his profit without touching a line.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.primaryTotal.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.SetPrimaryTotalInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "setOrderPrimaryTotal", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'What the customer pays at the door. NULL clears the override. Its OWN permission, and it takes no part in settlement — the marketer’s payout is computed from the lines.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.finalTotal.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.SetFinalTotalInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "setOrderFinalTotal", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: '"Send to Review": file a final-price change for a supervisor. Replaces this order’s previous pending/rejected request.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.finalTotal.request'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.RequestFinalTotalInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "requestOrderFinalTotal", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Approve (applies the price through the same path as a direct edit) or reject a pending final-price request.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.finalTotal.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.DecideFinalTotalRequestInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "decideOrderFinalTotalRequest", null);
__decorate([
    (0, graphql_1.Query)(() => orders_models_1.FinalPriceRequestModel, { nullable: true }),
    (0, permissions_decorator_1.Permissions)('orders.view'),
    __param(0, (0, graphql_1.Args)('orderId', { type: () => graphql_1.ID, nullable: true })),
    __param(1, (0, graphql_1.Args)('requestId', { type: () => graphql_1.ID, nullable: true })),
    __param(2, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "orderFinalPriceRequest", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Save the client information. Writes the ORDER’s frozen copy and the CUSTOMER’s latest-known row in one transaction. The phone is normalised server-side.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.client.edit'),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.UpdateOrderClientInput, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "updateOrderClient", null);
__decorate([
    (0, graphql_1.Mutation)(() => admin_models_1.ExportJobModel, {
        description: 'Start an xlsx export of the order queue under the current filters/view. Returns a job id to poll with `ordersExportJob`.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.export'),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [orders_models_1.OrderExportArgs, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "ordersStartExport", null);
__decorate([
    (0, graphql_1.Query)(() => admin_models_1.ExportJobModel, {
        description: 'Poll an order export job started with `ordersStartExport`.',
    }),
    (0, permissions_decorator_1.Permissions)('orders.export'),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], OrdersResolver.prototype, "ordersExportJob", null);
exports.OrdersResolver = OrdersResolver = OrdersResolver_1 = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard, permissions_guard_1.PermissionsGuard),
    __metadata("design:paramtypes", [orders_service_1.OrdersService,
        order_mutations_service_1.OrderMutationsService,
        order_items_service_1.OrderItemsService,
        final_price_requests_service_1.FinalPriceRequestsService,
        order_client_service_1.OrderClientService,
        order_picker_service_1.OrderPickerService,
        authz_service_1.AuthzService,
        orders_mappers_1.OrdersMapper,
        actor_label_service_1.ActorLabelService,
        admin_export_service_1.AdminExportService,
        in_house_merchants_service_1.InHouseMerchantsService,
        merchant_scope_service_1.MerchantScopeService])
], OrdersResolver);
//# sourceMappingURL=orders.resolver.js.map