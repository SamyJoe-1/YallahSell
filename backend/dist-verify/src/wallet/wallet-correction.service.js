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
exports.WalletCorrectionService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
const wallet_cache_1 = require("./wallet.cache");
const invoices_cache_1 = require("../invoices/invoices.cache");
const wallet_service_1 = require("./wallet.service");
const wallet_write_service_1 = require("./wallet-write.service");
const wallet_correction_calc_1 = require("./wallet-correction.calc");
const D = generated_1.Prisma.Decimal;
const ZERO = new D(0);
const MAX_FEES = 40;
const MAX_COST_LINES = 100;
const KINDS = ['order', 'refund', 'commission'];
const COST_KINDS = ['primary', 'up_sell', 'cross_sell', 'free_gift'];
let WalletCorrectionService = class WalletCorrectionService {
    db;
    cache;
    activity;
    write;
    wallet;
    constructor(db, cache, activity, write, wallet) {
        this.db = db;
        this.cache = cache;
        this.activity = activity;
        this.write = write;
        this.wallet = wallet;
    }
    async preview(input) {
        const row = await this.load(this.db, input.txnId);
        const c = await this.compute(this.db, row, input);
        const roll = await this.db.walletRollup.findUnique({
            where: { userId: row.userId },
        });
        return this.toPreview(row, c, roll?.withdrawnBase ?? ZERO);
    }
    async correct(input, actorId) {
        const note = (input.note ?? '').trim();
        if (note.length < 3) {
            throw app_exception_1.AppException.validation('Write the reason for rejecting the old transaction (at least 3 characters).');
        }
        if (note.length > 480) {
            throw app_exception_1.AppException.validation('The note is too long (480 characters max).');
        }
        const id = this.parseId(input.txnId);
        const pre = await this.db.walletTxn.findUnique({
            where: { id },
            select: { userId: true },
        });
        if (!pre)
            throw app_exception_1.AppException.notFound('That transaction no longer exists.');
        const result = await this.db.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT user_id FROM wallet_rollup WHERE user_id = ${pre.userId} FOR UPDATE`;
            await tx.$queryRaw `SELECT id FROM wallet_txn WHERE id = ${id} FOR UPDATE`;
            const old = await this.load(tx, input.txnId);
            if (old.status === 'rejected') {
                throw app_exception_1.AppException.conflict('This transaction is already rejected — only a live transaction can be corrected.');
            }
            const c = await this.compute(tx, old, input);
            let created;
            try {
                created = await tx.walletTxn.create({
                    data: {
                        userId: old.userId,
                        kind: old.kind,
                        orderId: old.orderId,
                        epoch: old.epoch,
                        revision: old.revision + 1,
                        replacesTxnId: old.id,
                        grossBase: c.grossBase,
                        grossSrc: c.grossSrc,
                        currencyCode: old.currencyCode,
                        sourceUserId: old.sourceUserId,
                        status: old.status,
                        note: `Correction of #${old.id}`,
                        correction: c.snapshot,
                        decidedBy: actorId,
                        decidedAt: new Date(),
                    },
                    select: { id: true },
                });
            }
            catch (e) {
                if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                    e.code === 'P2002') {
                    throw app_exception_1.AppException.conflict('This transaction was already corrected. Reload to see the new one.');
                }
                throw e;
            }
            await tx.walletTxn.update({
                where: { id: old.id },
                data: {
                    status: 'rejected',
                    note,
                    decidedBy: actorId,
                    decidedAt: new Date(),
                },
            });
            await this.write.applyRollupDelta(tx, old.userId, this.write.bucketDelta(old.status, old.grossBase.negated()), {
                event: 'txn_corrected',
                walletTxnId: old.id,
                orderId: old.orderId,
                epoch: old.epoch,
                deltaSrc: old.grossSrc?.negated() ?? null,
                currencyCode: old.currencyCode,
                note: `Correction: #${old.id} rejected`,
                actorId,
            });
            await this.write.applyRollupDelta(tx, old.userId, this.write.bucketDelta(old.status, c.grossBase), {
                event: 'txn_corrected',
                walletTxnId: created.id,
                orderId: old.orderId,
                epoch: old.epoch,
                deltaSrc: c.grossSrc,
                currencyCode: old.currencyCode,
                note: `Correction: #${created.id} replaces #${old.id}`,
                actorId,
            });
            return { newTxnId: created.id, userId: old.userId, old, c };
        });
        await this.cache.del((0, wallet_cache_1.walletOverviewKey)(result.userId));
        await this.wallet.invalidateLists();
        await this.cache.bumpVersion(invoices_cache_1.INVOICES_LIST_NS);
        this.activity.record({
            action: 'wallet.txn_corrected',
            entityType: 'wallet-txn',
            entityId: result.old.id,
            summary: `Wallet transaction #${result.old.id} corrected → #${result.newTxnId} (${result.old.grossBase.toFixed(2)} → ${result.c.grossBase.toFixed(2)} USD)`,
            diff: {
                grossBase: [result.old.grossBase.toFixed(2), result.c.grossBase.toFixed(2)],
                note: [null, note],
            },
            actorId,
        });
        return { newTxnId: result.newTxnId, userId: result.userId };
    }
    parseId(v) {
        try {
            return BigInt(v);
        }
        catch {
            throw app_exception_1.AppException.validation('Bad transaction id.');
        }
    }
    async load(db, txnId) {
        const row = await db.walletTxn.findUnique({
            where: { id: this.parseId(txnId) },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That transaction no longer exists.');
        if (!KINDS.includes(row.kind)) {
            throw app_exception_1.AppException.validation('Only order, refund and commission transactions can be corrected.');
        }
        return row;
    }
    money(v, field, nonNeg = true) {
        const s = (v ?? '').trim();
        if (!wallet_correction_calc_1.MONEY_RE.test(s)) {
            throw app_exception_1.AppException.validation(`"${field}" must be a number with at most 2 decimals.`);
        }
        const d = new D(s);
        if (nonNeg && d.isNegative()) {
            throw app_exception_1.AppException.validation(`"${field}" cannot be negative.`);
        }
        return d;
    }
    async rateFor(db, row) {
        if (row.orderId == null || row.currencyCode == null || row.currencyCode === 'USD')
            return '1';
        const o = await db.order.findUnique({
            where: { id: row.orderId },
            select: { exchangeRate: true },
        });
        return o && o.exchangeRate.gt(0) ? o.exchangeRate.toString() : '1';
    }
    async compute(db, row, i) {
        const rate = await this.rateFor(db, row);
        const kind = row.kind;
        if (kind !== 'order') {
            const amount = this.money(i.amountSrc, 'Amount', false);
            const grossBase = row.currencyCode == null ? amount : (0, wallet_correction_calc_1.toBase)(amount, rate);
            this.assertNonZero(grossBase);
            return {
                grossSrc: row.currencyCode == null ? null : amount,
                grossBase,
                snapshot: { mode: 'amount', amountSrc: amount.toFixed(2), exchangeRate: rate },
                preview: {
                    breakdown: null,
                    costLines: [],
                    fees: [],
                    currencyCode: row.currencyCode,
                    grossSrc: row.currencyCode == null ? null : amount.toFixed(2),
                    grossBase: grossBase.toFixed(2),
                },
            };
        }
        const fees = (i.fees ?? []).map((f, n) => {
            const label = (f.label ?? '').trim();
            if (label.length < 1 || label.length > 120) {
                throw app_exception_1.AppException.validation(`Fee row ${n + 1}: write a name (max 120 characters).`);
            }
            return {
                feeKey: /^[a-z0-9_.]{1,40}$/.test(f.feeKey ?? '') ? f.feeKey : 'manual',
                label,
                amount: this.money(f.amount, `Fee "${label}"`, false).toFixed(2),
            };
        });
        if (fees.length > MAX_FEES) {
            throw app_exception_1.AppException.validation(`At most ${MAX_FEES} fee rows.`);
        }
        const costLines = (i.costLines ?? []).map((l, n) => {
            const kind = l.kind;
            if (!COST_KINDS.includes(l.kind)) {
                throw app_exception_1.AppException.validation(`Cost line ${n + 1}: bad kind.`);
            }
            if (!Number.isInteger(l.qty) || l.qty < 0 || l.qty > 100_000) {
                throw app_exception_1.AppException.validation(`Cost line ${n + 1}: bad quantity.`);
            }
            if (!Number.isInteger(l.productId) || l.productId < 0) {
                throw app_exception_1.AppException.validation(`Cost line ${n + 1}: bad product.`);
            }
            return {
                productId: l.productId,
                kind,
                qty: l.qty,
                unitCost: this.money(l.unitCost, `Unit cost (line ${n + 1})`).toFixed(2),
            };
        });
        if (costLines.length > MAX_COST_LINES) {
            throw app_exception_1.AppException.validation(`At most ${MAX_COST_LINES} cost lines.`);
        }
        const draft = {
            primaryTotal: this.money(i.primaryTotal, 'Primary total').toFixed(2),
            primaryCostTotal: this.money(i.primaryCostTotal, 'Primary cost').toFixed(2),
            deliveryLegFee: this.money(i.deliveryLegFee, 'Delivery fee').toFixed(2),
            callcenterFee: this.money(i.callcenterFee, 'Call center fee').toFixed(2),
            rtoFee: this.money(i.rtoFee, 'RTO fee').toFixed(2),
            primaryOther: this.money(i.primaryOther ?? '0', 'Primary adjustment', false).toFixed(2),
            liftTotal: this.money(i.liftTotal, 'Lift total').toFixed(2),
            liftCostTotal: this.money(i.liftCostTotal, 'Lift cost').toFixed(2),
            freeGiftCost: this.money(i.freeGiftCost, 'Free-gift cost').toFixed(2),
            liftOther: this.money(i.liftOther ?? '0', 'Lift adjustment', false).toFixed(2),
            costLines,
            fees,
        };
        const r = (0, wallet_correction_calc_1.computeOrderCorrection)(draft, rate);
        const grossSrc = r.payout;
        const grossBase = (0, wallet_correction_calc_1.toBase)(grossSrc, rate);
        this.assertNonZero(grossBase);
        if (grossBase.abs().gte(new D('999999999999.99'))) {
            throw app_exception_1.AppException.validation('That amount is out of range.');
        }
        return {
            grossSrc,
            grossBase,
            snapshot: {
                mode: 'order',
                draft,
                breakdown: r.breakdown,
                costLines: r.costLines,
                fees: r.fees,
                exchangeRate: rate,
            },
            preview: {
                breakdown: r.breakdown,
                costLines: r.costLines,
                fees: r.fees,
                currencyCode: row.currencyCode,
                grossSrc: grossSrc.toFixed(2),
                grossBase: grossBase.toFixed(2),
            },
        };
    }
    assertNonZero(grossBase) {
        if (grossBase.isZero()) {
            throw app_exception_1.AppException.validation('The corrected transaction would move 0 — a wallet transaction must move money. Reject it instead.');
        }
    }
    toPreview(row, c, withdrawn) {
        const counted = row.status !== 'rejected';
        const deltaBase = counted ? c.grossBase.sub(row.grossBase) : ZERO;
        const deltaSrc = counted && c.grossSrc != null && row.grossSrc != null
            ? c.grossSrc.sub(row.grossSrc)
            : null;
        const affects = row.status === 'pending' ? 'pending' : 'withdrawn';
        return {
            ...c.preview,
            deltaSrc: deltaSrc?.toFixed(2) ?? null,
            deltaBase: deltaBase.toFixed(2),
            affects,
            balanceBeforeBase: withdrawn.toFixed(2),
            balanceAfterBase: (affects === 'withdrawn'
                ? withdrawn.add(deltaBase)
                : withdrawn).toFixed(2),
        };
    }
};
exports.WalletCorrectionService = WalletCorrectionService;
exports.WalletCorrectionService = WalletCorrectionService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        wallet_write_service_1.WalletWriteService,
        wallet_service_1.WalletService])
], WalletCorrectionService);
//# sourceMappingURL=wallet-correction.service.js.map