import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AppException } from '../common/errors/app.exception';
import { WalletWriteService } from '../wallet/wallet-write.service';
import { walletOverviewKey } from '../wallet/wallet.cache';
import { InvoicesService } from './invoices.service';
import {
  BankAccountInput,
  DecideInvoicePaymentInput,
  InvoiceDecision,
  RecordInvoicePaymentInput,
  RequestInvoicePaymentInput,
} from './invoices.models';

const D = Prisma.Decimal;
const DUPLICATE_KEY = 'P2002';
/** Paying within this of the outstanding is treated as "pay in full" — the
 *  wallet is zeroed exactly, so a blended-rate rounding cent can't strand it. */
const FULL_EPSILON = new D('0.01');

/** A payment resolved and validated, ready to commit as `approved`. */
interface Prepared {
  userId: bigint;
  amountSrc: Prisma.Decimal;
  amountBase: Prisma.Decimal;
  currencyCode: string;
  blendedRate: Prisma.Decimal;
  bankAccountId: bigint | null;
  bankNameSnap: string | null;
  accountNumberSnap: string | null;
  proofPath: string | null;
  note: string | null;
}

/**
 * Finance → Invoices — the WRITE side (046).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE ONE MONEY-MOVING PATH
 * ─────────────────────────────────────────────────────────────────────────────
 * `commitApproved` is the only method here that touches a balance. It runs in
 * ONE `$transaction`:
 *
 *   1. `SELECT withdrawn_base ... FOR UPDATE` — locks the merchant's rollup row
 *      so two admins (or an admin + an auto-settlement) cannot both spend the
 *      same outstanding amount.
 *   2. Re-read the outstanding from the LOCKED row — never from the list cache,
 *      never from the figure the client sent. A payment that now exceeds it is
 *      refused (the merchant's balance moved in his favour since the request).
 *   3. `WalletWriteService.applyInvoicePayout` writes the `kind='payout'`
 *      `wallet_txn` and folds `+amountBase` into `withdrawn_base`.
 *   4. The `wallet_invoice_payment` row is written / flipped to `approved` with
 *      the txn link set in the SAME statement. This method is the only writer
 *      of `wallet_txn_id`, so a non-approved row can never carry one;
 *      `uq_invpay_txn_link` backs the 1:1, and `ck_invpay_shape` enforces the
 *      `approved ⇒ decided_at` half (MySQL 8 bars the txn column from a CHECK —
 *      it is in an FK `ON DELETE SET NULL`).
 *
 * `requestPayment` moves NOTHING — it only inserts a `pending` row. `reject…`
 * moves nothing either. Money moves exclusively on an admin approval.
 */
@Injectable()
export class InvoicesWriteService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
    private readonly wallet: WalletWriteService,
    private readonly invoices: InvoicesService,
  ) {}

  // ── Admin: record a payment directly ─────────────────────────────────────

  async recordPayment(
    input: RecordInvoicePaymentInput,
    actorId: bigint,
  ): Promise<bigint> {
    const userId = this.parseId(input.userId, 'merchant');
    const prepared = await this.prepare(userId, {
      amountSrc: input.amountSrc,
      bankAccountId: input.bankAccountId ?? null,
      proofPath: input.proofPath ?? null,
      note: input.note ?? null,
    });
    const paymentId = await this.commitApproved(
      prepared,
      actorId,
      'admin',
      null,
    );

    await this.afterApproved(userId, actorId, paymentId, 'admin');
    return paymentId;
  }

  // ── Merchant: submit a pay request (no money moves) ──────────────────────

  async requestPayment(
    input: RequestInvoicePaymentInput,
    merchantId: bigint,
  ): Promise<bigint> {
    const prepared = await this.prepare(merchantId, {
      amountSrc: input.amountSrc,
      bankAccountId: input.bankAccountId ?? null,
      proofPath: input.proofPath ?? null,
      note: input.note ?? null,
    });

    let row: { id: bigint };
    try {
      row = await this.db.walletInvoicePayment.create({
        data: {
          userId: merchantId,
          bankAccountId: prepared.bankAccountId,
          bankNameSnap: prepared.bankNameSnap,
          accountNumberSnap: prepared.accountNumberSnap,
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
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        throw AppException.conflict(
          'You already have a payment request awaiting review. ' +
            'Wait for it to be decided before sending another.',
        );
      }
      throw e;
    }

    await this.invoices.invalidateLists();
    this.activity.record({
      action: 'invoice_payment.requested',
      entityType: 'invoice-payment',
      entityId: row.id,
      summary: `Merchant requested an invoice payment of ${prepared.amountSrc.toFixed(2)} ${prepared.currencyCode}`,
      actorId: merchantId,
    });
    // Tell whoever settles invoices that a request is waiting.
    await this.notifications.emit({
      type: 'invoice.request_submitted',
      entityType: 'invoice-payment',
      entityId: row.id.toString(),
      title: 'Invoice payment request',
      body: `A merchant submitted a payment of ${prepared.amountSrc.toFixed(2)} ${prepared.currencyCode} for review.`,
      data: { paymentId: row.id.toString(), userId: merchantId.toString() },
      actorId: merchantId,
    });
    return row.id;
  }

  // ── Admin: approve / reject a pending request ────────────────────────────

  async decide(
    input: DecideInvoicePaymentInput,
    actorId: bigint,
  ): Promise<bigint> {
    const id = this.parseId(input.id, 'payment');
    const row = await this.db.walletInvoicePayment.findUnique({
      where: { id },
    });
    if (!row) throw AppException.notFound('That request no longer exists.');
    if (row.status !== 'pending') {
      throw AppException.validation(
        `This request is already ${row.status}. Nothing to decide.`,
      );
    }

    if (input.decision === InvoiceDecision.reject) {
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
        summary: `Invoice payment request #${id} rejected`,
        actorId,
      });
      await this.notifications.emit({
        type: 'invoice.request_rejected',
        entityType: 'invoice-payment',
        entityId: id.toString(),
        title: 'Invoice payment declined',
        body: input.note
          ? `Your payment request was declined: ${input.note}`
          : 'Your invoice payment request was declined.',
        targets: [row.userId],
        data: { paymentId: id.toString() },
        actorId,
      });
      return id;
    }

    // approve → move the money against the LOCKED, current outstanding.
    await this.commitApproved(
      {
        userId: row.userId,
        amountSrc: row.amountSrc,
        amountBase: row.amountBase,
        currencyCode: row.currencyCode,
        blendedRate: row.blendedRate,
        bankAccountId: row.bankAccountId,
        bankNameSnap: row.bankNameSnap,
        accountNumberSnap: row.accountNumberSnap,
        proofPath: row.proofPath,
        note: input.note ?? row.note,
      },
      actorId,
      'merchant',
      id,
    );
    await this.afterApproved(row.userId, actorId, id, 'merchant');
    return id;
  }

  // ── Bank accounts ───────────────────────────────────────────────────────

  /**
   * Create or edit one bank account. `effectiveUserId` is decided by the
   * resolver: the merchant himself (merchant door) or `input.userId` (admin
   * door). A merchant reaching this with someone else's id is already refused
   * upstream.
   */
  async saveBankAccount(
    input: BankAccountInput,
    effectiveUserId: bigint,
    actorId: bigint,
  ): Promise<bigint> {
    const data = {
      userId: effectiveUserId,
      bankName: input.bankName.trim(),
      accountNumber: input.accountNumber.trim(),
      holderName: input.holderName?.trim() || null,
      countryId: input.countryId ?? null,
    };
    if (!data.bankName || !data.accountNumber) {
      throw AppException.validation(
        'Bank name and account number are required.',
      );
    }

    const id = input.id ? this.parseId(input.id, 'account') : null;

    return this.db
      .$transaction(async (tx) => {
        let rowId: bigint;
        if (id) {
          const existing = await tx.merchantBankAccount.findFirst({
            where: { id, deletedAt: null },
          });
          if (!existing) {
            throw AppException.notFound('That bank account no longer exists.');
          }
          if (existing.userId !== effectiveUserId) {
            // The owner is not editable — a moved account is a new account.
            throw AppException.forbidden();
          }
          await tx.merchantBankAccount.update({ where: { id }, data });
          rowId = id;
        } else {
          const created = await tx.merchantBankAccount.create({
            data: { ...data, createdBy: actorId },
            select: { id: true },
          });
          rowId = created.id;
        }

        // First account for this merchant, or an explicit "primary" tick → make
        // it the primary and clear any other. Done in-txn so `uq_mba_primary`
        // never sees two.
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

  async deleteBankAccount(
    id: bigint,
    effectiveUserId: bigint | null,
    actorId: bigint,
  ): Promise<boolean> {
    const row = await this.db.merchantBankAccount.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row)
      throw AppException.notFound('That bank account no longer exists.');
    if (effectiveUserId != null && row.userId !== effectiveUserId) {
      throw AppException.forbidden();
    }

    await this.db.merchantBankAccount.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        deletedBy: actorId,
        deletedBatch: randomUUID(),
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

  async setPrimary(
    id: bigint,
    effectiveUserId: bigint | null,
    actorId: bigint,
  ): Promise<boolean> {
    const row = await this.db.merchantBankAccount.findFirst({
      where: { id, deletedAt: null },
    });
    if (!row)
      throw AppException.notFound('That bank account no longer exists.');
    if (effectiveUserId != null && row.userId !== effectiveUserId) {
      throw AppException.forbidden();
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

  // ── internals ───────────────────────────────────────────────────────────

  private async promotePrimary(
    tx: Prisma.TransactionClient,
    userId: bigint,
    keepId: bigint,
  ): Promise<void> {
    await tx.merchantBankAccount.updateMany({
      where: { userId, deletedAt: null, isPrimary: true, id: { not: keepId } },
      data: { isPrimary: false },
    });
    await tx.merchantBankAccount.update({
      where: { id: keepId },
      data: { isPrimary: true },
    });
  }

  /**
   * Resolve currency + amounts + bank snapshot for a payment about to be made.
   * Runs OUTSIDE the money transaction — the authoritative outstanding check is
   * redone under the row lock in `commitApproved`.
   */
  private async prepare(
    userId: bigint,
    p: {
      amountSrc: string;
      bankAccountId: bigint | string | null;
      proofPath: string | null;
      note: string | null;
    },
  ): Promise<Prepared> {
    const rollup = await this.db.walletRollup.findUnique({ where: { userId } });
    if (!rollup || rollup.withdrawnBase.gte(0)) {
      throw AppException.validation('This merchant has nothing outstanding.');
    }
    const outstandingBase = rollup.withdrawnBase.negated();

    const currencies = await this.invoices.resolveCurrencies([userId]);
    const cur = currencies.get(userId.toString()) ?? {
      currency: 'USD',
      blendedRate: new D(1),
    };

    let amountSrc: Prisma.Decimal;
    try {
      amountSrc = new D(p.amountSrc);
    } catch {
      throw AppException.validation('Enter a valid amount.');
    }
    if (amountSrc.lte(0)) {
      throw AppException.validation('The amount must be greater than zero.');
    }

    let amountBase =
      cur.currency === 'USD'
        ? amountSrc
        : amountSrc.div(cur.blendedRate).toDecimalPlaces(2);

    if (amountBase.sub(outstandingBase).abs().lte(FULL_EPSILON)) {
      // Paying (essentially) in full — zero the wallet exactly.
      amountBase = outstandingBase;
    } else if (amountBase.gt(outstandingBase)) {
      throw AppException.validation(
        `That is more than the ${outstandingBase.toFixed(2)} USD outstanding. ` +
          'Overpayment is not allowed.',
      );
    }

    const bankId =
      p.bankAccountId != null && p.bankAccountId !== ''
        ? BigInt(p.bankAccountId)
        : null;
    let bank: { id: bigint; bankName: string; accountNumber: string } | null =
      null;
    if (bankId) {
      bank = await this.db.merchantBankAccount.findFirst({
        where: { id: bankId, userId, deletedAt: null },
        select: { id: true, bankName: true, accountNumber: true },
      });
      if (!bank) {
        throw AppException.validation('That bank account is not valid.');
      }
    } else {
      bank = await this.db.merchantBankAccount.findFirst({
        where: { userId, isPrimary: true, deletedAt: null },
        select: { id: true, bankName: true, accountNumber: true },
      });
    }

    return {
      userId,
      amountSrc: amountSrc.toDecimalPlaces(2),
      amountBase,
      currencyCode: cur.currency,
      blendedRate: cur.blendedRate,
      bankAccountId: bank?.id ?? null,
      bankNameSnap: bank?.bankName ?? null,
      accountNumberSnap: bank?.accountNumber ?? null,
      proofPath: p.proofPath,
      note: p.note,
    };
  }

  /**
   * The money move. One transaction, row lock, re-validate, write. When
   * `existingId` is set (approving a merchant request) that row is flipped to
   * `approved`; otherwise a fresh `approved` row is created (admin direct).
   */
  private async commitApproved(
    prepared: Prepared,
    actorId: bigint,
    source: 'admin' | 'merchant',
    existingId: bigint | null,
  ): Promise<bigint> {
    return this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ withdrawn_base: string }[]>`
        SELECT withdrawn_base FROM wallet_rollup WHERE user_id = ${prepared.userId} FOR UPDATE`;
      if (locked.length === 0) {
        throw AppException.validation('This merchant has nothing outstanding.');
      }
      const outstandingBase = new D(locked[0].withdrawn_base).negated();
      if (outstandingBase.lte(0)) {
        throw AppException.validation('This merchant has nothing outstanding.');
      }

      let amountBase = prepared.amountBase;
      if (amountBase.sub(outstandingBase).abs().lte(FULL_EPSILON)) {
        amountBase = outstandingBase;
      } else if (amountBase.gt(outstandingBase)) {
        throw AppException.validation(
          `The outstanding amount is now ${outstandingBase.toFixed(2)} USD, ` +
            'less than this payment. Reject the request and ask the merchant to resubmit.',
        );
      }

      const txnId = await this.wallet.applyInvoicePayout(tx, {
        userId: prepared.userId,
        amountBase,
        amountSrc: prepared.amountSrc,
        currencyCode: prepared.currencyCode,
        note: `Invoice payment (${source})`,
      });

      if (existingId) {
        await tx.walletInvoicePayment.update({
          where: { id: existingId },
          data: {
            status: 'approved',
            amountBase, // may have snapped to the exact outstanding
            walletTxnId: txnId,
            decidedBy: actorId,
            decidedAt: new Date(),
            note: prepared.note,
          },
        });
        return existingId;
      }

      const created = await tx.walletInvoicePayment.create({
        data: {
          userId: prepared.userId,
          bankAccountId: prepared.bankAccountId,
          bankNameSnap: prepared.bankNameSnap,
          accountNumberSnap: prepared.accountNumberSnap,
          amountSrc: prepared.amountSrc,
          currencyCode: prepared.currencyCode,
          amountBase,
          blendedRate: prepared.blendedRate,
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
      return created.id;
    });
  }

  private async afterApproved(
    userId: bigint,
    actorId: bigint,
    paymentId: bigint,
    source: 'admin' | 'merchant',
  ): Promise<void> {
    await this.cache.del(walletOverviewKey(userId));
    await this.invoices.invalidateLists();
    this.activity.record({
      action:
        source === 'admin'
          ? 'invoice_payment.recorded'
          : 'invoice_payment.approved',
      entityType: 'invoice-payment',
      entityId: paymentId,
      summary:
        source === 'admin'
          ? `Recorded an invoice payment for user #${userId}`
          : `Approved invoice payment request #${paymentId}`,
      actorId,
    });
    await this.notifications.emit({
      type:
        source === 'admin'
          ? 'invoice.payment_recorded'
          : 'invoice.request_approved',
      entityType: 'invoice-payment',
      entityId: paymentId.toString(),
      title:
        source === 'admin'
          ? 'Invoice payment recorded'
          : 'Invoice payment approved',
      body:
        source === 'admin'
          ? 'A payment against your invoice was recorded. See your wallet for the receipt.'
          : 'Your invoice payment request was approved.',
      targets: [userId],
      data: { paymentId: paymentId.toString() },
      actorId,
    });
  }

  private parseId(raw: string, what: string): bigint {
    try {
      return BigInt(raw);
    } catch {
      throw AppException.validation(`Bad ${what} id.`);
    }
  }
}
