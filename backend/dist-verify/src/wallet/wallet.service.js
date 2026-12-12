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
var WalletService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.WalletService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const authz_service_1 = require("../authz/authz.service");
const merchant_ref_1 = require("../common/merchant-ref");
const admin_util_1 = require("../admin/admin.util");
const admin_args_1 = require("../admin/admin.args");
const wallet_cache_1 = require("./wallet.cache");
const stamped_1 = require("../cache/stamped");
const invoices_cache_1 = require("../invoices/invoices.cache");
const wallet_models_1 = require("./wallet.models");
const wallet_correction_calc_1 = require("./wallet-correction.calc");
const bank_fields_1 = require("../invoices/bank-fields");
const payment_edit_1 = require("../invoices/payment-edit");
const D = generated_1.Prisma.Decimal;
const ZERO = new D(0);
const DISPATCHED_BATCH = 500;
const SORT_MAP = {
    date: (d) => [{ createdAt: d }, { id: d }],
    amount: (d) => [{ grossBase: d }, { id: d }],
    status: (d) => [{ status: d }, { id: 'desc' }],
};
const isSettledDelivery = (o) => o.type === 'drop_shipping' && o.status === 'delivered' && o.financeSettledAt !== null;
const productCostOf = (o) => isSettledDelivery(o) ? o.primaryCostTotal.add(o.liftCostTotal).add(o.freeGiftCost) : ZERO;
const companyShareOf = (o) => isSettledDelivery(o) ? (o.companyLiftNet ?? ZERO) : ZERO;
const costOf = (o) => productCostOf(o).add(companyShareOf(o));
let WalletService = WalletService_1 = class WalletService {
    db;
    cache;
    authz;
    constructor(db, cache, authz) {
        this.db = db;
        this.cache = cache;
        this.authz = authz;
    }
    async overview(viewer, forUserId) {
        const userId = this.resolveTarget(viewer, forUserId);
        return (0, stamped_1.getOrLoadStamped)(this.cache, (0, wallet_cache_1.walletOverviewKey)(userId), wallet_cache_1.WALLET_OVERVIEW_TTL, (0, stamped_1.nsStamp)(this.cache, wallet_cache_1.WALLET_STAMP_NS), async () => {
            const rollup = await this.db.walletRollup.findUnique({ where: { userId } });
            const [cod, lifetime] = await Promise.all([
                this.db.order.groupBy({
                    by: ['currencyCode', 'exchangeRate', 'payment'],
                    where: {
                        merchantId: userId,
                        deletedAt: null,
                        financeManaged: true,
                        status: 'delivered',
                    },
                    _sum: { grandTotal: true },
                }),
                this.lifetime(userId, rollup?.ver ?? 0n),
            ]);
            const { withdrawals, fees, commission } = lifetime;
            const codView = (payment) => {
                let base = ZERO;
                let local = ZERO;
                const codes = new Set();
                for (const g of cod) {
                    if (g.payment !== payment)
                        continue;
                    const amt = g._sum.grandTotal ?? ZERO;
                    codes.add(g.currencyCode);
                    local = local.add(amt);
                    base = base.add(g.exchangeRate.isZero() ? ZERO : amt.div(g.exchangeRate));
                }
                return codes.size === 1
                    ? { base, amount: local.toFixed(2), currency: [...codes][0] }
                    : { base, amount: base.toFixed(2), currency: 'USD' };
            };
            const totalOrders = codView('paid');
            const unpaidOrders = codView('unpaid');
            const pendingBase = rollup?.pendingBase ?? ZERO;
            const pendingView = await this.localViewOfTxns(userId, 'pending', pendingBase);
            const withdrawnBase = totalOrders.base
                .sub(fees.base)
                .sub(withdrawals.base)
                .sub(pendingBase)
                .add(commission.base);
            const isInvoice = (rollup?.withdrawnBase ?? ZERO).isNegative();
            const availCurrencies = new Set([
                [totalOrders.base, totalOrders.currency],
                [fees.base, fees.local.currency],
                [withdrawals.base, withdrawals.local.currency],
                [pendingBase, pendingView.currency],
                [commission.base, commission.local.currency],
            ]
                .filter(([b]) => !b.isZero())
                .map(([, c]) => c));
            const availCur = availCurrencies.size === 1 ? [...availCurrencies][0] : 'USD';
            const availLocal = availCur === 'USD'
                ? withdrawnBase
                : new D(totalOrders.amount)
                    .sub(fees.local.amount)
                    .sub(withdrawals.local.amount)
                    .sub(pendingView.amount)
                    .add(commission.local.amount);
            const withdrawnView = {
                amount: availLocal.toFixed(2),
                currency: availCur,
            };
            const inv = isInvoice
                ? await this.resolveInvoiceView(userId, withdrawnBase)
                : { amount: '0.00', currency: 'USD' };
            const estimatedView = totalOrders;
            const unpaidView = unpaidOrders;
            const unpaidBase = unpaidOrders.base;
            return {
                pendingLocal: pendingView.amount,
                pendingCurrency: pendingView.currency,
                withdrawnLocal: withdrawnView.amount,
                withdrawnCurrency: withdrawnView.currency,
                estimatedLocal: estimatedView.amount,
                estimatedCurrency: estimatedView.currency,
                unpaidBase: unpaidBase.toFixed(2),
                unpaidLocal: unpaidView.amount,
                unpaidCurrency: unpaidView.currency,
                totalWithdrawnBase: withdrawals.base.toFixed(2),
                totalWithdrawnLocal: withdrawals.local.amount,
                totalWithdrawnCurrency: withdrawals.local.currency,
                feesBase: fees.base.toFixed(2),
                feesLocal: fees.local.amount,
                feesCurrency: fees.local.currency,
                pendingBase: pendingBase.toFixed(2),
                withdrawnBase: withdrawnBase.toFixed(2),
                estimatedBase: totalOrders.base.toFixed(2),
                baseCurrency: 'USD',
                displayCurrencyCode: null,
                isInvoice,
                invoiceAmount: inv.amount,
                invoiceCurrency: inv.currency,
            };
        });
    }
    async list(viewer, args) {
        const userId = this.resolveTarget(viewer, args.userId);
        const where = this.buildWhere(userId, args);
        const dir = args.dir === admin_args_1.SortDir.asc ? 'asc' : 'desc';
        const orderBy = (SORT_MAP[args.sort ?? ''] ?? SORT_MAP.date)(dir);
        const sig = [
            userId,
            args.page,
            args.perPage,
            args.sort ?? 'date',
            dir,
            args.status ?? '',
            args.kind ?? '',
            args.docType ?? '',
            args.category ?? '',
            args.orderRef ?? '',
            (args.orderIds ?? []).join(','),
            (args.countryIds ?? []).join(','),
            args.currencyCode ?? '',
            args.minAmount ?? '',
            args.maxAmount ?? '',
            args.search ?? '',
            args.datePreset ?? 'all',
            args.dateFrom ?? '',
            args.dateTo ?? '',
        ].join('|');
        const page = await (0, stamped_1.getOrLoadStamped)(this.cache, (0, wallet_cache_1.walletListStableKey)('t1', sig), wallet_cache_1.WALLET_LIST_TTL, (0, stamped_1.nsStamp)(this.cache, wallet_cache_1.WALLET_STAMP_NS), async () => {
            const total = await this.db.walletTxn.count({ where });
            const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
            const rows = await this.db.walletTxn.findMany({
                where,
                orderBy,
                skip,
                take,
            });
            const [money, pays] = await Promise.all([
                this.orderMoneyFor(rows),
                this.paymentsFor(rows),
            ]);
            return {
                rows: rows.map((r) => this.toRow(r, null, money, pays)),
                pageInfo: info,
            };
        });
        return WalletService_1.hydratePage(page);
    }
    async totals(viewer, args) {
        const userId = this.resolveTarget(viewer, args.userId);
        const where = {
            ...this.buildWhere(userId, args),
            status: 'approved',
        };
        const sig = [
            'totals',
            userId,
            args.kind ?? '',
            args.docType ?? '',
            args.category ?? '',
            args.orderRef ?? '',
            (args.orderIds ?? []).join(','),
            (args.countryIds ?? []).join(','),
            args.currencyCode ?? '',
            args.minAmount ?? '',
            args.maxAmount ?? '',
            args.search ?? '',
            args.status ?? '',
            args.datePreset ?? 'all',
            args.dateFrom ?? '',
            args.dateTo ?? '',
        ].join('|');
        return (0, stamped_1.getOrLoadStamped)(this.cache, (0, wallet_cache_1.walletListStableKey)('t2', sig), wallet_cache_1.WALLET_LIST_TTL, (0, stamped_1.nsStamp)(this.cache, wallet_cache_1.WALLET_STAMP_NS), async () => {
            const orderWhere = {
                ...(userId === null ? {} : { merchantId: userId }),
                walletTxns: { some: { ...where, kind: 'order' } },
            };
            const [txn, orders, costOrders, codOrders] = await Promise.all([
                this.db.walletTxn.groupBy({
                    by: ['currencyCode'],
                    where,
                    _sum: { grossBase: true, grossSrc: true },
                    _count: { _all: true },
                }),
                this.db.order.groupBy({
                    by: ['currencyCode'],
                    where: orderWhere,
                    _sum: { feesTotal: true, deliveryFee: true, callcenterFee: true, rtoFee: true },
                }),
                this.db.order.groupBy({
                    by: ['currencyCode'],
                    where: {
                        ...orderWhere,
                        type: 'drop_shipping',
                        status: 'delivered',
                        financeSettledAt: { not: null },
                    },
                    _sum: { primaryCostTotal: true, liftCostTotal: true, freeGiftCost: true, companyLiftNet: true },
                }),
                this.db.order.groupBy({
                    by: ['currencyCode'],
                    where: {
                        ...orderWhere,
                        status: 'delivered',
                        financeManaged: true,
                        payment: 'paid',
                    },
                    _sum: { grandTotal: true },
                }),
            ]);
            const costBy = new Map(costOrders.map((o) => [
                o.currencyCode,
                (o._sum.primaryCostTotal ?? ZERO)
                    .add(o._sum.liftCostTotal ?? ZERO)
                    .add(o._sum.freeGiftCost ?? ZERO)
                    .add(o._sum.companyLiftNet ?? ZERO),
            ]));
            const codBy = new Map(codOrders.map((o) => [o.currencyCode, o._sum.grandTotal ?? ZERO]));
            const byCur = new Map(orders.map((o) => [
                o.currencyCode,
                {
                    cod: codBy.get(o.currencyCode) ?? ZERO,
                    fees: (o._sum.feesTotal ?? ZERO)
                        .add(o._sum.deliveryFee ?? ZERO)
                        .add(o._sum.callcenterFee ?? ZERO)
                        .add(o._sum.rtoFee ?? ZERO)
                        .add(costBy.get(o.currencyCode) ?? ZERO),
                },
            ]));
            return txn
                .map((t) => {
                const cur = t.currencyCode ?? 'USD';
                const o = byCur.get(cur);
                return {
                    currencyCode: cur,
                    count: t._count._all,
                    cod: (o?.cod ?? ZERO).toFixed(2),
                    fees: (o?.fees ?? ZERO).toFixed(2),
                    commission: (t._sum.grossSrc ?? t._sum.grossBase ?? ZERO).toFixed(2),
                    commissionBase: (t._sum.grossBase ?? ZERO).toFixed(2),
                };
            })
                .sort((a, b) => a.currencyCode.localeCompare(b.currencyCode));
        });
    }
    async adminList(args, viewerId, agency) {
        const filterUserId = args.userId ? BigInt(args.userId) : null;
        const built = this.buildWhere(filterUserId, args);
        const where = agency
            ? { AND: [built, { userId: { in: agency.ids } }] }
            : built;
        const dir = args.dir === admin_args_1.SortDir.asc ? 'asc' : 'desc';
        const orderBy = (SORT_MAP[args.sort ?? ''] ?? SORT_MAP.date)(dir);
        const canViewPii = viewerId == null
            ? false
            : await this.authz.hasAll(viewerId, ['users.viewPii']);
        const sig = [
            'admin',
            agency ? agency.token : 'all',
            canViewPii ? 'pii' : 'nopii',
            filterUserId ?? 'all',
            args.page,
            args.perPage,
            args.sort ?? 'date',
            dir,
            args.status ?? '',
            args.kind ?? '',
            args.docType ?? '',
            args.category ?? '',
            args.orderRef ?? '',
            (args.orderIds ?? []).join(','),
            (args.countryIds ?? []).join(','),
            args.currencyCode ?? '',
            args.minAmount ?? '',
            args.maxAmount ?? '',
            args.search ?? '',
            args.datePreset ?? 'all',
            args.dateFrom ?? '',
            args.dateTo ?? '',
        ].join('|');
        const page = await (0, stamped_1.getOrLoadStamped)(this.cache, (0, wallet_cache_1.walletListStableKey)('t3', sig), wallet_cache_1.WALLET_LIST_TTL, (0, stamped_1.nsStamp)(this.cache, wallet_cache_1.WALLET_STAMP_NS), async () => {
            const total = await this.db.walletTxn.count({ where });
            const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
            const rows = await this.db.walletTxn.findMany({
                where,
                orderBy,
                skip,
                take,
            });
            const ids = [...new Set(rows.map((r) => r.userId))];
            const users = ids.length
                ? await this.db.users.findMany({
                    where: { id: { in: ids } },
                    select: { id: true, username: true },
                })
                : [];
            const label = new Map(users.map((u) => [
                u.id.toString(),
                (0, merchant_ref_1.merchantRef)(u.id, u.username, canViewPii),
            ]));
            const [money, pays] = await Promise.all([
                this.orderMoneyFor(rows),
                this.paymentsFor(rows),
            ]);
            return {
                rows: rows.map((r) => this.toRow(r, label.get(r.userId.toString()) ?? null, money, pays)),
                pageInfo: info,
            };
        });
        return WalletService_1.hydratePage(page);
    }
    async detail(viewer, txnId) {
        let id;
        try {
            id = BigInt(txnId);
        }
        catch {
            throw app_exception_1.AppException.validation('Bad transaction id.');
        }
        const row = await this.db.walletTxn.findUnique({
            where: { id },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That transaction no longer exists.');
        if (!viewer.canViewAll &&
            row.userId !== viewer.id &&
            !(viewer.agencyIds?.some((i) => i === row.userId) ?? false)) {
            throw app_exception_1.AppException.notFound('That transaction no longer exists.');
        }
        const base = {
            row: this.toRow(row, null, new Map(), await this.paymentsFor([row])),
            orderStatus: null,
            orderType: null,
            countryId: null,
            fees: [],
            costLines: [],
            ledger: [],
            breakdown: null,
            payment: null,
            balance: null,
            revision: row.revision,
            replacesTxnId: row.replacesTxnId?.toString() ?? null,
            replacedByTxnId: null,
            correctionDraft: null,
        };
        base.balance = await this.balanceAround(row);
        if (row.status === 'rejected') {
            const next = await this.db.walletTxn.findUnique({
                where: { replacesTxnId: row.id },
                select: { id: true },
            });
            base.replacedByTxnId = next?.id.toString() ?? null;
        }
        if (row.kind === 'payout') {
            base.payment = await this.paymentDetail(viewer, row.id);
        }
        if (row.kind !== 'order' || row.orderId == null || row.epoch == null) {
            if (row.kind === 'refund')
                base.orderStatus = 'refunded';
            if (viewer.canViewAll &&
                row.status !== 'rejected' &&
                (row.kind === 'refund' || row.kind === 'commission')) {
                base.correctionDraft = {
                    mode: 'amount',
                    amountSrc: (row.grossSrc ?? row.grossBase).toFixed(2),
                    primaryTotal: null,
                    primaryCostTotal: null,
                    deliveryLegFee: null,
                    callcenterFee: null,
                    rtoFee: null,
                    primaryOther: null,
                    liftTotal: null,
                    liftCostTotal: null,
                    freeGiftCost: null,
                    liftOther: null,
                    costLines: [],
                    fees: [],
                };
            }
            return base;
        }
        const [order, fees, items, ledger] = await Promise.all([
            this.db.order.findUnique({
                where: { id: row.orderId },
                select: {
                    status: true,
                    epoch: true,
                    payment: true,
                    type: true,
                    countryId: true,
                    exchangeRate: true,
                    primaryTotal: true,
                    primaryCostTotal: true,
                    liftTotal: true,
                    liftCostTotal: true,
                    freeGiftCost: true,
                    deliveryFee: true,
                    callcenterFee: true,
                    rtoFee: true,
                    marketerPrimaryNet: true,
                    marketerLiftNet: true,
                    companyLiftNet: true,
                    feesTotal: true,
                },
            }),
            this.db.orderFee.findMany({
                where: { orderId: row.orderId, epoch: row.epoch },
                orderBy: { createdAt: 'asc' },
            }),
            this.db.orderItem.findMany({
                where: { orderId: row.orderId },
                select: { productId: true, kind: true, qty: true, unitCost: true },
                orderBy: [{ kind: 'asc' }, { id: 'asc' }],
            }),
            this.db.orderLedger.findMany({
                where: { orderId: row.orderId, epoch: row.epoch, userId: row.userId },
                orderBy: [{ account: 'asc' }, { id: 'asc' }],
            }),
        ]);
        base.orderStatus =
            order?.payment === 'refunded' ? 'delivered' : (order?.status ?? null);
        base.orderType = order?.type ?? null;
        base.countryId = order?.countryId ?? null;
        base.fees = fees.map((f) => ({
            feeKey: f.feeKey,
            label: f.label,
            amount: f.amount.toFixed(2),
        }));
        base.costLines = items.map((it) => ({
            productId: it.productId,
            kind: it.kind,
            qty: it.qty,
            unitCost: it.unitCost.toFixed(2),
            lineCost: it.unitCost.mul(new D(it.qty)).toFixed(2),
        }));
        base.ledger = ledger.map((l) => ({
            account: l.account,
            reason: l.reason,
            amount: l.amount.toFixed(2),
            baseAmount: l.baseAmount.toFixed(2),
        }));
        const oldEpoch = order != null && order.epoch !== row.epoch;
        const settleRows = ledger.filter((l) => l.reason === 'settle' && l.userId === row.userId);
        const sumAcct = (account) => settleRows
            .filter((l) => l.account === account)
            .reduce((s, l) => s.add(l.amount), ZERO);
        if (order && oldEpoch) {
            const primaryNet = sumAcct('marketer_primary');
            const liftNet = sumAcct('marketer_lift');
            const feesOwed = sumAcct('fees').negated();
            const returnedShape = primaryNet.isZero() && feesOwed.gt(0);
            const opLegs = order.type === 'drop_shipping' && primaryNet.gt(0)
                ? D.max(ZERO, order.primaryTotal.sub(order.primaryCostTotal).sub(primaryNet))
                : ZERO;
            if (primaryNet.gt(0))
                base.orderStatus = 'delivered';
            else if (returnedShape)
                base.orderStatus = 'returned';
            base.breakdown = {
                primaryTotal: order.primaryTotal.toFixed(2),
                primaryCostTotal: order.primaryCostTotal.toFixed(2),
                deliveryFee: opLegs.toFixed(2),
                callcenterFee: '0.00',
                deliveryLegFee: opLegs.toFixed(2),
                rtoFee: returnedShape ? feesOwed.toFixed(2) : '0.00',
                primaryNet: primaryNet.toFixed(2),
                liftTotal: order.liftTotal.toFixed(2),
                liftCostTotal: order.liftCostTotal.toFixed(2),
                liftProfit: order.liftTotal.sub(order.liftCostTotal).toFixed(2),
                marketerLiftNet: liftNet.toFixed(2),
                liftFeesTotal: '0.00',
                liftNetAfterFees: liftNet.toFixed(2),
                companyLiftNet: '0.00',
                freeGiftCost: order.freeGiftCost.toFixed(2),
                feesTotal: returnedShape ? '0.00' : feesOwed.toFixed(2),
                payout: settleRows
                    .filter((l) => l.userId === row.userId)
                    .reduce((s, l) => s.add(l.amount), ZERO)
                    .toFixed(2),
                exchangeRate: order.exchangeRate.toFixed(6),
            };
        }
        else if (order) {
            const primaryNet = order.marketerPrimaryNet ?? ZERO;
            const liftNet = order.marketerLiftNet ?? ZERO;
            const feesTotal = order.feesTotal ?? ZERO;
            const liftFees = fees
                .filter((f) => f.feeKey === 'order.upsell' || f.feeKey === 'order.crosssell')
                .reduce((s, f) => s.add(f.amount), ZERO);
            base.breakdown = {
                primaryTotal: order.primaryTotal.toFixed(2),
                primaryCostTotal: order.primaryCostTotal.toFixed(2),
                deliveryFee: order.deliveryFee.add(order.callcenterFee).toFixed(2),
                callcenterFee: order.callcenterFee.toFixed(2),
                deliveryLegFee: order.deliveryFee.toFixed(2),
                rtoFee: order.rtoFee.toFixed(2),
                primaryNet: primaryNet.toFixed(2),
                liftTotal: order.liftTotal.toFixed(2),
                liftCostTotal: order.liftCostTotal.toFixed(2),
                liftProfit: order.liftTotal.sub(order.liftCostTotal).toFixed(2),
                marketerLiftNet: liftNet.toFixed(2),
                liftFeesTotal: liftFees.toFixed(2),
                liftNetAfterFees: liftNet.sub(liftFees).toFixed(2),
                companyLiftNet: (order.companyLiftNet ?? ZERO).toFixed(2),
                freeGiftCost: order.freeGiftCost.toFixed(2),
                feesTotal: feesTotal.toFixed(2),
                payout: primaryNet.add(liftNet).sub(feesTotal).toFixed(2),
                exchangeRate: order.exchangeRate.toFixed(6),
            };
        }
        const snap = row.correction;
        if (snap?.mode === 'order' && snap.breakdown) {
            base.breakdown = snap.breakdown;
            base.costLines = snap.costLines ?? [];
            base.fees = snap.fees ?? [];
        }
        if (viewer.canViewAll && row.status !== 'rejected' && base.breakdown) {
            const d = (0, wallet_correction_calc_1.buildOrderDraft)({
                breakdown: base.breakdown,
                costLines: base.costLines,
                fees: base.fees,
                targetPayout: row.grossSrc?.toFixed(2) ?? null,
            });
            base.correctionDraft = { mode: 'order', amountSrc: null, ...d };
        }
        return base;
    }
    async balanceAround(row) {
        let after;
        let change;
        const journaled = await this.db.walletJournal.findFirst({
            where: { walletTxnId: row.id },
            orderBy: { id: 'desc' },
        });
        if (journaled) {
            after = journaled.balanceAfterBase;
            change = journaled.deltaBase;
        }
        else {
            const anchor = await this.db.walletJournal.findFirst({
                where: { userId: row.userId, event: 'opening' },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            });
            const later = await this.db.walletTxn.aggregate({
                where: {
                    userId: row.userId,
                    status: 'approved',
                    OR: [
                        { createdAt: { gt: row.createdAt } },
                        { createdAt: row.createdAt, id: { gt: row.id } },
                    ],
                    ...(anchor ? { AND: [{ createdAt: { lt: anchor.createdAt } }] } : {}),
                },
                _sum: { grossBase: true },
            });
            const base = anchor
                ? anchor.balanceAfterBase
                : ((await this.db.walletRollup.findUnique({
                    where: { userId: row.userId },
                }))?.withdrawnBase ?? ZERO);
            after = base.sub(later._sum.grossBase ?? ZERO);
            change = row.status === 'approved' ? row.grossBase : ZERO;
        }
        const before = after.sub(change);
        const usd = row.currencyCode && row.currencyCode !== 'USD';
        const rate = usd && row.grossSrc && !row.grossBase.isZero()
            ? row.grossSrc.div(row.grossBase)
            : null;
        const local = (v) => rate ? v.mul(rate).toFixed(2) : null;
        return {
            beforeBase: before.toFixed(2),
            afterBase: after.toFixed(2),
            changeBase: change.toFixed(2),
            beforeSrc: local(before),
            afterSrc: local(after),
            changeSrc: local(change),
            currencyCode: rate ? (row.currencyCode ?? null) : null,
        };
    }
    async paymentDetail(viewer, txnId) {
        const p = await this.db.walletInvoicePayment.findUnique({
            where: { walletTxnId: txnId },
        });
        if (!p)
            return null;
        let decidedByLabel = null;
        if (p.decidedBy != null) {
            const canViewPii = viewer.canViewAll &&
                (await this.authz.hasAll(viewer.id, ['users.viewPii']));
            const u = await this.db.users.findUnique({
                where: { id: p.decidedBy },
                select: { id: true, username: true },
            });
            decidedByLabel = u ? (0, merchant_ref_1.merchantRef)(u.id, u.username, canViewPii) : null;
        }
        const since = p.decidedAt ?? p.createdAt;
        const live = p.status === 'approved';
        const deadline = live ? (0, payment_edit_1.paymentEditDeadline)(since) : null;
        const canEdit = live &&
            viewer.canViewAll &&
            deadline != null &&
            Date.now() <= deadline.getTime() &&
            (await this.authz.hasAll(viewer.id, ['wallet.invoices.settle']));
        return {
            paymentId: p.id.toString(),
            bankAccountId: p.bankAccountId?.toString() ?? null,
            bankLabel: p.bankNameSnap
                ? (0, bank_fields_1.bankLabel)(p.bankNameSnap, p.fieldsSnap)
                : null,
            canEdit,
            editableUntil: deadline,
            direction: p.direction,
            source: p.source,
            note: p.note ?? null,
            proofUrl: p.proofPath ?? null,
            currencyCode: p.currencyCode,
            amountSrc: p.amountSrc.toFixed(2),
            amountBase: p.amountBase.toFixed(2),
            requestedAt: p.createdAt,
            decidedAt: p.decidedAt ?? null,
            decidedByLabel,
        };
    }
    async resolveInvoiceView(userId, withdrawnBase) {
        const outstandingBase = withdrawnBase.negated();
        const groups = await this.db.walletTxn.groupBy({
            by: ['currencyCode'],
            where: { userId, status: 'approved', currencyCode: { not: null } },
            _sum: { grossBase: true, grossSrc: true },
        });
        const only = groups[0];
        const currency = only?.currencyCode;
        if (groups.length !== 1 || !currency) {
            return { amount: outstandingBase.toFixed(2), currency: 'USD' };
        }
        const base = only._sum.grossBase ?? ZERO;
        const src = only._sum.grossSrc ?? ZERO;
        const rate = base.isZero() || src.isZero() ? new D(1) : src.div(base).abs();
        return {
            amount: outstandingBase.mul(rate).toFixed(2),
            currency,
        };
    }
    async localViewOfTxns(userId, status, base) {
        const usd = { amount: base.toFixed(2), currency: 'USD' };
        if (base.isZero())
            return usd;
        const groups = await this.db.walletTxn.groupBy({
            by: ['currencyCode'],
            where: { userId, status, currencyCode: { not: null } },
            _sum: { grossBase: true, grossSrc: true },
        });
        const only = groups[0];
        if (groups.length !== 1 || !only?.currencyCode)
            return usd;
        const b = only._sum.grossBase ?? ZERO;
        const s = only._sum.grossSrc ?? ZERO;
        const rate = b.isZero() || s.isZero() ? new D(1) : s.div(b).abs();
        return { amount: base.mul(rate).toFixed(2), currency: only.currencyCode };
    }
    async lifetime(userId, ver) {
        const doc = await (0, stamped_1.getOrLoadStamped)(this.cache, (0, wallet_cache_1.walletLifetimeKey)(userId), wallet_cache_1.WALLET_LIFETIME_TTL, async () => {
            const [fees] = await this.cache.mgetStrings([`ver:${(0, wallet_cache_1.walletFeesNs)(userId)}`]);
            return `${ver}.${fees ?? '0'}.c`;
        }, async () => {
            const [w, f, c] = await Promise.all([
                this.totalWithdrawn(userId),
                this.totalFees(userId),
                this.totalCommission(userId),
            ]);
            return {
                w: { base: w.base.toFixed(2), local: w.local },
                f: { base: f.base.toFixed(2), local: f.local },
                c: { base: c.base.toFixed(2), local: c.local },
            };
        });
        return {
            withdrawals: { base: new D(doc.w.base), local: doc.w.local },
            fees: { base: new D(doc.f.base), local: doc.f.local },
            commission: { base: new D(doc.c.base), local: doc.c.local },
        };
    }
    async totalCommission(userId) {
        const groups = await this.db.walletTxn.groupBy({
            by: ['currencyCode'],
            where: { userId, kind: 'commission', status: 'approved' },
            _sum: { grossBase: true, grossSrc: true },
        });
        const base = groups.reduce((s, g) => s.add(g._sum.grossBase ?? ZERO), ZERO);
        const only = groups[0];
        const local = groups.length === 1 && only?.currencyCode && !base.isZero()
            ? {
                amount: (only._sum.grossSrc ?? ZERO).toFixed(2),
                currency: only.currencyCode,
            }
            : { amount: base.toFixed(2), currency: 'USD' };
        return { base, local };
    }
    async totalWithdrawn(userId) {
        const groups = await this.db.walletTxn.groupBy({
            by: ['currencyCode'],
            where: { userId, kind: 'payout', status: 'approved', grossBase: { lt: 0 } },
            _sum: { grossBase: true, grossSrc: true },
        });
        const base = groups
            .reduce((s, g) => s.add(g._sum.grossBase ?? ZERO), ZERO)
            .negated();
        const only = groups[0];
        const local = groups.length === 1 && only?.currencyCode && !base.isZero()
            ? {
                amount: (only._sum.grossSrc ?? ZERO).negated().toFixed(2),
                currency: only.currencyCode,
            }
            : { amount: base.toFixed(2), currency: 'USD' };
        return { base, local };
    }
    async totalFees(userId) {
        const rows = await this.db.$queryRaw `SELECT o.currency_code AS currency_code,
             SUM(l.amount) AS amount,
             SUM(l.base_amount) AS base_amount
        FROM order_ledger l
        JOIN orders o ON o.id = l.order_id
       WHERE l.user_id = ${userId} AND l.account = 'fees'
       GROUP BY o.currency_code`;
        const ops = await this.db.$queryRaw `SELECT currency_code,
             SUM(IF(fee_payer_id IS NULL, delivery_fee + callcenter_fee, 0) + primary_cost_total + lift_cost_total + free_gift_cost + COALESCE(company_lift_net, 0)) AS amount,
             SUM(ROUND((IF(fee_payer_id IS NULL, delivery_fee + callcenter_fee, 0) + primary_cost_total + lift_cost_total + free_gift_cost + COALESCE(company_lift_net, 0)) / exchange_rate, 2)) AS base_amount
        FROM orders
       WHERE merchant_id = ${userId} AND deleted_at IS NULL
         AND type = 'drop_shipping' AND fee_profile_id IS NULL
         AND status = 'delivered' AND finance_settled_at IS NOT NULL
         AND exchange_rate > 0
       GROUP BY currency_code`;
        const byCur = new Map();
        const storeFees = await this.db.walletTxn.aggregate({
            where: { userId, kind: 'store_fee', status: 'approved' },
            _sum: { grossBase: true },
        });
        const sf = (storeFees._sum.grossBase ?? ZERO).negated();
        if (!sf.isZero())
            byCur.set('USD', { amount: sf, base: sf });
        for (const r of rows) {
            const prev = byCur.get(r.currency_code) ?? { amount: ZERO, base: ZERO };
            byCur.set(r.currency_code, { amount: prev.amount.add(new D(r.amount ?? 0).negated()), base: prev.base.add(new D(r.base_amount ?? 0).negated()) });
        }
        for (const r of ops) {
            const cur = byCur.get(r.currency_code) ?? { amount: ZERO, base: ZERO };
            byCur.set(r.currency_code, {
                amount: cur.amount.add(new D(r.amount ?? 0)),
                base: cur.base.add(new D(r.base_amount ?? 0)),
            });
        }
        const base = [...byCur.values()].reduce((s, v) => s.add(v.base), ZERO);
        const only = byCur.size === 1 ? [...byCur.entries()][0] : null;
        const local = only && !base.isZero()
            ? { amount: only[1].amount.toFixed(2), currency: only[0] }
            : { amount: base.toFixed(2), currency: 'USD' };
        return { base, local };
    }
    async dispatchedCount(viewer, forUserId) {
        return this.db.order.count({
            where: { merchantId: this.resolveTarget(viewer, forUserId), status: 'dip' },
        });
    }
    async dispatched(viewer, forUserId, badgesFor) {
        const orders = await this.db.order.findMany({
            where: { merchantId: this.resolveTarget(viewer, forUserId), status: 'dip' },
            orderBy: { id: 'desc' },
            select: { id: true, currencyCode: true, grandTotal: true, finalTotal: true },
        });
        const rows = [];
        const sums = new Map();
        for (let i = 0; i < orders.length; i += DISPATCHED_BATCH) {
            const batch = orders.slice(i, i + DISPATCHED_BATCH);
            const badges = await badgesFor(batch.map((o) => o.id));
            for (const o of batch) {
                const cod = o.finalTotal ?? o.grandTotal;
                const badge = badges.get(o.id.toString());
                const fees = !badge
                    ? ZERO
                    : badge.kind === 'fees'
                        ? new D(badge.amount)
                        : cod.sub(badge.amount);
                rows.push({
                    orderId: o.id.toString(),
                    currencyCode: o.currencyCode,
                    cod: cod.toFixed(2),
                    fees: fees.toFixed(2),
                });
                const t = sums.get(o.currencyCode) ?? { count: 0, cod: ZERO, fees: ZERO };
                sums.set(o.currencyCode, {
                    count: t.count + 1,
                    cod: t.cod.add(cod),
                    fees: t.fees.add(fees),
                });
            }
        }
        return {
            rows,
            totals: [...sums]
                .map(([currencyCode, t]) => ({
                currencyCode,
                count: t.count,
                cod: t.cod.toFixed(2),
                fees: t.fees.toFixed(2),
            }))
                .sort((x, y) => x.currencyCode.localeCompare(y.currencyCode)),
        };
    }
    async countries(viewer, forUserId) {
        const scoped = !viewer.canViewAll
            ? this.resolveTarget(viewer, forUserId)
            : forUserId
                ? this.resolveTarget(viewer, forUserId)
                : null;
        return (0, stamped_1.getOrLoadStamped)(this.cache, `wallet:countries2:${scoped ?? 'all'}`, wallet_cache_1.WALLET_LIST_TTL, (0, stamped_1.nsStamp)(this.cache, wallet_cache_1.WALLET_STAMP_NS), async () => {
            const rows = scoped === null
                ? await this.db.$queryRaw `SELECT DISTINCT c.id, c.code, c.name_en, c.name_ar
                 FROM wallet_txn t
                 JOIN orders o ON o.id = t.order_id
                 JOIN countries c ON c.id = o.country_id
                 ORDER BY c.name_en`
                : await this.db.$queryRaw `SELECT DISTINCT c.id, c.code, c.name_en, c.name_ar
                 FROM wallet_txn t
                 JOIN orders o ON o.id = t.order_id
                 JOIN countries c ON c.id = o.country_id
                 WHERE t.user_id = ${scoped}
                 ORDER BY c.name_en`;
            return rows.map((r) => ({
                id: Number(r.id),
                code: r.code,
                nameEn: r.name_en,
                nameAr: r.name_ar,
            }));
        });
    }
    async invalidateOverview(userId) {
        await this.cache.del((0, wallet_cache_1.walletOverviewKey)(userId));
    }
    async invalidateLists() {
        await this.cache.bumpVersion(wallet_cache_1.WALLET_LIST_NS);
        await this.cache.bumpVersion(invoices_cache_1.INVOICES_LIST_NS);
    }
    async paymentsFor(rows) {
        const ids = rows.filter((r) => r.kind === 'payout').map((r) => r.id);
        if (ids.length === 0)
            return new Map();
        const pays = await this.db.walletInvoicePayment.findMany({
            where: { walletTxnId: { in: ids } },
            select: {
                walletTxnId: true,
                direction: true,
                note: true,
                proofPath: true,
            },
        });
        return new Map(pays.map((p) => [
            String(p.walletTxnId),
            { direction: p.direction, note: p.note, proofPath: p.proofPath },
        ]));
    }
    async feesByRow(rows) {
        const ids = [
            ...new Set(rows.map((r) => r.orderId).filter((x) => x != null)),
        ].map((x) => BigInt(x));
        const out = new Map();
        const orders = new Map();
        if (ids.length === 0)
            return { fees: out, orders };
        const [fees, ords] = await Promise.all([
            this.db.orderFee.findMany({
                where: { orderId: { in: ids } },
                select: { orderId: true, epoch: true, feeKey: true, amount: true },
            }),
            this.db.order.findMany({
                where: { id: { in: ids } },
                select: {
                    id: true,
                    type: true,
                    status: true,
                    financeSettledAt: true,
                    primaryCostTotal: true,
                    liftCostTotal: true,
                    freeGiftCost: true,
                    companyLiftNet: true,
                    deliveryFee: true,
                    callcenterFee: true,
                    rtoFee: true,
                },
            }),
        ]);
        for (const o of ords) {
            orders.set(o.id.toString(), {
                cost: productCostOf(o),
                company: companyShareOf(o),
                delivery: o.deliveryFee.add(o.callcenterFee),
                rto: o.rtoFee,
            });
        }
        for (const f of fees) {
            const k = `${f.orderId}:${f.epoch}`;
            const m = out.get(k) ?? new Map();
            m.set(f.feeKey, (m.get(f.feeKey) ?? ZERO).add(f.amount));
            out.set(k, m);
        }
        return { fees: out, orders };
    }
    async orderMoneyFor(rows) {
        const ids = [
            ...new Set(rows.map((r) => r.orderId).filter((x) => x != null)),
        ];
        if (ids.length === 0)
            return new Map();
        const orders = await this.db.order.findMany({
            where: { id: { in: ids } },
            select: {
                id: true,
                grandTotal: true,
                primaryTotal: true,
                feesTotal: true,
                deliveryFee: true,
                callcenterFee: true,
                rtoFee: true,
                type: true,
                financeSettledAt: true,
                primaryCostTotal: true,
                liftCostTotal: true,
                freeGiftCost: true,
                companyLiftNet: true,
                reference: true,
                status: true,
                financeManaged: true,
                payment: true,
            },
        });
        return new Map(orders.map((o) => [
            o.id.toString(),
            {
                cod: o.grandTotal.toFixed(2),
                primary: o.primaryTotal.toFixed(2),
                fees: (o.feesTotal ?? ZERO)
                    .add(o.deliveryFee)
                    .add(o.callcenterFee)
                    .add(o.rtoFee)
                    .add(costOf(o))
                    .toFixed(2),
                reference: o.reference ?? null,
                status: o.status,
                refunded: o.payment === 'refunded',
                codCounts: o.status === 'delivered' && o.financeManaged && o.payment === 'paid',
            },
        ]));
    }
    toRow(r, userLabel = null, money = new Map(), pays = new Map()) {
        const m = r.orderId != null && r.kind !== 'commission'
            ? money.get(r.orderId.toString())
            : undefined;
        const pay = pays.get(r.id.toString());
        const docType = r.grossBase.isNegative()
            ? wallet_models_1.WalletDocTypeGql.invoice
            : wallet_models_1.WalletDocTypeGql.payout;
        return {
            id: r.id.toString(),
            kind: r.kind,
            docType,
            label: WalletService_1.labelFor(r.kind, docType, r.orderId?.toString() ?? null, pay?.direction ?? null, m?.status ?? null, r.sourceUserId?.toString() ?? null),
            status: r.status,
            userId: r.userId.toString(),
            userLabel,
            orderId: r.orderId?.toString() ?? null,
            epoch: r.epoch ?? null,
            grossBase: r.grossBase.toFixed(2),
            grossSrc: r.grossSrc?.toFixed(2) ?? null,
            currencyCode: r.currencyCode ?? null,
            orderStatus: r.kind === 'refund'
                ? 'refunded'
                : m?.refunded && r.kind === 'order'
                    ? 'delivered'
                    : (m?.status ?? null),
            codAmount: m?.cod ?? null,
            primaryTotal: m?.primary ?? null,
            feesTotal: r.kind === 'store_fee' || r.kind === 'agency_fee'
                ? r.grossBase.negated().toFixed(2)
                : (m?.fees ?? null),
            orderReference: m?.reference ?? null,
            codCounts: m?.codCounts ?? false,
            proofUrl: pay?.proofPath ?? null,
            note: pay ? (pay.note ?? null) : (r.note ?? null),
            createdAt: r.createdAt,
            decidedAt: r.decidedAt ?? null,
        };
    }
    static hydratePage(page) {
        for (const r of page.rows) {
            r.createdAt = new Date(r.createdAt);
            r.decidedAt =
                r.decidedAt == null ? null : new Date(r.decidedAt);
        }
        return page;
    }
    static labelFor(kind, docType, orderId, paymentDirection = null, orderStatus = null, sourceUserId = null) {
        if (kind === 'store_fee')
            return 'Store fee';
        if (kind === 'agency_fee') {
            return `Fees of order #${orderId ?? '—'} (merchant #${sourceUserId ?? '—'})`;
        }
        if (kind === 'commission') {
            return `Affiliate commission — order #${orderId ?? '—'} (merchant #${sourceUserId ?? '—'})`;
        }
        if (paymentDirection === 'withdrawal')
            return 'Withdrawn Request';
        if (paymentDirection === 'invoice')
            return 'Invoice Payment';
        if (kind === 'refund')
            return `Refunded order #${orderId ?? '—'}`;
        if (kind !== 'order') {
            return kind.charAt(0).toUpperCase() + kind.slice(1);
        }
        if (orderStatus === 'returned' && docType === wallet_models_1.WalletDocTypeGql.invoice) {
            return `Returned order #${orderId ?? '—'} (fees)`;
        }
        const verb = docType === wallet_models_1.WalletDocTypeGql.invoice ? 'Invoice' : 'Payout';
        return `${verb} of order #${orderId ?? '—'}`;
    }
    static categoryWhere(c) {
        const noPayment = { invoicePayment: { is: null } };
        switch (c) {
            case wallet_models_1.WalletCategoryGql.delivered:
                return {
                    kind: 'order',
                    OR: [
                        { order: { is: { status: 'delivered' } } },
                        { grossBase: { gt: 0 }, order: { is: { status: 'returned' } } },
                    ],
                };
            case wallet_models_1.WalletCategoryGql.returned:
                return {
                    kind: 'order',
                    grossBase: { lt: 0 },
                    order: { is: { status: 'returned' } },
                };
            case wallet_models_1.WalletCategoryGql.refunded:
                return { kind: 'refund' };
            case wallet_models_1.WalletCategoryGql.other_order:
                return {
                    kind: 'order',
                    order: { is: { status: { notIn: ['delivered', 'returned'] } } },
                };
            case wallet_models_1.WalletCategoryGql.withdrawal:
                return { invoicePayment: { is: { direction: 'withdrawal' } } };
            case wallet_models_1.WalletCategoryGql.invoice_payment:
                return { invoicePayment: { is: { direction: 'invoice' } } };
            case wallet_models_1.WalletCategoryGql.adjustment:
                return { kind: 'adjustment', ...noPayment };
            case wallet_models_1.WalletCategoryGql.payout:
                return { kind: 'payout', ...noPayment };
        }
    }
    static categoryFromText(t) {
        const s = t.toLowerCase();
        if (s.startsWith('withdraw'))
            return wallet_models_1.WalletCategoryGql.withdrawal;
        if (s.startsWith('refund'))
            return wallet_models_1.WalletCategoryGql.refunded;
        if (s.startsWith('return'))
            return wallet_models_1.WalletCategoryGql.returned;
        if (s.startsWith('deliver'))
            return wallet_models_1.WalletCategoryGql.delivered;
        if (s.startsWith('invoice pay'))
            return wallet_models_1.WalletCategoryGql.invoice_payment;
        if (s.startsWith('adjust'))
            return wallet_models_1.WalletCategoryGql.adjustment;
        return null;
    }
    resolveTarget(viewer, forUserId) {
        if (!forUserId)
            return viewer.id;
        let want;
        try {
            want = BigInt(forUserId);
        }
        catch {
            throw app_exception_1.AppException.validation('Bad user id.');
        }
        if (viewer.canViewAll)
            return want;
        if (want === viewer.id)
            return want;
        if (viewer.agencyIds) {
            if (viewer.agencyIds.some((i) => i === want))
                return want;
            throw app_exception_1.AppException.notFound('That wallet no longer exists.');
        }
        return viewer.id;
    }
    buildWhere(userId, args) {
        const w = userId === null ? {} : { userId };
        if (args.status)
            w.status = args.status;
        if (args.kind)
            w.kind = args.kind;
        if (args.currencyCode)
            w.currencyCode = args.currencyCode.toUpperCase();
        const and = [];
        let category = args.category;
        const ref = args.orderRef?.trim();
        if (ref) {
            w.orderId = /^\d{1,15}$/.test(ref) ? BigInt(ref) : BigInt(0);
        }
        const term = args.search?.trim();
        if (term) {
            const ids = term.split(/[\s,;]+/).map((x) => x.replace(/^#/, ''));
            if (ids.every((x) => /^\d{1,15}$/.test(x))) {
                and.push({ orderId: { in: ids.map((x) => BigInt(x)) } });
            }
            else {
                const hit = WalletService_1.categoryFromText(term);
                if (hit && (!category || category === hit))
                    category = hit;
                else if (hit)
                    and.push({ id: BigInt(0) });
                else
                    and.push({ note: { contains: term } });
            }
        }
        if (category)
            and.push(WalletService_1.categoryWhere(category));
        if (args.orderIds?.length) {
            const ids = args.orderIds
                .map((x) => x.trim())
                .filter((x) => /^\d{1,15}$/.test(x))
                .map((x) => BigInt(x));
            w.orderId = { in: ids.length ? ids : [BigInt(0)] };
        }
        if (args.countryIds?.length) {
            and.push({ order: { is: { countryId: { in: args.countryIds } } } });
        }
        if (args.ids?.length) {
            const ids = args.ids.filter((x) => /^\d{1,20}$/.test(x)).map((x) => BigInt(x));
            and.push({ id: { in: ids.length ? ids : [BigInt(0)] } });
        }
        if (and.length)
            w.AND = and;
        const amount = {};
        if (args.minAmount)
            amount.gte = new D(args.minAmount);
        if (args.maxAmount)
            amount.lte = new D(args.maxAmount);
        if (args.docType === wallet_models_1.WalletDocTypeGql.payout)
            amount.gt = new D(0);
        if (args.docType === wallet_models_1.WalletDocTypeGql.invoice)
            amount.lt = new D(0);
        if (Object.keys(amount).length > 0)
            w.grossBase = amount;
        const win = (0, admin_util_1.resolveDateWindow)(args.datePreset ?? admin_args_1.DatePreset.all, args.dateFrom ?? undefined, args.dateTo ?? undefined);
        if (win.gte || win.lt) {
            w.createdAt = {
                ...(win.gte ? { gte: win.gte } : {}),
                ...(win.lt ? { lt: win.lt } : {}),
            };
        }
        return w;
    }
};
exports.WalletService = WalletService;
exports.WalletService = WalletService = WalletService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService])
], WalletService);
//# sourceMappingURL=wallet.service.js.map