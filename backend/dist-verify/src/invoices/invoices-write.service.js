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
exports.InvoicesWriteService = void 0;
const wallet_journal_1 = require("../wallet/wallet-journal");
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const notifications_service_1 = require("../notifications/notifications.service");
const app_exception_1 = require("../common/errors/app.exception");
const wallet_write_service_1 = require("../wallet/wallet-write.service");
const wallet_service_1 = require("../wallet/wallet.service");
const wallet_cache_1 = require("../wallet/wallet.cache");
const invoices_service_1 = require("./invoices.service");
const payment_edit_1 = require("./payment-edit");
const invoices_models_1 = require("./invoices.models");
const bank_fields_1 = require("./bank-fields");
const D = generated_1.Prisma.Decimal;
const DUPLICATE_KEY = 'P2002';
const FULL_EPSILON = new D('0.01');
let InvoicesWriteService = class InvoicesWriteService {
    db;
    cache;
    activity;
    notifications;
    wallet;
    walletRead;
    invoices;
    constructor(db, cache, activity, notifications, wallet, walletRead, invoices) {
        this.db = db;
        this.cache = cache;
        this.activity = activity;
        this.notifications = notifications;
        this.wallet = wallet;
        this.walletRead = walletRead;
        this.invoices = invoices;
    }
    async recordPayment(input, actorId) {
        const userId = this.parseId(input.userId, 'merchant');
        const direction = await this.directionFor(userId);
        const prepared = await this.prepare(userId, direction, {
            amountSrc: input.amountSrc,
            bankAccountId: input.bankAccountId ?? null,
            proofPath: input.proofPath ?? null,
            note: input.note ?? null,
        });
        const paymentId = await this.commitApproved(prepared, actorId, 'admin', null);
        await this.afterApproved(userId, actorId, paymentId, 'admin', direction);
        return paymentId;
    }
    async requestPayment(input, merchantId, direction) {
        if (direction === 'invoice' && !input.proofPath) {
            throw app_exception_1.AppException.validation('Attach your payment proof.');
        }
        const prepared = await this.prepare(merchantId, direction, {
            amountSrc: input.amountSrc,
            bankAccountId: input.bankAccountId ?? null,
            proofPath: input.proofPath ?? null,
            note: input.note ?? null,
        });
        const noun = direction === 'withdrawal' ? 'withdrawal' : 'invoice payment';
        let row;
        try {
            row = await this.db.walletInvoicePayment.create({
                data: {
                    userId: merchantId,
                    direction,
                    bankAccountId: prepared.bankAccountId,
                    bankNameSnap: prepared.bankNameSnap,
                    fieldsSnap: prepared.fieldsSnap,
                    amountSrc: prepared.amountSrc,
                    currencyCode: prepared.currencyCode,
                    amountBase: prepared.amountBase,
                    blendedRate: prepared.blendedRate,
                    proofPath: prepared.proofPath,
                    status: 'pending',
                    source: 'merchant',
                    note: prepared.note,
                    createdBy: merchantId,
                },
                select: { id: true },
            });
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === DUPLICATE_KEY) {
                throw app_exception_1.AppException.conflict(`You already have a ${noun} request awaiting review. ` +
                    'Wait for it to be decided before sending another.');
            }
            throw e;
        }
        await this.invoices.invalidateLists();
        this.activity.record({
            action: 'invoice_payment.requested',
            entityType: 'invoice-payment',
            entityId: row.id,
            summary: `Merchant requested a ${noun} of ${prepared.amountSrc.toFixed(2)} ${prepared.currencyCode}`,
            actorId: merchantId,
        });
        await this.notifications.emit({
            type: direction === 'withdrawal'
                ? 'invoice.withdrawal_submitted'
                : 'invoice.request_submitted',
            entityType: 'invoice-payment',
            entityId: row.id.toString(),
            title: direction === 'withdrawal'
                ? 'Withdrawal request'
                : 'Invoice payment request',
            body: `A merchant submitted a ${noun} of ${prepared.amountSrc.toFixed(2)} ${prepared.currencyCode} for review.`,
            data: {
                paymentId: row.id.toString(),
                userId: merchantId.toString(),
                direction,
            },
            actorId: merchantId,
        });
        return row.id;
    }
    async decide(input, actorId) {
        const id = this.parseId(input.id, 'payment');
        const row = await this.db.walletInvoicePayment.findUnique({
            where: { id },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That request no longer exists.');
        if (row.status !== 'pending') {
            throw app_exception_1.AppException.validation(`This request is already ${row.status}. Nothing to decide.`);
        }
        const direction = row.direction === 'withdrawal' ? 'withdrawal' : 'invoice';
        const noun = direction === 'withdrawal' ? 'withdrawal' : 'invoice payment';
        if (input.decision === invoices_models_1.InvoiceDecision.reject) {
            await this.db.walletInvoicePayment.update({
                where: { id },
                data: {
                    status: 'rejected',
                    decidedBy: actorId,
                    decidedAt: new Date(),
                    note: input.note ?? row.note,
                },
            });
            await this.invoices.invalidateLists();
            this.activity.record({
                action: 'invoice_payment.rejected',
                entityType: 'invoice-payment',
                entityId: id,
                summary: `${noun[0].toUpperCase()}${noun.slice(1)} request #${id} rejected`,
                actorId,
            });
            await this.notifications.emit({
                type: direction === 'withdrawal'
                    ? 'invoice.withdrawal_rejected'
                    : 'invoice.request_rejected',
                entityType: 'invoice-payment',
                entityId: id.toString(),
                title: direction === 'withdrawal'
                    ? 'Withdrawal declined'
                    : 'Invoice payment declined',
                body: input.note
                    ? `Your ${noun} request was declined: ${input.note}`
                    : `Your ${noun} request was declined.`,
                targets: [row.userId],
                data: { paymentId: id.toString(), direction },
                actorId,
            });
            return id;
        }
        await this.commitApproved({
            userId: row.userId,
            direction,
            amountSrc: row.amountSrc,
            amountBase: row.amountBase,
            currencyCode: row.currencyCode,
            blendedRate: row.blendedRate,
            bankAccountId: row.bankAccountId,
            bankNameSnap: row.bankNameSnap,
            fieldsSnap: row.fieldsSnap ?? undefined,
            proofPath: input.proofPath ?? row.proofPath,
            note: input.note ?? row.note,
        }, actorId, 'merchant', id);
        await this.afterApproved(row.userId, actorId, id, 'merchant', direction);
        return id;
    }
    async resetAllWallets(actorId) {
        const LOCK = 'wallet:reset:lock';
        const got = await this.cache.setNx(LOCK, String(actorId), 600);
        if (!got) {
            throw app_exception_1.AppException.conflict('A wallet reset is already running. Give it a minute.');
        }
        const batchId = (0, node_crypto_1.randomUUID)();
        try {
            const CHUNK = 500;
            let cursor = 0n;
            let affected = 0;
            const touched = [];
            for (;;) {
                const slice = await this.db.walletRollup.findMany({
                    where: {
                        userId: { gt: cursor },
                        OR: [{ withdrawnBase: { not: 0 } }, { pendingBase: { not: 0 } }],
                    },
                    orderBy: { userId: 'asc' },
                    take: CHUNK,
                    select: { userId: true, withdrawnBase: true, pendingBase: true },
                });
                if (slice.length === 0)
                    break;
                cursor = slice[slice.length - 1].userId;
                await this.db.$transaction(async (tx) => {
                    for (const r of slice) {
                        await this.resetUserWalletInTx(tx, r.userId, actorId);
                    }
                });
                for (const r of slice)
                    touched.push(r.userId);
                affected += slice.length;
            }
            for (let i = 0; i < touched.length; i += 500) {
                await this.cache.del(...touched.slice(i, i + 500).map((u) => (0, wallet_cache_1.walletOverviewKey)(u)));
            }
            await this.walletRead.invalidateLists();
            await this.invoices.invalidateLists();
            const recipients = [...touched];
            void (async () => {
                for (const uid of recipients) {
                    try {
                        await this.notifications.emit({
                            type: 'invoice.wallet_reset',
                            entityType: 'wallet',
                            entityId: uid.toString(),
                            title: 'Your wallet was reset',
                            body: 'Your wallet balance has been reset to zero by the platform.',
                            targets: [uid],
                            data: { batchId },
                            actorId,
                        });
                    }
                    catch {
                    }
                }
            })();
            this.activity.record({
                action: 'wallet.reset_all',
                entityType: 'wallet',
                entityId: null,
                summary: `Reset ${affected} merchant wallet${affected === 1 ? '' : 's'} to zero (batch ${batchId})`,
                actorId,
            });
            return { affected };
        }
        finally {
            await this.cache.del(LOCK);
        }
    }
    async resetUserWalletInTx(tx, userId, actorId) {
        const locked = await tx.$queryRaw `SELECT withdrawn_base, pending_base FROM wallet_rollup
        WHERE user_id = ${userId} FOR UPDATE`;
        if (locked.length === 0)
            return false;
        const wb = new D(locked[0].withdrawn_base);
        const pb = new D(locked[0].pending_base);
        if (wb.isZero() && pb.isZero())
            return false;
        await tx.walletTxn.updateMany({
            where: { userId, status: 'pending', kind: 'order' },
            data: {
                status: 'rejected',
                note: 'reset',
                decidedBy: actorId,
                decidedAt: new Date(),
            },
        });
        let resetTxnId = null;
        if (!wb.isZero()) {
            const adj = await tx.walletTxn.create({
                select: { id: true },
                data: {
                    userId,
                    kind: 'adjustment',
                    grossBase: wb.negated(),
                    grossSrc: wb.negated(),
                    currencyCode: 'USD',
                    status: 'approved',
                    note: 'Wallet reset',
                    decidedBy: actorId,
                    decidedAt: new Date(),
                },
            });
            resetTxnId = adj.id;
        }
        await tx.walletRollup.update({
            where: { userId },
            data: {
                withdrawnBase: new D(0),
                pendingBase: new D(0),
                ver: { increment: 1n },
            },
        });
        if (!wb.isZero()) {
            await (0, wallet_journal_1.writeJournal)(tx, userId, wb.negated(), {
                event: 'reset',
                walletTxnId: resetTxnId,
                deltaSrc: wb.negated(),
                currencyCode: 'USD',
                note: 'Wallet reset',
                actorId,
            });
        }
        await tx.walletInvoicePayment.updateMany({
            where: { userId, status: 'pending' },
            data: {
                status: 'rejected',
                decidedBy: actorId,
                decidedAt: new Date(),
                note: 'wallet reset',
            },
        });
        return true;
    }
    async resetOneWallet(userId, actorId) {
        const exists = await this.db.walletRollup.findUnique({
            where: { userId },
            select: { userId: true },
        });
        if (!exists) {
            throw app_exception_1.AppException.notFound('This user has no wallet to reset.');
        }
        const affected = await this.db.$transaction((tx) => this.resetUserWalletInTx(tx, userId, actorId));
        if (!affected)
            return false;
        await this.cache.del((0, wallet_cache_1.walletOverviewKey)(userId));
        await this.walletRead.invalidateLists();
        await this.invoices.invalidateLists();
        void this.notifications
            .emit({
            type: 'invoice.wallet_reset',
            entityType: 'wallet',
            entityId: userId.toString(),
            title: 'Your wallet was reset',
            body: 'Your wallet balance has been reset to zero by the platform.',
            targets: [userId],
            data: { batchId: (0, node_crypto_1.randomUUID)() },
            actorId,
        })
            .catch(() => {
        });
        this.activity.record({
            action: 'wallet.reset_one',
            entityType: 'wallet',
            entityId: userId.toString(),
            summary: `Reset merchant #${userId}'s wallet to zero`,
            actorId,
        });
        return true;
    }
    async directionFor(userId) {
        const rollup = await this.db.walletRollup.findUnique({ where: { userId } });
        return (rollup?.withdrawnBase ?? new D(0)).isNegative()
            ? 'invoice'
            : 'withdrawal';
    }
    async saveBankAccount(input, effectiveUserId, actorId) {
        const data = {
            userId: effectiveUserId,
            bankName: input.bankName.trim(),
            fields: input.fields.map((f) => ({
                key: f.key.trim(),
                value: f.value.trim(),
            })),
            holderName: input.holderName?.trim() || null,
            countryCode: input.countryCode?.trim().toUpperCase() || null,
        };
        if (!data.bankName ||
            data.fields.length === 0 ||
            data.fields.some((f) => !f.key || !f.value)) {
            throw app_exception_1.AppException.validation('Bank name and at least one account detail are required.');
        }
        const id = input.id ? this.parseId(input.id, 'account') : null;
        return this.db
            .$transaction(async (tx) => {
            let rowId;
            if (id) {
                const existing = await tx.merchantBankAccount.findFirst({
                    where: { id, deletedAt: null },
                });
                if (!existing) {
                    throw app_exception_1.AppException.notFound('That bank account no longer exists.');
                }
                if (existing.userId !== effectiveUserId) {
                    throw app_exception_1.AppException.forbidden();
                }
                await tx.merchantBankAccount.update({ where: { id }, data });
                rowId = id;
            }
            else {
                const created = await tx.merchantBankAccount.create({
                    data: { ...data, createdBy: actorId },
                    select: { id: true },
                });
                rowId = created.id;
            }
            const liveCount = await tx.merchantBankAccount.count({
                where: { userId: effectiveUserId, deletedAt: null },
            });
            if (input.isPrimary || liveCount === 1) {
                await this.promotePrimary(tx, effectiveUserId, rowId);
            }
            return rowId;
        })
            .then(async (rowId) => {
            await this.invoices.invalidateLists();
            this.activity.record({
                action: id ? 'bank_account.updated' : 'bank_account.created',
                entityType: 'bank-account',
                entityId: rowId,
                entityLabel: data.bankName,
                summary: `${id ? 'Updated' : 'Added'} bank account "${data.bankName}" for user #${effectiveUserId}`,
                actorId,
            });
            return rowId;
        });
    }
    async deleteBankAccount(id, effectiveUserId, actorId) {
        const row = await this.db.merchantBankAccount.findFirst({
            where: { id, deletedAt: null },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That bank account no longer exists.');
        if (effectiveUserId != null && row.userId !== effectiveUserId) {
            throw app_exception_1.AppException.forbidden();
        }
        await this.db.merchantBankAccount.update({
            where: { id },
            data: {
                deletedAt: new Date(),
                deletedBy: actorId,
                deletedBatch: (0, node_crypto_1.randomUUID)(),
                isPrimary: false,
            },
        });
        await this.invoices.invalidateLists();
        this.activity.record({
            action: 'bank_account.archived',
            entityType: 'bank-account',
            entityId: id,
            entityLabel: row.bankName,
            summary: `Deleted bank account "${row.bankName}" for user #${row.userId}`,
            actorId,
        });
        return true;
    }
    async setPrimary(id, effectiveUserId, actorId) {
        const row = await this.db.merchantBankAccount.findFirst({
            where: { id, deletedAt: null },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That bank account no longer exists.');
        if (effectiveUserId != null && row.userId !== effectiveUserId) {
            throw app_exception_1.AppException.forbidden();
        }
        await this.db.$transaction((tx) => this.promotePrimary(tx, row.userId, id));
        await this.invoices.invalidateLists();
        this.activity.record({
            action: 'bank_account.updated',
            entityType: 'bank-account',
            entityId: id,
            entityLabel: row.bankName,
            summary: `Set "${row.bankName}" as the primary account for user #${row.userId}`,
            actorId,
        });
        return true;
    }
    async promotePrimary(tx, userId, keepId) {
        await tx.merchantBankAccount.updateMany({
            where: { userId, deletedAt: null, isPrimary: true, id: { not: keepId } },
            data: { isPrimary: false },
        });
        await tx.merchantBankAccount.update({
            where: { id: keepId },
            data: { isPrimary: true },
        });
    }
    async prepare(userId, direction, p, client = this.db) {
        const rollup = await client.walletRollup.findUnique({ where: { userId } });
        const balance = rollup?.withdrawnBase ?? new D(0);
        const capBase = direction === 'invoice' ? balance.negated() : balance;
        if (capBase.lte(0)) {
            throw app_exception_1.AppException.validation(direction === 'invoice'
                ? 'This merchant has nothing outstanding.'
                : 'This merchant has no balance to withdraw.');
        }
        const outstandingBase = capBase;
        const currencies = await this.invoices.resolveCurrencies([userId]);
        const cur = currencies.get(userId.toString()) ?? {
            currency: 'USD',
            blendedRate: new D(1),
        };
        let amountSrc;
        try {
            amountSrc = new D(p.amountSrc);
        }
        catch {
            throw app_exception_1.AppException.validation('Enter a valid amount.');
        }
        if (amountSrc.lte(0)) {
            throw app_exception_1.AppException.validation('The amount must be greater than zero.');
        }
        let amountBase = cur.currency === 'USD'
            ? amountSrc
            : amountSrc.div(cur.blendedRate).toDecimalPlaces(2);
        if (amountBase.sub(outstandingBase).abs().lte(FULL_EPSILON)) {
            amountBase = outstandingBase;
        }
        else if (amountBase.gt(outstandingBase)) {
            throw app_exception_1.AppException.validation(direction === 'invoice'
                ? `That is more than the ${outstandingBase.toFixed(2)} USD outstanding. Overpayment is not allowed.`
                : `That is more than the ${outstandingBase.toFixed(2)} USD available to withdraw.`);
        }
        const bankId = p.bankAccountId != null && p.bankAccountId !== ''
            ? BigInt(p.bankAccountId)
            : null;
        let bank = null;
        if (bankId) {
            bank = await this.db.merchantBankAccount.findFirst({
                where: { id: bankId, userId, deletedAt: null },
                select: { id: true, bankName: true, fields: true },
            });
            if (!bank) {
                throw app_exception_1.AppException.validation('That bank account is not valid.');
            }
        }
        else {
            bank = await this.db.merchantBankAccount.findFirst({
                where: { userId, isPrimary: true, deletedAt: null },
                select: { id: true, bankName: true, fields: true },
            });
        }
        return {
            userId,
            direction,
            amountSrc: amountSrc.toDecimalPlaces(2),
            amountBase,
            currencyCode: cur.currency,
            blendedRate: cur.blendedRate,
            bankAccountId: bank?.id ?? null,
            bankNameSnap: bank?.bankName ?? null,
            fieldsSnap: bank
                ? (0, bank_fields_1.bankFields)(bank.fields).map(({ key, value }) => ({ key, value }))
                : undefined,
            proofPath: p.proofPath,
            note: p.note,
        };
    }
    async commitApproved(prepared, actorId, source, existingId) {
        const done = await this.db.$transaction((tx) => this.commitApprovedTx(tx, prepared, actorId, source, existingId));
        return done.id;
    }
    async commitApprovedTx(tx, prepared, actorId, source, existingId) {
        const isInvoice = prepared.direction === 'invoice';
        {
            const locked = await tx.$queryRaw `
        SELECT withdrawn_base FROM wallet_rollup WHERE user_id = ${prepared.userId} FOR UPDATE`;
            if (locked.length === 0) {
                throw app_exception_1.AppException.validation(isInvoice
                    ? 'This merchant has nothing outstanding.'
                    : 'This merchant has no balance to withdraw.');
            }
            const balance = new D(locked[0].withdrawn_base);
            const outstandingBase = isInvoice ? balance.negated() : balance;
            if (outstandingBase.lte(0)) {
                throw app_exception_1.AppException.validation(isInvoice
                    ? 'This merchant has nothing outstanding.'
                    : 'This merchant has no balance to withdraw.');
            }
            let amountBase = prepared.amountBase;
            if (amountBase.sub(outstandingBase).abs().lte(FULL_EPSILON)) {
                amountBase = outstandingBase;
            }
            else if (amountBase.gt(outstandingBase)) {
                throw app_exception_1.AppException.validation(`The ${isInvoice ? 'outstanding' : 'available'} amount is now ` +
                    `${outstandingBase.toFixed(2)} USD, less than this ` +
                    `${isInvoice ? 'payment' : 'withdrawal'}. Reject the request and ask the merchant to resubmit.`);
            }
            const txnId = isInvoice
                ? await this.wallet.applyInvoicePayout(tx, {
                    userId: prepared.userId,
                    amountBase,
                    amountSrc: prepared.amountSrc,
                    currencyCode: prepared.currencyCode,
                    note: `Invoice payment (${source})`,
                })
                : await this.wallet.applyWithdrawal(tx, {
                    userId: prepared.userId,
                    amountBase,
                    amountSrc: prepared.amountSrc,
                    currencyCode: prepared.currencyCode,
                    note: `Withdrawal (${source})`,
                });
            const balanceBeforeBase = balance;
            const balanceAfterBase = isInvoice
                ? balance.add(amountBase)
                : balance.sub(amountBase);
            if (existingId) {
                await tx.walletInvoicePayment.update({
                    where: { id: existingId },
                    data: {
                        status: 'approved',
                        amountBase,
                        balanceBeforeBase,
                        balanceAfterBase,
                        walletTxnId: txnId,
                        decidedBy: actorId,
                        decidedAt: new Date(),
                        note: prepared.note,
                        proofPath: prepared.proofPath,
                    },
                });
                return { id: existingId, txnId };
            }
            const created = await tx.walletInvoicePayment.create({
                data: {
                    userId: prepared.userId,
                    direction: prepared.direction,
                    bankAccountId: prepared.bankAccountId,
                    bankNameSnap: prepared.bankNameSnap,
                    fieldsSnap: prepared.fieldsSnap,
                    amountSrc: prepared.amountSrc,
                    currencyCode: prepared.currencyCode,
                    amountBase,
                    blendedRate: prepared.blendedRate,
                    balanceBeforeBase,
                    balanceAfterBase,
                    proofPath: prepared.proofPath,
                    status: 'approved',
                    source,
                    walletTxnId: txnId,
                    note: prepared.note,
                    createdBy: actorId,
                    decidedBy: actorId,
                    decidedAt: new Date(),
                },
                select: { id: true },
            });
            return { id: created.id, txnId };
        }
    }
    async editPayment(input, actorId) {
        const reason = (input.reason ?? '').trim();
        if (reason.length < 3) {
            throw app_exception_1.AppException.validation('Write the reason for the edit (at least 3 characters).');
        }
        const id = this.parseId(input.id, 'payment');
        const pre = await this.db.walletInvoicePayment.findUnique({
            where: { id },
            select: { userId: true },
        });
        if (!pre)
            throw app_exception_1.AppException.notFound('That payment no longer exists.');
        const result = await this.db.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT user_id FROM wallet_rollup WHERE user_id = ${pre.userId} FOR UPDATE`;
            await tx.$queryRaw `SELECT id FROM wallet_invoice_payment WHERE id = ${id} FOR UPDATE`;
            const old = await tx.walletInvoicePayment.findUnique({ where: { id } });
            if (!old)
                throw app_exception_1.AppException.notFound('That payment no longer exists.');
            if (old.status !== 'approved' || !old.walletTxnId) {
                throw app_exception_1.AppException.conflict('Only an approved payment can be edited — this one is ' +
                    `${old.status}. If it was already edited, reload to see the new one.`);
            }
            const since = old.decidedAt ?? old.createdAt;
            if (Date.now() > (0, payment_edit_1.paymentEditDeadline)(since).getTime()) {
                throw app_exception_1.AppException.validation(`This payment is older than ${payment_edit_1.PAYMENT_EDIT_WINDOW_DAYS} days and can no longer be edited.`);
            }
            const oldTxn = await tx.walletTxn.findUnique({
                where: { id: old.walletTxnId },
            });
            if (!oldTxn || oldTxn.status !== 'approved') {
                throw app_exception_1.AppException.conflict('The transaction behind this payment is no longer live.');
            }
            const stamp = { decidedBy: actorId, decidedAt: new Date() };
            await tx.walletTxn.update({
                where: { id: oldTxn.id },
                data: { status: 'rejected', note: reason.slice(0, 500), ...stamp },
            });
            await tx.walletInvoicePayment.update({
                where: { id: old.id },
                data: { status: 'rejected', note: reason.slice(0, 500), ...stamp },
            });
            await this.wallet.applyRollupDelta(tx, old.userId, { withdrawn: oldTxn.grossBase.negated() }, {
                event: 'txn_corrected',
                walletTxnId: oldTxn.id,
                deltaSrc: oldTxn.grossSrc?.negated() ?? null,
                currencyCode: oldTxn.currencyCode,
                note: `Edit: payment #${old.id} rejected`,
                actorId,
            });
            const direction = input.direction
                ? input.direction
                : old.direction === 'withdrawal'
                    ? 'withdrawal'
                    : 'invoice';
            const keep = (v, fallback) => v === undefined || v === null ? fallback : v;
            const prepared = await this.prepare(old.userId, direction, {
                amountSrc: input.amountSrc,
                bankAccountId: keep(input.bankAccountId, old.bankAccountId?.toString() ?? null),
                proofPath: keep(input.proofPath, old.proofPath),
                note: `${input.note ?? ''}`.trim() || null,
            }, tx);
            const made = await this.commitApprovedTx(tx, prepared, actorId, 'admin', null);
            await tx.walletTxn.update({
                where: { id: made.txnId },
                data: { replacesTxnId: oldTxn.id },
            });
            const newId = made.id;
            return { newId, old, direction };
        });
        await this.cache.del((0, wallet_cache_1.walletOverviewKey)(result.old.userId));
        await this.walletRead.invalidateLists();
        await this.invoices.invalidateLists();
        this.activity.record({
            action: 'invoice_payment.edited',
            entityType: 'invoice-payment',
            entityId: result.old.id,
            summary: `Payment #${result.old.id} edited → #${result.newId} (${result.old.amountSrc.toFixed(2)} ${result.old.currencyCode} → ${input.amountSrc}). Reason: ${reason}`,
            actorId,
        });
        return result.newId;
    }
    async afterApproved(userId, actorId, paymentId, source, direction) {
        await this.cache.del((0, wallet_cache_1.walletOverviewKey)(userId));
        await this.walletRead.invalidateLists();
        await this.invoices.invalidateLists();
        const noun = direction === 'withdrawal' ? 'withdrawal' : 'invoice payment';
        this.activity.record({
            action: source === 'admin'
                ? 'invoice_payment.recorded'
                : 'invoice_payment.approved',
            entityType: 'invoice-payment',
            entityId: paymentId,
            summary: source === 'admin'
                ? `Recorded a ${noun} for user #${userId}`
                : `Approved ${noun} request #${paymentId}`,
            actorId,
        });
        const type = direction === 'withdrawal'
            ? 'invoice.withdrawal_approved'
            : source === 'admin'
                ? 'invoice.payment_recorded'
                : 'invoice.request_approved';
        await this.notifications.emit({
            type,
            entityType: 'invoice-payment',
            entityId: paymentId.toString(),
            title: direction === 'withdrawal'
                ? 'Withdrawal approved'
                : source === 'admin'
                    ? 'Invoice payment recorded'
                    : 'Invoice payment approved',
            body: direction === 'withdrawal'
                ? 'Your withdrawal request was approved. See your wallet for the record.'
                : source === 'admin'
                    ? 'A payment against your invoice was recorded. See your wallet for the receipt.'
                    : 'Your invoice payment request was approved.',
            targets: [userId],
            data: { paymentId: paymentId.toString(), direction },
            actorId,
        });
    }
    parseId(raw, what) {
        try {
            return BigInt(raw);
        }
        catch {
            throw app_exception_1.AppException.validation(`Bad ${what} id.`);
        }
    }
};
exports.InvoicesWriteService = InvoicesWriteService;
exports.InvoicesWriteService = InvoicesWriteService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        notifications_service_1.NotificationsService,
        wallet_write_service_1.WalletWriteService,
        wallet_service_1.WalletService,
        invoices_service_1.InvoicesService])
], InvoicesWriteService);
//# sourceMappingURL=invoices-write.service.js.map