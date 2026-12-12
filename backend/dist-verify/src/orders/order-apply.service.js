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
var OrderApplyService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderApplyService = void 0;
exports.awaitsPayment = awaitsPayment;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const fee_options_1 = require("../finance/fee-options");
const order_status_1 = require("./order-status");
const drop_phases_1 = require("./drop-phases");
const order_money_1 = require("./order-money");
const stock_band_service_1 = require("../notifications/stock-band.service");
const wallet_write_service_1 = require("../wallet/wallet-write.service");
const sku_list_store_1 = require("../sku-list/sku-list.store");
const D = generated_1.Prisma.Decimal;
function money(v) {
    return v.toDecimalPlaces(2, D.ROUND_HALF_UP);
}
function toBase(amount, exchangeRate) {
    return exchangeRate.isZero()
        ? money(amount)
        : money(amount.div(exchangeRate));
}
function awaitsPayment(o) {
    return (o.status === 'delivered' && o.financeManaged && o.payment === 'unpaid');
}
const DUPLICATE_KEY = 'P2002';
const EMPTY_OUTCOME = { staged: [], warnings: [] };
let OrderApplyService = class OrderApplyService {
    static { OrderApplyService_1 = this; }
    db;
    stockBands;
    wallet;
    static logger = new common_1.Logger(OrderApplyService_1.name);
    constructor(db, stockBands, wallet) {
        this.db = db;
        this.stockBands = stockBands;
        this.wallet = wallet;
    }
    async claimPhase(tx, order, phase, actorId) {
        try {
            await tx.orderPhaseApplied.create({
                data: { orderId: order.id, epoch: order.epoch, phase, actorId },
            });
            return true;
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === DUPLICATE_KEY) {
                return false;
            }
            throw e;
        }
    }
    async readStockGate(tx, orderId) {
        const [row] = await tx.$queryRaw `
      SELECT stock_applied_at FROM orders WHERE id = ${orderId} FOR UPDATE
    `;
        const moves = await tx.orderStockMove.groupBy({
            by: ['skuId'],
            where: { orderId },
            _sum: { qty: true },
        });
        const nets = moves.map((m) => ({
            skuId: m.skuId,
            net: m._sum.qty ?? 0,
        }));
        return {
            appliedAt: row?.stock_applied_at ?? null,
            unitsOut: nets.reduce((n, x) => (x.net < 0 ? n - x.net : n), 0),
            overReturned: nets.filter((x) => x.net > 0).map((x) => x.skuId),
            nets,
        };
    }
    refuseDrift(order, gate, what) {
        const detail = {
            orderId: order.id.toString(),
            epoch: order.epoch,
            stockAppliedAt: gate.appliedAt?.toISOString() ?? null,
            unitsOut: gate.unitsOut,
            overReturned: gate.overReturned.map((s) => s.toString()),
        };
        OrderApplyService_1.logger.error(`STOCK DRIFT on order ${order.id}: ${what} — ${JSON.stringify(detail)}`);
        throw app_exception_1.AppException.conflict("This order's stock records disagree with its stock flag, so the change " +
            'was refused to avoid creating or destroying inventory. An administrator ' +
            'must review it before it can move again.', detail);
    }
    async applyStock(tx, order, actorId, checkOnly = false) {
        if (!order.stockManaged)
            return EMPTY_OUTCOME;
        const gate = await this.readStockGate(tx, order.id);
        if (gate.overReturned.length > 0) {
            this.refuseDrift(order, gate, 'more units returned than were ever taken');
        }
        if (!gate.appliedAt && gate.unitsOut > 0) {
            this.refuseDrift(order, gate, 'units are out but stock_applied_at is NULL');
        }
        if (gate.appliedAt)
            return EMPTY_OUTCOME;
        if (!checkOnly && !(await this.claimPhase(tx, order, 'stock', actorId))) {
            return EMPTY_OUTCOME;
        }
        const lines = await tx.orderItem.findMany({
            where: { orderId: order.id },
            select: { skuId: true, qty: true },
        });
        if (lines.length === 0)
            return EMPTY_OUTCOME;
        const units = [...(0, order_money_1.unitsBySku)(lines).entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
        const skuIds = units.map(([skuId]) => skuId);
        const placeholders = skuIds.map(() => '?').join(',');
        const shelf = await tx.$queryRawUnsafe(`SELECT s.id, l.code, s.stock, s.sku_list_id FROM product_skus s
         JOIN sku_list l ON l.id = s.sku_list_id
        WHERE s.id IN (${placeholders})
        ORDER BY s.id
          FOR UPDATE OF s`, ...skuIds);
        const onShelf = new Map(shelf.map((s) => [s.id, { ...s, stock: Number(s.stock) }]));
        const short = [];
        for (const [skuId, qty] of units) {
            const row = onShelf.get(skuId);
            if (!row) {
                short.push({ code: `#${skuId}`, need: qty, have: 0 });
                continue;
            }
            if (row.stock < qty) {
                short.push({ code: row.code, need: qty, have: row.stock });
            }
        }
        if (short.length > 0) {
            const list = short
                .map((s) => `${s.code} (need ${s.need}, have ${s.have})`)
                .join(', ');
            throw app_exception_1.AppException.conflict(`Not enough stock to dispatch this order — ${list}`, {
                shortages: short.map((s) => ({
                    skuCode: s.code,
                    required: s.need,
                    available: s.have,
                })),
            });
        }
        if (checkOnly)
            return EMPTY_OUTCOME;
        const warnings = [];
        const totalDeltas = [];
        for (const [skuId, qty] of units) {
            const row = onShelf.get(skuId);
            const affected = await tx.$executeRaw `
        UPDATE product_skus
           SET stock = stock - ${qty},
               virtual_stock = GREATEST(CAST(virtual_stock AS SIGNED) - ${qty}, 0)
         WHERE id = ${skuId}
           AND stock >= ${qty}
      `;
            if (affected === 0) {
                this.refuseDrift(order, gate, `locked SKU ${row.code} refused its decrement`);
            }
            totalDeltas.push([BigInt(row.sku_list_id), -qty]);
            await tx.orderStockMove.create({
                data: {
                    orderId: order.id,
                    epoch: order.epoch,
                    skuId,
                    qty: -qty,
                    reason: 'confirm',
                    actorId,
                },
            });
            const remaining = row.stock - qty;
            const band = stock_band_service_1.StockBandService.bandOf(remaining);
            if (band === 'critical' || band === 'out') {
                warnings.push({
                    skuId: skuId.toString(),
                    skuCode: row.code,
                    remaining,
                    band,
                });
            }
        }
        await (0, sku_list_store_1.moveTotals)(tx, totalDeltas);
        await (0, sku_list_store_1.moveOfferUnits)(tx, units.map(([skuId, qty]) => [skuId, -qty]));
        await tx.order.update({
            where: { id: order.id },
            data: { stockAppliedAt: new Date() },
        });
        const staged = await this.stockBands.apply(tx, skuIds, actorId);
        return { staged, warnings, stockMoved: true };
    }
    async restoreStock(tx, order, reason, actorId) {
        if (!order.stockManaged)
            return;
        const gate = await this.readStockGate(tx, order.id);
        if (gate.overReturned.length > 0) {
            this.refuseDrift(order, gate, 'more units returned than were ever taken');
        }
        if (!gate.appliedAt) {
            if (gate.unitsOut > 0) {
                this.refuseDrift(order, gate, 'units are out but stock_applied_at is NULL');
            }
            OrderApplyService_1.logger.log(`Order ${order.id}: ${reason} restored no stock — never deducted ` +
                '(stock_applied_at is NULL)');
            return;
        }
        if (gate.unitsOut === 0) {
            OrderApplyService_1.logger.warn(`Order ${order.id}: stock_applied_at was set but no units are out — ` +
                'clearing the flag, restoring nothing.');
            await tx.order.update({
                where: { id: order.id },
                data: { stockAppliedAt: null },
            });
            return;
        }
        const outstanding = gate.nets
            .map((h) => ({ skuId: h.skuId, qty: -h.net }))
            .filter((h) => h.qty > 0)
            .sort((a, b) => (a.skuId < b.skuId ? -1 : a.skuId > b.skuId ? 1 : 0));
        const listOf = await (0, sku_list_store_1.listIdsOf)(tx, outstanding.map((o) => o.skuId));
        const totalDeltas = [];
        for (const { skuId, qty } of outstanding) {
            const listId = listOf.get(skuId);
            if (listId !== undefined)
                totalDeltas.push([listId, qty]);
            await tx.$executeRaw `
        UPDATE product_skus
           SET stock = stock + ${qty},
               virtual_stock = LEAST(virtual_stock + ${qty}, stock)
         WHERE id = ${skuId}
      `;
            await tx.orderStockMove.create({
                data: {
                    orderId: order.id,
                    epoch: order.epoch,
                    skuId,
                    qty,
                    reason,
                    actorId,
                },
            });
        }
        await (0, sku_list_store_1.moveTotals)(tx, totalDeltas);
        await (0, sku_list_store_1.moveOfferUnits)(tx, outstanding.map((o) => [o.skuId, o.qty]));
        if (outstanding.length > 0) {
            await tx.order.update({
                where: { id: order.id },
                data: { stockAppliedAt: null },
            });
            await this.stockBands.apply(tx, outstanding.map((o) => o.skuId), actorId);
        }
    }
    async accrueFee(tx, order, feeKey) {
        if (order.feeFree || order.feeProfileId === null)
            return;
        const option = (0, fee_options_1.findFeeOption)(feeKey);
        if (!option) {
            OrderApplyService_1.logger.error(`Unknown fee key "${feeKey}" — not accrued (order ${order.id})`);
            return;
        }
        const profile = await tx.profileFee.findUnique({
            where: { id: order.feeProfileId },
            select: { details: true },
        });
        if (!profile)
            return;
        const details = profile.details;
        const raw = details?.[option.group]?.[feeKey];
        if (raw === undefined)
            return;
        try {
            await tx.orderFee.create({
                data: {
                    orderId: order.id,
                    epoch: order.epoch,
                    feeKey,
                    amount: new generated_1.Prisma.Decimal(raw),
                    label: option.label,
                },
            });
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === DUPLICATE_KEY) {
                return;
            }
            throw e;
        }
    }
    async unitFeeProfileId(tx, order) {
        if (order.feeProfileId !== null)
            return order.feeProfileId;
        if (order.type !== 'drop_shipping')
            return null;
        if (order.dropProfileId)
            return order.dropProfileId;
        const o = await tx.order.findUnique({
            where: { id: order.id },
            select: { integrationId: true },
        });
        if (o?.integrationId) {
            const i = await tx.integration.findUnique({
                where: { id: o.integrationId },
                select: { feeProfileId: true },
            });
            if (i)
                return i.feeProfileId;
        }
        const p = await tx.profileFee.findFirst({
            where: { operation: 'dropshipping', countryId: order.countryId },
            orderBy: [{ public: 'desc' }, { id: 'asc' }],
            select: { id: true },
        });
        return p?.id ?? null;
    }
    async accrueUnitFee(tx, order, feeKey, qty) {
        if (order.feeFree)
            return;
        const profileId = await this.unitFeeProfileId(tx, order);
        if (profileId === null || qty <= 0)
            return;
        const option = (0, fee_options_1.findFeeOption)(feeKey);
        if (!option) {
            OrderApplyService_1.logger.error(`Unknown fee key "${feeKey}" — not accrued (order ${order.id})`);
            return;
        }
        const profile = await tx.profileFee.findUnique({
            where: { id: profileId },
            select: { details: true },
        });
        if (!profile)
            return;
        const details = profile.details;
        const raw = details?.[option.group]?.[feeKey];
        if (raw === undefined)
            return;
        try {
            await tx.orderFee.create({
                data: {
                    orderId: order.id,
                    epoch: order.epoch,
                    feeKey,
                    amount: new generated_1.Prisma.Decimal(raw).mul(qty),
                    label: option.label,
                },
            });
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === DUPLICATE_KEY) {
                return;
            }
            throw e;
        }
    }
    async accruePerEventFee(tx, order, feeKey) {
        if (order.feeFree || order.feeProfileId === null)
            return;
        const option = (0, fee_options_1.findFeeOption)(feeKey);
        if (!option) {
            OrderApplyService_1.logger.error(`Unknown fee key "${feeKey}" — not accrued (order ${order.id})`);
            return;
        }
        const profile = await tx.profileFee.findUnique({
            where: { id: order.feeProfileId },
            select: { details: true },
        });
        if (!profile)
            return;
        const details = profile.details;
        const raw = details?.[option.group]?.[feeKey];
        if (raw === undefined)
            return;
        const rate = new generated_1.Prisma.Decimal(raw);
        const { id: orderId, epoch } = order;
        const label = option.label;
        await tx.$executeRaw `
      INSERT INTO order_fees (order_id, epoch, fee_key, amount, label)
      VALUES (${orderId}, ${epoch}, ${feeKey}, ${rate}, ${label})
      ON DUPLICATE KEY UPDATE amount = amount + ${rate}
    `;
    }
    async payerOf(tx, order) {
        if (order.feePayerId !== undefined)
            return order.feePayerId;
        const row = await tx.order.findUnique({
            where: { id: order.id },
            select: { feePayerId: true },
        });
        return row?.feePayerId ?? null;
    }
    async settleFinance(tx, order, actorId) {
        if (!(0, order_status_1.isBillingPoint)((0, drop_phases_1.machineType)(order.type, (0, drop_phases_1.phasesOf)(order)), order.status))
            return;
        if (awaitsPayment(order))
            return;
        if (!(await this.claimPhase(tx, order, 'finance', actorId)))
            return;
        if (order.status === 'delivered' ||
            (order.status === 'confirmed' &&
                (0, drop_phases_1.machineType)(order.type, (0, drop_phases_1.phasesOf)(order)) === 'call_center')) {
            const lift = await tx.orderItem.findMany({
                where: { orderId: order.id, kind: { in: ['up_sell', 'cross_sell'] } },
                select: { kind: true, qty: true },
            });
            const units = (k) => lift.filter((i) => i.kind === k).reduce((n, i) => n + i.qty, 0);
            await this.accrueUnitFee(tx, order, 'order.upsell', units('up_sell'));
            await this.accrueUnitFee(tx, order, 'order.crosssell', units('cross_sell'));
        }
        const fees = await tx.orderFee.aggregate({
            where: { orderId: order.id, epoch: order.epoch },
            _sum: { amount: true },
        });
        const feesTotal = fees._sum.amount ?? new generated_1.Prisma.Decimal(0);
        const rows = [];
        const payerId = await this.payerOf(tx, order);
        const feeUserId = payerId ?? order.merchantId;
        const ZERO = new generated_1.Prisma.Decimal(0);
        let deliveryFee = order.deliveryFee;
        let rtoFee = order.rtoFee;
        let callcenterFee = order.callcenterFee;
        if (order.feeProfileId === null) {
            const resolved = await this.resolveShipmentFees(tx, order);
            if (order.status === 'returned') {
                deliveryFee = ZERO;
                rtoFee = resolved.rtoFee;
                callcenterFee = ZERO;
                if (!rtoFee.isZero()) {
                    rows.push({
                        orderId: order.id,
                        epoch: order.epoch,
                        userId: feeUserId,
                        account: 'fees',
                        amount: rtoFee.negated(),
                        reason: 'settle',
                    }, {
                        orderId: order.id,
                        epoch: order.epoch,
                        userId: null,
                        account: 'fees',
                        amount: rtoFee,
                        reason: 'settle',
                    });
                }
            }
            else {
                deliveryFee = resolved.deliveryFee;
                rtoFee = ZERO;
                callcenterFee = resolved.callcenterFee;
            }
        }
        if (!feesTotal.isZero()) {
            rows.push({
                orderId: order.id,
                epoch: order.epoch,
                userId: feeUserId,
                account: 'fees',
                amount: feesTotal.negated(),
                reason: 'settle',
            });
            rows.push({
                orderId: order.id,
                epoch: order.epoch,
                userId: null,
                account: 'fees',
                amount: feesTotal,
                reason: 'settle',
            });
        }
        let marketerPrimaryNet = null;
        let marketerLiftNet = null;
        let companyLiftNet = null;
        const earns = order.status !== 'returned';
        if (order.financeManaged && earns) {
            const lines = await tx.orderItem.findMany({
                where: { orderId: order.id },
                select: { kind: true, qty: true, unitCost: true, unitPrice: true },
            });
            const totals = await this.withFinalPriceLift(tx, order, (0, order_money_1.rollUp)(lines, order.primaryTotal, order.deductCost));
            const legsToMerchant = payerId === null;
            const s = (0, order_money_1.settle)({
                primaryTotal: order.primaryTotal,
                primaryCostTotal: totals.primaryCostTotal,
                deliveryFee: legsToMerchant ? deliveryFee : ZERO,
                rtoFee: legsToMerchant ? rtoFee : ZERO,
                callcenterFee: legsToMerchant ? callcenterFee : ZERO,
                liftTotal: totals.liftTotal,
                liftCostTotal: totals.liftCostTotal,
                freeGiftCost: totals.freeGiftCost,
            });
            marketerPrimaryNet = s.marketerPrimaryNet;
            marketerLiftNet = s.marketerLiftNet;
            companyLiftNet = s.companyLiftNet;
            if (payerId !== null) {
                const legs = deliveryFee.add(callcenterFee);
                if (!legs.isZero() && order.feeProfileId === null) {
                    rows.push({
                        orderId: order.id,
                        epoch: order.epoch,
                        userId: payerId,
                        account: 'fees',
                        amount: legs.negated(),
                        reason: 'settle',
                    });
                }
            }
            if (!s.marketerPrimaryNet.isZero()) {
                rows.push({
                    orderId: order.id,
                    epoch: order.epoch,
                    userId: order.merchantId,
                    account: 'marketer_primary',
                    amount: s.marketerPrimaryNet,
                    reason: 'settle',
                });
            }
            if (!s.marketerLiftNet.isZero()) {
                rows.push({
                    orderId: order.id,
                    epoch: order.epoch,
                    userId: order.merchantId,
                    account: 'marketer_lift',
                    amount: s.marketerLiftNet,
                    reason: 'settle',
                });
            }
            if (!s.companyLiftNet.isZero()) {
                rows.push({
                    orderId: order.id,
                    epoch: order.epoch,
                    userId: null,
                    account: 'company_lift',
                    amount: s.companyLiftNet,
                    reason: 'settle',
                });
            }
        }
        if (rows.length > 0) {
            await tx.orderLedger.createMany({
                data: rows.map((r) => ({
                    ...r,
                    baseAmount: toBase(new D(r.amount), order.exchangeRate),
                })),
            });
            await this.wallet.onSettled(tx, order);
            if (payerId !== null)
                await this.wallet.onAgencyFee(tx, order, payerId);
        }
        if (order.status === 'delivered') {
            await this.wallet.onCommission(tx, order);
        }
        await tx.order.update({
            where: { id: order.id },
            data: {
                financeSettledAt: new Date(),
                feesTotal,
                deliveryFee,
                rtoFee,
                callcenterFee,
                marketerPrimaryNet,
                marketerLiftNet,
                companyLiftNet,
            },
        });
    }
    async resolveShipmentFees(tx, order) {
        const ZERO = new generated_1.Prisma.Decimal(0);
        if (order.feeFree) {
            return { deliveryFee: ZERO, rtoFee: ZERO, callcenterFee: ZERO };
        }
        if (order.dropProfileId) {
            const p = await tx.profileFee.findUnique({
                where: { id: order.dropProfileId },
                select: { details: true },
            });
            const legs = (0, drop_phases_1.profileLegs)(p?.details, (0, drop_phases_1.phasesOf)(order));
            return {
                deliveryFee: new generated_1.Prisma.Decimal(legs.deliveryFee),
                rtoFee: new generated_1.Prisma.Decimal(legs.rtoFee),
                callcenterFee: new generated_1.Prisma.Decimal(legs.callcenterFee),
            };
        }
        const cf = await tx.countryFee.findUnique({
            where: { countryId: order.countryId },
            select: { deliveryFee: true, rtoFee: true, callcenterFee: true },
        });
        let deliveryFee = cf?.deliveryFee ?? ZERO;
        let rtoFee = cf?.rtoFee ?? ZERO;
        const callcenterFee = cf?.callcenterFee ?? ZERO;
        const primaries = await tx.orderItem.findMany({
            where: { orderId: order.id, kind: 'primary' },
            select: { sku: { select: { productId: true } } },
        });
        const productIds = [...new Set(primaries.map((p) => p.sku.productId))];
        if (productIds.length === 1) {
            const pco = await tx.productCountryOffer.findUnique({
                where: {
                    productId_countryId: {
                        productId: productIds[0],
                        countryId: order.countryId,
                    },
                },
                select: { deliveryFeeOverride: true, rtoFeeOverride: true },
            });
            if (pco?.deliveryFeeOverride != null)
                deliveryFee = pco.deliveryFeeOverride;
            if (pco?.rtoFeeOverride != null)
                rtoFee = pco.rtoFeeOverride;
        }
        return { deliveryFee, rtoFee, callcenterFee };
    }
    async compensationRows(tx, order, reason) {
        const nets = await tx.orderLedger.groupBy({
            by: ['userId', 'account'],
            where: { orderId: order.id },
            _sum: { amount: true, baseAmount: true },
        });
        return nets
            .filter((n) => n._sum.amount && !n._sum.amount.isZero())
            .filter((n) => reason !== 'refund' || n.account !== 'fees')
            .map((n) => ({
            orderId: order.id,
            epoch: order.epoch,
            userId: n.userId,
            account: n.account,
            amount: n._sum.amount.negated(),
            baseAmount: (n._sum.baseAmount ?? new D(0)).negated(),
            reason,
        }));
    }
    async reverseFinance(tx, order) {
        const rows = await this.compensationRows(tx, order, 'reverse');
        if (rows.length > 0) {
            await tx.orderLedger.createMany({ data: rows });
            await this.wallet.onReversed(tx, order);
        }
        else if (await this.wallet.isReferredMerchant(order.merchantId)) {
            await this.wallet.onReversed(tx, order);
        }
        await tx.order.update({
            where: { id: order.id },
            data: {
                financeSettledAt: null,
                feesTotal: null,
                deliveryFee: new generated_1.Prisma.Decimal(0),
                rtoFee: new generated_1.Prisma.Decimal(0),
                callcenterFee: new generated_1.Prisma.Decimal(0),
                marketerPrimaryNet: null,
                marketerLiftNet: null,
                companyLiftNet: null,
            },
        });
    }
    async reset(tx, order, resetTo, actorId) {
        await this.restoreStock(tx, order, 'reset', actorId);
        await this.reverseFinance(tx, order);
        await tx.order.update({
            where: { id: order.id },
            data: {
                status: resetTo,
                epoch: { increment: 1 },
                cancelReasonId: null,
                delayedTo: null,
                confirmedAt: null,
                deliveredAt: null,
                cancelledAt: null,
                returnedAt: null,
                closedAt: null,
                handledAt: resetTo === 'pending' ? null : undefined,
                wfdAt: resetTo === 'wfd' ? new Date() : null,
                shipHandledAt: null,
                dipAt: null,
                paidAt: null,
                payment: 'unpaid',
                dispatchStage: (0, order_status_1.dispatchStageOnEnter)(order.type, resetTo),
                projectedPayoutBase: null,
            },
        });
        await this.refreshProjection(tx, {
            ...order,
            status: resetTo,
            epoch: order.epoch + 1,
        });
    }
    async markPaid(tx, order, actorId) {
        if (!awaitsPayment(order))
            return false;
        const flipped = await tx.order.updateMany({
            where: {
                id: order.id,
                epoch: order.epoch,
                status: 'delivered',
                financeManaged: true,
                payment: 'unpaid',
            },
            data: { payment: 'paid', paidAt: new Date() },
        });
        if (flipped.count === 0)
            return false;
        const paidCtx = { ...order, payment: 'paid' };
        await this.settleFinance(tx, paidCtx, actorId);
        await this.refreshProjection(tx, paidCtx);
        return true;
    }
    async refund(tx, order, actorId) {
        if (order.status !== 'delivered' ||
            !order.financeManaged ||
            order.payment !== 'paid') {
            return false;
        }
        await this.wallet.assertRefundable(tx, order);
        const flipped = await tx.order.updateMany({
            where: {
                id: order.id,
                epoch: order.epoch,
                status: 'delivered',
                financeManaged: true,
                payment: 'paid',
            },
            data: { payment: 'refunded', status: 'returned', returnedAt: new Date() },
        });
        if (flipped.count === 0)
            return false;
        const refunded = {
            ...order,
            status: 'returned',
            payment: 'refunded',
        };
        const rows = await this.compensationRows(tx, order, 'refund');
        if (order.feeProfileId === null) {
            const payerRefund = (await this.payerOf(tx, order)) !== null;
            const kept = order.deliveryFee.add(order.callcenterFee);
            if (!kept.isZero()) {
                const base = toBase(kept, order.exchangeRate);
                if (!payerRefund) {
                    rows.push({
                        orderId: order.id,
                        epoch: order.epoch,
                        userId: order.merchantId,
                        account: 'fees',
                        amount: kept.negated(),
                        baseAmount: base.negated(),
                        reason: 'refund',
                    });
                }
                rows.push({
                    orderId: order.id,
                    epoch: order.epoch,
                    userId: null,
                    account: 'fees',
                    amount: kept,
                    baseAmount: base,
                    reason: 'refund',
                });
            }
        }
        if (rows.length > 0) {
            await tx.orderLedger.createMany({ data: rows });
        }
        const kept = await tx.orderLedger.aggregate({
            where: { orderId: order.id, userId: order.merchantId, account: 'fees' },
            _sum: { amount: true, baseAmount: true },
        });
        await this.wallet.onRefunded(tx, order, kept._sum.baseAmount ?? new D(0), kept._sum.amount ?? new D(0), actorId);
        await tx.order.update({
            where: { id: order.id },
            data: {
                marketerPrimaryNet: null,
                marketerLiftNet: null,
                companyLiftNet: null,
            },
        });
        await this.restoreStock(tx, refunded, 'return', actorId);
        await this.refreshProjection(tx, refunded);
        return true;
    }
    async onStatusEntered(tx, order, actorId) {
        let outcome = EMPTY_OUTCOME;
        const machine = (0, drop_phases_1.machineType)(order.type, (0, drop_phases_1.phasesOf)(order));
        const stockPoint = (0, order_status_1.stockAppliesAt)(machine);
        if (stockPoint === 'wfd' && order.status === 'wfd') {
            outcome = await this.applyStock(tx, order, actorId, true);
        }
        else if (stockPoint === 'wfd' && order.status === 'dip') {
            outcome = await this.applyStock(tx, order, actorId);
        }
        else if (order.status === stockPoint) {
            outcome = await this.applyStock(tx, order, actorId);
        }
        if (order.status === 'returned') {
            await this.restoreStock(tx, order, 'return', actorId);
            outcome = { ...outcome, stockMoved: true };
        }
        if ((0, order_status_1.isBillingPoint)(machine, order.status)) {
            await this.settleFinance(tx, order, actorId);
        }
        await this.refreshProjection(tx, order);
        return outcome;
    }
    async projectedUnitFees(tx, order, lines) {
        if (order.feeFree)
            return new D(0);
        const profileId = await this.unitFeeProfileId(tx, order);
        if (profileId === null)
            return new D(0);
        const profile = await tx.profileFee.findUnique({
            where: { id: profileId },
            select: { details: true },
        });
        const details = profile?.details;
        const qtyOf = (kind) => lines.filter((l) => l.kind === kind).reduce((s, l) => s + l.qty, 0);
        let sum = new D(0);
        for (const [key, kind] of [
            ['order.upsell', 'up_sell'],
            ['order.crosssell', 'cross_sell'],
        ]) {
            const raw = details?.call_center?.[key];
            if (raw !== undefined)
                sum = sum.add(new D(raw).mul(qtyOf(kind)));
        }
        return sum;
    }
    async withFinalPriceLift(tx, order, totals) {
        if (order.feeProfileId === null || !order.financeManaged)
            return totals;
        const row = await tx.order.findUnique({
            where: { id: order.id },
            select: { finalTotal: true },
        });
        if (!row?.finalTotal)
            return totals;
        const lift = row.finalTotal.sub(order.primaryTotal);
        return {
            ...totals,
            liftTotal: lift.isNegative() ? new generated_1.Prisma.Decimal(0) : lift,
            grandTotal: row.finalTotal,
        };
    }
    async refreshProjection(tx, order) {
        const open = order.financeManaged &&
            (order.status === 'confirmed' ||
                order.status === 'wfd' ||
                order.status === 'dip' ||
                awaitsPayment(order));
        if (!open) {
            await tx.order.updateMany({
                where: { id: order.id, projectedPayoutBase: { not: null } },
                data: { projectedPayoutBase: null },
            });
            return;
        }
        const lines = await tx.orderItem.findMany({
            where: { orderId: order.id },
            select: { kind: true, qty: true, unitCost: true, unitPrice: true },
        });
        const totals = await this.withFinalPriceLift(tx, order, (0, order_money_1.rollUp)(lines, order.primaryTotal, order.deductCost));
        let deliveryFee = order.deliveryFee;
        let callcenterFee = order.callcenterFee;
        const payerId = await this.payerOf(tx, order);
        if (order.feeProfileId === null) {
            const resolved = await this.resolveShipmentFees(tx, order);
            deliveryFee = resolved.deliveryFee;
            callcenterFee = resolved.callcenterFee;
        }
        if (payerId !== null) {
            deliveryFee = new D(0);
            callcenterFee = new D(0);
        }
        const s = (0, order_money_1.settle)({
            primaryTotal: order.primaryTotal,
            primaryCostTotal: totals.primaryCostTotal,
            deliveryFee,
            rtoFee: new D(0),
            callcenterFee,
            liftTotal: totals.liftTotal,
            liftCostTotal: totals.liftCostTotal,
            freeGiftCost: totals.freeGiftCost,
        });
        const feesAccrued = payerId !== null
            ? new D(0)
            : order.feeProfileId === null
                ? await this.projectedUnitFees(tx, order, lines)
                : ((await tx.orderFee.aggregate({
                    where: { orderId: order.id, epoch: order.epoch },
                    _sum: { amount: true },
                }))._sum.amount ?? new D(0));
        const payoutSrc = s.payout.sub(feesAccrued);
        await tx.order.update({
            where: { id: order.id },
            data: { projectedPayoutBase: toBase(payoutSrc, order.exchangeRate) },
        });
    }
};
exports.OrderApplyService = OrderApplyService;
exports.OrderApplyService = OrderApplyService = OrderApplyService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        stock_band_service_1.StockBandService,
        wallet_write_service_1.WalletWriteService])
], OrderApplyService);
//# sourceMappingURL=order-apply.service.js.map