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
exports.WalletWriteService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
const wallet_cache_1 = require("./wallet.cache");
const invoices_cache_1 = require("../invoices/invoices.cache");
const wallet_service_1 = require("./wallet.service");
const referral_index_service_1 = require("./referral-index.service");
const wallet_journal_1 = require("./wallet-journal");
const D = generated_1.Prisma.Decimal;
const DUPLICATE_KEY = 'P2002';
let WalletWriteService = class WalletWriteService {
    db;
    cache;
    activity;
    wallet;
    referrals;
    constructor(db, cache, activity, wallet, referrals) {
        this.db = db;
        this.cache = cache;
        this.activity = activity;
        this.wallet = wallet;
        this.referrals = referrals;
    }
    async onSettled(tx, order) {
        const g = await tx.orderLedger.groupBy({
            by: ['userId'],
            where: {
                orderId: order.id,
                epoch: order.epoch,
                userId: order.merchantId,
            },
            _sum: { amount: true, baseAmount: true },
        });
        const grossBase = g[0]?._sum.baseAmount ?? new D(0);
        const grossSrc = g[0]?._sum.amount ?? new D(0);
        if (grossBase.isZero())
            return;
        let txnId;
        try {
            const created = await tx.walletTxn.create({
                data: {
                    userId: order.merchantId,
                    kind: 'order',
                    orderId: order.id,
                    epoch: order.epoch,
                    grossBase,
                    grossSrc,
                    currencyCode: order.currencyCode,
                    status: 'approved',
                },
                select: { id: true },
            });
            txnId = created.id;
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === DUPLICATE_KEY) {
                return;
            }
            throw e;
        }
        await this.applyRollupDelta(tx, order.merchantId, { withdrawn: grossBase }, {
            event: 'order_settled',
            walletTxnId: txnId,
            orderId: order.id,
            epoch: order.epoch,
            deltaSrc: grossSrc,
            currencyCode: order.currencyCode,
        });
    }
    async onAgencyFee(tx, order, payerId) {
        const g = await tx.orderLedger.groupBy({
            by: ['userId'],
            where: { orderId: order.id, epoch: order.epoch, userId: payerId },
            _sum: { amount: true, baseAmount: true },
        });
        const grossBase = g[0]?._sum.baseAmount ?? new D(0);
        const grossSrc = g[0]?._sum.amount ?? new D(0);
        if (grossBase.isZero())
            return;
        let txnId;
        try {
            const created = await tx.walletTxn.create({
                data: {
                    userId: payerId,
                    kind: 'agency_fee',
                    orderId: order.id,
                    epoch: order.epoch,
                    grossBase,
                    grossSrc,
                    currencyCode: order.currencyCode,
                    sourceUserId: order.merchantId,
                    status: 'approved',
                },
                select: { id: true },
            });
            txnId = created.id;
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === DUPLICATE_KEY) {
                return;
            }
            throw e;
        }
        await this.applyRollupDelta(tx, payerId, { withdrawn: grossBase }, {
            event: 'order_settled',
            walletTxnId: txnId,
            orderId: order.id,
            epoch: order.epoch,
            deltaSrc: grossSrc,
            currencyCode: order.currencyCode,
            note: `Fees of order #${order.id} (merchant #${order.merchantId})`,
        });
    }
    async onReversed(tx, order) {
        const rows = await tx.walletTxn.findMany({
            where: {
                orderId: order.id,
                epoch: order.epoch,
                kind: { in: ['order', 'refund', 'commission', 'agency_fee'] },
                status: { not: 'rejected' },
            },
        });
        rows.sort((a, b) => {
            const am = a.userId === order.merchantId ? 0 : 1;
            const bm = b.userId === order.merchantId ? 0 : 1;
            return am - bm || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0);
        });
        for (const r of rows) {
            await tx.walletTxn.update({
                where: { id: r.id },
                data: { status: 'rejected', note: 'reset', decidedAt: new Date() },
            });
            const delta = r.status === 'approved'
                ? { withdrawn: r.grossBase.negated() }
                : { pending: r.grossBase.negated() };
            await this.applyRollupDelta(tx, r.userId, delta, {
                event: 'order_reversed',
                walletTxnId: r.id,
                orderId: r.orderId,
                epoch: r.epoch,
                deltaSrc: r.grossSrc?.negated() ?? null,
                currencyCode: r.currencyCode,
                note: 'Order reset',
            });
        }
    }
    async onCommission(tx, order) {
        const affiliateId = await this.referrals.referrerOf(order.merchantId);
        if (affiliateId == null || affiliateId === order.merchantId)
            return;
        const rate = await tx.affiliateCommissionRate.findUnique({
            where: {
                affiliateUserId_countryId: {
                    affiliateUserId: affiliateId,
                    countryId: order.countryId,
                },
            },
            select: { amount: true, upsellAmount: true, crossAmount: true },
        });
        if (!rate)
            return;
        let grossSrc = new generated_1.Prisma.Decimal(0);
        if (rate.amount && rate.amount.gt(0))
            grossSrc = grossSrc.plus(rate.amount);
        if (rate.upsellAmount || rate.crossAmount) {
            const units = await tx.orderItem.groupBy({
                by: ['kind'],
                where: { orderId: order.id, kind: { in: ['up_sell', 'cross_sell'] } },
                _sum: { qty: true },
            });
            const qty = (k) => units.find((u) => u.kind === k)?._sum.qty ?? 0;
            if (rate.upsellAmount) {
                grossSrc = grossSrc.plus(rate.upsellAmount.mul(qty('up_sell')));
            }
            if (rate.crossAmount) {
                grossSrc = grossSrc.plus(rate.crossAmount.mul(qty('cross_sell')));
            }
        }
        if (grossSrc.lte(0))
            return;
        const grossBase = grossSrc
            .div(order.exchangeRate)
            .toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
        if (grossBase.lte(0))
            return;
        let txnId;
        try {
            const created = await tx.walletTxn.create({
                data: {
                    userId: affiliateId,
                    kind: 'commission',
                    orderId: order.id,
                    epoch: order.epoch,
                    grossBase,
                    grossSrc,
                    currencyCode: order.currencyCode,
                    sourceUserId: order.merchantId,
                    status: 'approved',
                    decidedAt: new Date(),
                },
                select: { id: true },
            });
            txnId = created.id;
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === DUPLICATE_KEY) {
                return;
            }
            throw e;
        }
        await this.applyRollupDelta(tx, affiliateId, { withdrawn: grossBase }, {
            event: 'commission',
            walletTxnId: txnId,
            orderId: order.id,
            epoch: order.epoch,
            deltaSrc: grossSrc,
            currencyCode: order.currencyCode,
            note: `Affiliate commission — merchant #${order.merchantId}`,
        });
    }
    async isReferredMerchant(merchantId) {
        return (await this.referrals.referrerOf(merchantId)) !== null;
    }
    async assertRefundable(tx, order) {
        const settlement = await tx.walletTxn.findFirst({
            where: {
                orderId: order.id,
                epoch: order.epoch,
                kind: 'order',
                userId: order.merchantId,
            },
            orderBy: { revision: 'desc' },
            select: { status: true },
        });
        if (settlement && settlement.status !== 'approved') {
            throw app_exception_1.AppException.validation(`The payout of this order is ${settlement.status} in the wallet — approve it before refunding.`, { rule: 'payout_not_approved' });
        }
    }
    async onRefunded(tx, order, feesBase, feesSrc, actorId) {
        await this.assertRefundable(tx, order);
        const payout = await tx.walletTxn.findFirst({
            where: {
                orderId: order.id,
                epoch: order.epoch,
                kind: 'order',
                userId: order.merchantId,
                status: 'approved',
            },
        });
        if (payout) {
            await tx.walletTxn.update({
                where: { id: payout.id },
                data: {
                    status: 'rejected',
                    note: 'refunded',
                    decidedBy: actorId,
                    decidedAt: new Date(),
                },
            });
            await this.applyRollupDelta(tx, payout.userId, { withdrawn: payout.grossBase.negated() }, {
                event: 'order_refunded',
                walletTxnId: payout.id,
                orderId: order.id,
                epoch: order.epoch,
                deltaSrc: payout.grossSrc?.negated() ?? null,
                currencyCode: payout.currencyCode,
                note: 'Order refunded — payout rejected',
                actorId,
            });
        }
        const commissions = await tx.walletTxn.findMany({
            where: {
                orderId: order.id,
                epoch: order.epoch,
                kind: 'commission',
                status: { not: 'rejected' },
            },
        });
        for (const c of commissions) {
            await tx.walletTxn.update({
                where: { id: c.id },
                data: {
                    status: 'rejected',
                    note: 'refunded',
                    decidedBy: actorId,
                    decidedAt: new Date(),
                },
            });
            await this.applyRollupDelta(tx, c.userId, c.status === 'approved'
                ? { withdrawn: c.grossBase.negated() }
                : { pending: c.grossBase.negated() }, {
                event: 'order_refunded',
                walletTxnId: c.id,
                orderId: order.id,
                epoch: order.epoch,
                deltaSrc: c.grossSrc?.negated() ?? null,
                currencyCode: c.currencyCode,
                note: 'Order refunded — affiliate commission rejected',
                actorId,
            });
        }
        if (feesBase.isZero())
            return;
        const created = await tx.walletTxn.create({
            data: {
                userId: order.merchantId,
                kind: 'refund',
                orderId: order.id,
                epoch: order.epoch,
                grossBase: feesBase,
                grossSrc: feesSrc,
                currencyCode: order.currencyCode,
                status: 'approved',
                note: 'Refunded',
                decidedBy: actorId,
                decidedAt: new Date(),
            },
            select: { id: true },
        });
        await this.applyRollupDelta(tx, order.merchantId, { withdrawn: feesBase }, {
            event: 'order_refunded',
            walletTxnId: created.id,
            orderId: order.id,
            epoch: order.epoch,
            deltaSrc: feesSrc,
            currencyCode: order.currencyCode,
            note: 'Order refunded — fees kept',
            actorId,
        });
    }
    async applyInvoicePayout(tx, p) {
        if (p.amountBase.lte(0)) {
            throw app_exception_1.AppException.validation('An invoice payment must be positive.');
        }
        const row = await tx.walletTxn.create({
            data: {
                userId: p.userId,
                kind: 'payout',
                grossBase: p.amountBase,
                grossSrc: p.amountSrc,
                currencyCode: p.currencyCode,
                status: 'approved',
                note: p.note,
                decidedAt: new Date(),
            },
        });
        await this.applyRollupDelta(tx, p.userId, { withdrawn: p.amountBase }, {
            event: 'invoice_payment',
            walletTxnId: row.id,
            deltaSrc: p.amountSrc,
            currencyCode: p.currencyCode,
        });
        return row.id;
    }
    async applyWithdrawal(tx, p) {
        if (p.amountBase.lte(0)) {
            throw app_exception_1.AppException.validation('A withdrawal must be positive.');
        }
        const signed = p.amountBase.negated();
        const row = await tx.walletTxn.create({
            data: {
                userId: p.userId,
                kind: 'payout',
                grossBase: signed,
                grossSrc: p.amountSrc.negated(),
                currencyCode: p.currencyCode,
                status: 'approved',
                note: p.note,
                decidedAt: new Date(),
            },
        });
        await this.applyRollupDelta(tx, p.userId, { withdrawn: signed }, {
            event: 'withdrawal',
            walletTxnId: row.id,
            deltaSrc: p.amountSrc.negated(),
            currencyCode: p.currencyCode,
        });
        return row.id;
    }
    async chargeStoreFee(tx, p) {
        if (p.amountBase.lte(0))
            throw app_exception_1.AppException.validation('A fee must be positive.');
        const signed = p.amountBase.negated();
        const row = await tx.walletTxn.create({
            data: {
                userId: p.userId,
                kind: 'store_fee',
                grossBase: signed,
                grossSrc: signed,
                currencyCode: 'USD',
                status: 'approved',
                note: p.note.slice(0, 500),
                decidedAt: new Date(),
            },
            select: { id: true },
        });
        await this.applyRollupDelta(tx, p.userId, { withdrawn: signed }, {
            event: 'store_fee',
            walletTxnId: row.id,
            deltaSrc: signed,
            currencyCode: 'USD',
            note: p.note.slice(0, 255),
        });
        return row.id;
    }
    async afterStoreFee(userId) {
        await this.cache.bumpVersion(`walletfees:${userId}`);
        await this.cache.del((0, wallet_cache_1.walletOverviewKey)(userId));
        await this.wallet.invalidateLists();
    }
    async setTxnStatus(txnId, next, actorId, note) {
        const pre = await this.db.walletTxn.findUnique({
            where: { id: txnId },
            select: { userId: true },
        });
        if (!pre)
            throw app_exception_1.AppException.notFound('That transaction no longer exists.');
        const userId = await this.db.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT user_id FROM wallet_rollup WHERE user_id = ${pre.userId} FOR UPDATE`;
            await tx.$queryRaw `SELECT id FROM wallet_txn WHERE id = ${txnId} FOR UPDATE`;
            const row = await tx.walletTxn.findUnique({ where: { id: txnId } });
            if (!row)
                throw app_exception_1.AppException.notFound('That transaction no longer exists.');
            if (row.kind !== 'order') {
                throw app_exception_1.AppException.validation('Only order settlements carry an approval status.');
            }
            if (row.status === next)
                return row.userId;
            const from = this.bucketDelta(row.status, row.grossBase.negated());
            const to = this.bucketDelta(next, row.grossBase);
            const withdrawn = (from.withdrawn ?? new D(0)).add(to.withdrawn ?? new D(0));
            const deltaSrc = row.grossSrc && !row.grossBase.isZero()
                ? withdrawn.mul(row.grossSrc).div(row.grossBase)
                : null;
            await this.applyRollupDelta(tx, row.userId, {
                pending: (from.pending ?? new D(0)).add(to.pending ?? new D(0)),
                withdrawn,
            }, {
                event: 'status_change',
                walletTxnId: row.id,
                orderId: row.orderId,
                epoch: row.epoch,
                deltaSrc,
                currencyCode: row.currencyCode,
                note: `${row.status} -> ${next}`,
                actorId,
            });
            await tx.walletTxn.update({
                where: { id: row.id },
                data: {
                    status: next,
                    note,
                    decidedBy: actorId,
                    decidedAt: new Date(),
                },
            });
            return row.userId;
        });
        await this.cache.del((0, wallet_cache_1.walletOverviewKey)(userId));
        await this.wallet.invalidateLists();
        await this.cache.bumpVersion(invoices_cache_1.INVOICES_LIST_NS);
        this.activity.record({
            action: 'wallet.txn_status_changed',
            entityType: 'wallet-txn',
            entityId: txnId,
            summary: `Wallet transaction #${txnId} set to ${next}`,
            diff: { status: [null, next] },
            actorId,
        });
        return { userId };
    }
    async deleteTxn(txnId, actorId) {
        const row = await this.db.walletTxn.findUnique({ where: { id: txnId } });
        if (!row)
            throw app_exception_1.AppException.notFound('That transaction no longer exists.');
        await this.db.walletTxn.delete({ where: { id: txnId } });
        await this.wallet.invalidateLists();
        this.activity.record({
            action: 'wallet.txn_deleted',
            entityType: 'wallet-txn',
            entityId: txnId,
            summary: `Wallet transaction #${txnId} deleted (balances untouched)`,
            diff: { status: [row.status, null] },
            actorId,
        });
        return { userId: row.userId };
    }
    async purgeExpired(days = 30) {
        const cutoff = new Date(Date.now() - days * 86_400_000);
        const { count } = await this.db.walletTxn.deleteMany({
            where: {
                createdAt: { lte: cutoff },
                status: { not: 'pending' },
                kind: { in: ['order', 'refund'] },
            },
        });
        return count;
    }
    bucketDelta(status, amount) {
        if (status === 'approved')
            return { withdrawn: amount };
        if (status === 'pending')
            return { pending: amount };
        return {};
    }
    async applyRollupDelta(tx, userId, d, journal) {
        const pending = d.pending ?? new D(0);
        const withdrawn = d.withdrawn ?? new D(0);
        if (pending.isZero() && withdrawn.isZero())
            return;
        await tx.walletRollup.upsert({
            where: { userId },
            create: {
                userId,
                pendingBase: pending,
                withdrawnBase: withdrawn,
                ver: 1n,
            },
            update: {
                pendingBase: { increment: pending },
                withdrawnBase: { increment: withdrawn },
                ver: { increment: 1n },
            },
        });
        if (!withdrawn.isZero()) {
            await (0, wallet_journal_1.writeJournal)(tx, userId, withdrawn, journal);
        }
    }
};
exports.WalletWriteService = WalletWriteService;
exports.WalletWriteService = WalletWriteService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        wallet_service_1.WalletService,
        referral_index_service_1.ReferralIndexService])
], WalletWriteService);
//# sourceMappingURL=wallet-write.service.js.map