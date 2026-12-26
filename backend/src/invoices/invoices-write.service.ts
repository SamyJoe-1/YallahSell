import { writeJournal } from '../wallet/wallet-journal';
import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AppException } from '../common/errors/app.exception';
import { WalletWriteService } from '../wallet/wallet-write.service';
import { WalletService } from '../wallet/wallet.service';
import { walletOverviewKey } from '../wallet/wallet.cache';
import { withdrawCap } from '../wallet/wallet-hold';
import { InvoicesService } from './invoices.service';
import { PAYMENT_EDIT_WINDOW_DAYS, paymentEditDeadline } from './payment-edit';
import {
  BankAccountInput,
  DecideInvoicePaymentInput,
  EditInvoicePaymentInput,
  InvoiceDecision,
  RecordInvoicePaymentInput,
  RequestInvoicePaymentInput,
} from './invoices.models';
import { bankFields } from './bank-fields';
import { withdrawMinimum } from './withdraw-minimum';

const D = Prisma.Decimal;
const DUPLICATE_KEY = 'P2002';
/** Paying within this of the outstanding is treated as "pay in full" — the
 *  wallet is zeroed exactly, so a blended-rate rounding cent can't strand it. */
const FULL_EPSILON = new D('0.01');

/** Which side of the balance a request settles (052). */
type Direction = 'invoice' | 'withdrawal';

const nothingToPay = (direction: Direction, balance: Prisma.Decimal): string =>
  direction === 'invoice'
    ? 'This merchant has nothing outstanding.'
    : balance.gt(0)
      ? 'All of this balance is on hold. There is nothing to withdraw.'
      : 'This merchant has no balance to withdraw.';

/** A payment resolved and validated, ready to commit as `approved`. */
interface Prepared {
  userId: bigint;
  direction: Direction;
  amountSrc: Prisma.Decimal;
  amountBase: Prisma.Decimal;
  currencyCode: string;
  blendedRate: Prisma.Decimal;
  bankAccountId: bigint | null;
  bankNameSnap: string | null;
  fieldsSnap: Prisma.InputJsonValue | undefined;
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
    private readonly walletRead: WalletService,
    private readonly invoices: InvoicesService,
  ) {}

  // ── Admin: record a payment directly ─────────────────────────────────────

  async recordPayment(
    input: RecordInvoicePaymentInput,
    actorId: bigint,
  ): Promise<bigint> {
    const userId = this.parseId(input.userId, 'merchant');
    // The direction is the sign of the merchant's live balance, never a client
    // field — an admin "Paid" on a debtor and "Pay out" on a creditor are the
    // same mutation with the sign flipped.
    const direction = await this.directionFor(userId);
    const prepared = await this.prepare(userId, direction, {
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

    await this.afterApproved(userId, actorId, paymentId, 'admin', direction);
    return paymentId;
  }

  // ── Merchant: submit a request (no money moves) ─────────────────────────

  async requestPayment(
    input: RequestInvoicePaymentInput,
    merchantId: bigint,
    direction: Direction,
  ): Promise<bigint> {
    // Paying an invoice needs his transfer receipt; withdrawing his own money
    // does not — the platform is the one who pays, and attaches its own proof.
    if (direction === 'invoice' && !input.proofPath) {
      throw AppException.validation('Attach your payment proof.');
    }
    const prepared = await this.prepare(merchantId, direction, {
      amountSrc: input.amountSrc,
      bankAccountId: input.bankAccountId ?? null,
      proofPath: input.proofPath ?? null,
      note: input.note ?? null,
    });

    // Only his own request: a staff pay-out or edit has no floor.
    if (direction === 'withdrawal') {
      const cur = {
        currency: prepared.currencyCode,
        blendedRate: prepared.blendedRate,
      };
      const min = withdrawMinimum(cur);
      const below =
        cur.currency === 'SAR'
          ? prepared.amountSrc.lt(min.src)
          : prepared.amountBase.lt(min.base);
      if (below) {
        throw AppException.validation(
          `The minimum withdrawal is ${min.src.toFixed(2)} ${cur.currency}.`,
        );
      }
    }

    const noun = direction === 'withdrawal' ? 'withdrawal' : 'invoice payment';
    let row: { id: bigint };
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
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        throw AppException.conflict(
          `You already have a ${noun} request awaiting review. ` +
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
      summary: `Merchant requested a ${noun} of ${prepared.amountSrc.toFixed(2)} ${prepared.currencyCode}`,
      actorId: merchantId,
    });
    // Tell whoever settles invoices that a request is waiting. Every staffer who
    // can open the Wallets page holds `wallet.invoices.settle`, so this reaches
    // all of them.
    await this.notifications.emit({
      type:
        direction === 'withdrawal'
          ? 'invoice.withdrawal_submitted'
          : 'invoice.request_submitted',
      entityType: 'invoice-payment',
      entityId: row.id.toString(),
      title:
        direction === 'withdrawal'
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
    const direction: Direction =
      row.direction === 'withdrawal' ? 'withdrawal' : 'invoice';
    const noun = direction === 'withdrawal' ? 'withdrawal' : 'invoice payment';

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
        summary: `${noun[0].toUpperCase()}${noun.slice(1)} request #${id} rejected`,
        actorId,
      });
      await this.notifications.emit({
        type:
          direction === 'withdrawal'
            ? 'invoice.withdrawal_rejected'
            : 'invoice.request_rejected',
        entityType: 'invoice-payment',
        entityId: id.toString(),
        title:
          direction === 'withdrawal'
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

    // approve → move the money against the LOCKED, current balance.
    await this.commitApproved(
      {
        userId: row.userId,
        direction,
        amountSrc: row.amountSrc,
        amountBase: row.amountBase,
        currencyCode: row.currencyCode,
        blendedRate: row.blendedRate,
        bankAccountId: row.bankAccountId,
        bankNameSnap: row.bankNameSnap,
        fieldsSnap: row.fieldsSnap ?? undefined,
        // Sender's receipt: the merchant's own on an invoice payment; the
        // platform's (optional, given now) on a withdrawal it is about to pay.
        proofPath: input.proofPath ?? row.proofPath,
        note: input.note ?? row.note,
      },
      actorId,
      'merchant',
      id,
    );
    await this.afterApproved(row.userId, actorId, id, 'merchant', direction);
    return id;
  }

  // ── Admin: reset every wallet to zero (052) ─────────────────────────────

  /**
   * The "Reset all wallets" button. Zeroes `withdrawn_base` AND `pending_base`
   * for every merchant, in EITHER direction, and leaves each one a public
   * `wallet_txn` line so the move is visible in his history.
   *
   * SCALE (doctrine §5): `wallet_rollup` is one row per user, so at 100k
   * merchants this is a bounded but large sweep. It is a COLD path (an admin
   * clicks it by hand, rarely), so "slow but fine" — but never one giant lock:
   * the work is chunked by `user_id`, one short transaction per chunk, and a
   * Redis `setNx` guard stops a double-click from running it twice.
   *
   * Per merchant, inside the chunk transaction:
   *   1. flip his `pending` order settlements to `rejected` (note 'reset') so
   *      the pending bucket has nothing left to represent;
   *   2. if `withdrawn_base <> 0`, write one `kind='adjustment'` txn for
   *      `-withdrawn_base` — the row he sees, "Wallet reset";
   *   3. `withdrawn_base = 0, pending_base = 0, ver = ver + 1`;
   *   4. reject any open `wallet_invoice_payment` — its basis is gone.
   */
  async resetAllWallets(actorId: bigint): Promise<{ affected: number }> {
    const LOCK = 'wallet:reset:lock';
    const got = await this.cache.setNx(LOCK, String(actorId), 600);
    if (!got) {
      throw AppException.conflict(
        'A wallet reset is already running. Give it a minute.',
      );
    }
    const batchId = randomUUID();
    try {
      const CHUNK = 500;
      let cursor = 0n;
      let affected = 0;
      const touched: bigint[] = [];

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
        if (slice.length === 0) break;
        cursor = slice[slice.length - 1].userId;

        await this.db.$transaction(async (tx) => {
          for (const r of slice) {
            await this.resetUserWalletInTx(tx, r.userId, actorId);
          }
        });

        for (const r of slice) touched.push(r.userId);
        affected += slice.length;
      }

      // Post-commit fan-out. The balances are already durable; everything here
      // is best-effort and must NOT hold the response open across a 10k-merchant
      // batch.
      //   • caches: one variadic DEL per 500 keys (a stale card is the visible
      //     failure, so this half is still awaited);
      //   • notifications: fired and NOT awaited — one bell line per merchant,
      //     in chunks, off the request path.
      for (let i = 0; i < touched.length; i += 500) {
        await this.cache.del(
          ...touched.slice(i, i + 500).map((u) => walletOverviewKey(u)),
        );
      }
      // The sweep also wrote a fresh 'adjustment' `wallet_txn` row per touched
      // merchant with a non-zero balance — the /transactions feed's cache must
      // orphan too, same reasoning as `afterApproved` above.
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
          } catch {
            /* best-effort; the reset itself is durable */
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
    } finally {
      await this.cache.del(LOCK);
    }
  }

  /**
   * The per-merchant body shared by `resetAllWallets` (looped inside its own
   * chunk transaction) and `resetOneWallet` (its own single-row transaction).
   * MUST be called with a row lock already implied by the caller's `tx` — this
   * function takes it itself via `FOR UPDATE`, so either caller is safe to run
   * concurrently with the other for a DIFFERENT user, and serializes on the
   * same user via the lock. Returns `false` when the wallet was already zero
   * (nothing to do — not an error).
   */
  private async resetUserWalletInTx(
    tx: Prisma.TransactionClient,
    userId: bigint,
    actorId: bigint,
  ): Promise<boolean> {
    const locked = await tx.$queryRaw<
      { withdrawn_base: string; pending_base: string }[]
    >`SELECT withdrawn_base, pending_base FROM wallet_rollup
        WHERE user_id = ${userId} FOR UPDATE`;
    if (locked.length === 0) return false;
    // A hold (143) is on the balance being wiped; left behind it would swallow
    // the next money he earns.
    await tx.walletHold.deleteMany({ where: { userId } });
    const wb = new D(locked[0].withdrawn_base);
    const pb = new D(locked[0].pending_base);
    if (wb.isZero() && pb.isZero()) return false;

    await tx.walletTxn.updateMany({
      where: { userId, status: 'pending', kind: 'order' },
      data: {
        status: 'rejected',
        note: 'reset',
        decidedBy: actorId,
        decidedAt: new Date(),
      },
    });

    let resetTxnId: bigint | null = null;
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

    // Journal the zeroing, AFTER the update (row still locked) — 078.
    if (!wb.isZero()) {
      await writeJournal(tx, userId, wb.negated(), {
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

  /**
   * "Reset wallet" scoped to ONE merchant — the Wallets row/bulk action.
   * Same transactional, all-or-nothing body as `resetAllWallets` (§5), just a
   * single-row lock instead of a chunked sweep, so no fleet-wide Redis guard
   * is needed: the `FOR UPDATE` on that one row is the whole concurrency
   * story. Same cache key invalidated (scoped to this user), same
   * `invoice.wallet_reset` notification, its own activity verb since the
   * entity id is a real user here, not null.
   */
  async resetOneWallet(userId: bigint, actorId: bigint): Promise<boolean> {
    const exists = await this.db.walletRollup.findUnique({
      where: { userId },
      select: { userId: true },
    });
    if (!exists) {
      throw AppException.notFound('This user has no wallet to reset.');
    }

    const affected = await this.db.$transaction((tx) =>
      this.resetUserWalletInTx(tx, userId, actorId),
    );
    if (!affected) return false;

    // Same reasoning as `afterApproved`: a fresh 'adjustment' `wallet_txn` row
    // just landed for this user, visible on /transactions.
    await this.cache.del(walletOverviewKey(userId));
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
        data: { batchId: randomUUID() },
        actorId,
      })
      .catch(() => {
        /* best-effort; the reset itself is durable */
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

  /** The side of a merchant's balance right now: below zero ⇒ he owes us. */
  private async directionFor(userId: bigint): Promise<Direction> {
    const rollup = await this.db.walletRollup.findUnique({ where: { userId } });
    return (rollup?.withdrawnBase ?? new D(0)).isNegative()
      ? 'invoice'
      : 'withdrawal';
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
      fields: input.fields.map((f) => ({
        key: f.key.trim(),
        value: f.value.trim(),
      })),
      holderName: input.holderName?.trim() || null,
      countryCode: input.countryCode?.trim().toUpperCase() || null,
    };
    if (
      !data.bankName ||
      data.fields.length === 0 ||
      data.fields.some((f) => !f.key || !f.value)
    ) {
      throw AppException.validation(
        'Bank name and at least one account detail are required.',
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
    direction: Direction,
    p: {
      amountSrc: string;
      bankAccountId: bigint | string | null;
      proofPath: string | null;
      note: string | null;
    },
    /** `editPayment` passes its open transaction so the cap is checked against
     *  the balance AFTER the old payment was backed out. */
    client: Pick<
      Prisma.TransactionClient,
      'walletRollup' | 'walletHold'
    > = this.db,
    /** `editPayment`: what the payment being replaced had already paid out. */
    alreadyPaid?: Prisma.Decimal,
  ): Promise<Prepared> {
    const rollup = await client.walletRollup.findUnique({ where: { userId } });
    const hold = await client.walletHold.findUnique({ where: { userId } });
    const currencies = await this.invoices.resolveCurrencies([userId]);
    const cur = currencies.get(userId.toString()) ?? {
      currency: 'USD',
      blendedRate: new D(1),
    };
    const balance = rollup?.withdrawnBase ?? new D(0);
    // The cap is the balance magnitude. `invoice` needs it below zero (he owes
    // us), `withdrawal` needs it above (we owe him) and leaves the hold (143)
    // alone. The authoritative re-check is redone under the row lock in
    // `commitApproved`.
    const capBase =
      direction === 'invoice'
        ? balance.negated()
        : withdrawCap(balance, hold, cur, alreadyPaid);
    if (capBase.lte(0)) {
      throw AppException.validation(nothingToPay(direction, balance));
    }
    const outstandingBase = capBase;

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
      // (Essentially) the whole balance — zero the wallet exactly so a
      // blended-rate rounding cent can't strand it.
      amountBase = outstandingBase;
    } else if (amountBase.gt(outstandingBase)) {
      throw AppException.validation(
        direction === 'invoice'
          ? `That is more than the ${outstandingBase.toFixed(2)} USD outstanding. Overpayment is not allowed.`
          : `That is more than the ${outstandingBase.toFixed(2)} USD available to withdraw.`,
      );
    }

    const bankId =
      p.bankAccountId != null && p.bankAccountId !== ''
        ? BigInt(p.bankAccountId)
        : null;
    let bank: {
      id: bigint;
      bankName: string;
      fields: Prisma.JsonValue;
    } | null = null;
    if (bankId) {
      bank = await this.db.merchantBankAccount.findFirst({
        where: { id: bankId, userId, deletedAt: null },
        select: { id: true, bankName: true, fields: true },
      });
      if (!bank) {
        throw AppException.validation('That bank account is not valid.');
      }
    } else {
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
      // A Json column takes `undefined` (not `null`) for SQL NULL.
      fieldsSnap: bank
        ? bankFields(bank.fields).map(({ key, value }) => ({ key, value }))
        : undefined,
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
    const done = await this.db.$transaction((tx) =>
      this.commitApprovedTx(tx, prepared, actorId, source, existingId),
    );
    return done.id;
  }

  /**
   * The body of {@link commitApproved}, runnable inside a caller's transaction.
   * Returns the payment id AND the wallet txn it wrote (the edit links it).
   */
  private async commitApprovedTx(
    tx: Prisma.TransactionClient,
    prepared: Prepared,
    actorId: bigint,
    source: 'admin' | 'merchant',
    existingId: bigint | null,
    alreadyPaid?: Prisma.Decimal,
  ): Promise<{ id: bigint; txnId: bigint }> {
    const isInvoice = prepared.direction === 'invoice';
    {
      const locked = await tx.$queryRaw<{ withdrawn_base: string }[]>`
        SELECT withdrawn_base FROM wallet_rollup WHERE user_id = ${prepared.userId} FOR UPDATE`;
      const balance = new D(locked[0]?.withdrawn_base ?? 0);
      // Read after the lock: setting a hold takes the same one, so this is the
      // hold in force right now.
      const hold = isInvoice
        ? null
        : await tx.walletHold.findUnique({
            where: { userId: prepared.userId },
          });
      // The cap under the lock — the CURRENT balance magnitude, not the figure
      // the client sent and not the list cache.
      const outstandingBase = isInvoice
        ? balance.negated()
        : withdrawCap(
            balance,
            hold,
            {
              currency: prepared.currencyCode,
              blendedRate: prepared.blendedRate,
            },
            alreadyPaid,
          );
      if (outstandingBase.lte(0)) {
        throw AppException.validation(
          nothingToPay(prepared.direction, balance),
        );
      }

      let amountBase = prepared.amountBase;
      if (amountBase.sub(outstandingBase).abs().lte(FULL_EPSILON)) {
        amountBase = outstandingBase;
      } else if (amountBase.gt(outstandingBase)) {
        throw AppException.validation(
          `The ${isInvoice ? 'outstanding' : 'available'} amount is now ` +
            `${outstandingBase.toFixed(2)} USD, less than this ` +
            `${isInvoice ? 'payment' : 'withdrawal'}. Reject the request and ask the merchant to resubmit.`,
        );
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

      // The balance this payment moved, stamped under the row lock above so the
      // "before / after" a merchant sees is exact (077). A withdrawal draws the
      // balance down; an invoice payment lifts it toward zero.
      const balanceBeforeBase = balance;
      const balanceAfterBase = isInvoice
        ? balance.add(amountBase)
        : balance.sub(amountBase);

      if (existingId) {
        await tx.walletInvoicePayment.update({
          where: { id: existingId },
          data: {
            status: 'approved',
            amountBase, // may have snapped to the exact balance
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

  // ── Admin: edit an approved payment (replace it) ─────────────────────────

  /**
   * Edit an already-APPROVED withdrawal / invoice payment, within
   * {@link PAYMENT_EDIT_WINDOW_DAYS} of it being approved.
   *
   * "Edit" = clone and replace, never an in-place update of a ledger row. In
   * ONE transaction, under the merchant's rollup row lock:
   *   1. the old payment → `rejected`, its `payout` wallet_txn → `rejected`;
   *   2. the old balance move is backed out (journal event `txn_corrected`);
   *   3. the new figures are validated against the balance AFTER that
   *      back-out and committed through the same money path as a fresh
   *      payment (`commitApprovedTx`) — new txn, new balance move, new journal.
   * A second edit finds the old row already rejected and is refused, so two
   * admins can't both replace it. Nothing else (orders, other rows) is touched.
   */
  async editPayment(
    input: EditInvoicePaymentInput,
    actorId: bigint,
  ): Promise<bigint> {
    const reason = (input.reason ?? '').trim();
    if (reason.length < 3) {
      throw AppException.validation(
        'Write the reason for the edit (at least 3 characters).',
      );
    }
    const id = this.parseId(input.id, 'payment');
    const pre = await this.db.walletInvoicePayment.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!pre) throw AppException.notFound('That payment no longer exists.');

    const result = await this.db.$transaction(async (tx) => {
      // Lock order: rollup, then the payment row — same order every money path
      // uses, so none can deadlock against this one.
      await tx.$queryRaw`SELECT user_id FROM wallet_rollup WHERE user_id = ${pre.userId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM wallet_invoice_payment WHERE id = ${id} FOR UPDATE`;
      const old = await tx.walletInvoicePayment.findUnique({ where: { id } });
      if (!old) throw AppException.notFound('That payment no longer exists.');
      if (old.status !== 'approved' || !old.walletTxnId) {
        throw AppException.conflict(
          'Only an approved payment can be edited — this one is ' +
            `${old.status}. If it was already edited, reload to see the new one.`,
        );
      }
      const since = old.decidedAt ?? old.createdAt;
      if (Date.now() > paymentEditDeadline(since).getTime()) {
        throw AppException.validation(
          `This payment is older than ${PAYMENT_EDIT_WINDOW_DAYS} days and can no longer be edited.`,
        );
      }
      const oldTxn = await tx.walletTxn.findUnique({
        where: { id: old.walletTxnId },
      });
      if (!oldTxn || oldTxn.status !== 'approved') {
        throw AppException.conflict('The transaction behind this payment is no longer live.');
      }

      // 1 + 2. Reject the old pair and back its balance move out.
      const stamp = { decidedBy: actorId, decidedAt: new Date() };
      // The rejection note is EXACTLY what the admin typed — nothing added.
      await tx.walletTxn.update({
        where: { id: oldTxn.id },
        data: { status: 'rejected', note: reason.slice(0, 500), ...stamp },
      });
      await tx.walletInvoicePayment.update({
        where: { id: old.id },
        data: { status: 'rejected', note: reason.slice(0, 500), ...stamp },
      });
      await this.wallet.applyRollupDelta(
        tx,
        old.userId,
        { withdrawn: oldTxn.grossBase.negated() },
        {
          event: 'txn_corrected',
          walletTxnId: oldTxn.id,
          deltaSrc: oldTxn.grossSrc?.negated() ?? null,
          currencyCode: oldTxn.currencyCode,
          note: `Edit: payment #${old.id} rejected`,
          actorId,
        },
      );

      // 3. The replacement, validated against the restored balance.
      const direction: Direction = input.direction
        ? (input.direction as Direction)
        : old.direction === 'withdrawal'
          ? 'withdrawal'
          : 'invoice';
      const alreadyPaid =
        direction === 'withdrawal' && old.direction === 'withdrawal'
          ? old.amountBase
          : undefined;
      const keep = <T>(v: T | null | undefined, fallback: T): T =>
        v === undefined || v === null ? fallback : v;
      const prepared = await this.prepare(
        old.userId,
        direction,
        {
          amountSrc: input.amountSrc,
          bankAccountId: keep(input.bankAccountId, old.bankAccountId?.toString() ?? null),
          proofPath: keep(input.proofPath, old.proofPath),
          note: `${input.note ?? ''}`.trim() || null,
        },
        tx,
        alreadyPaid,
      );
      // The new payment's note is EXACTLY what the admin typed — nothing added.
      // The old → new link lives in `wallet_txn.replaces_txn_id`, not in the text.
      const made = await this.commitApprovedTx(
        tx,
        prepared,
        actorId,
        'admin',
        null,
        alreadyPaid,
      );
      await tx.walletTxn.update({
        where: { id: made.txnId },
        data: { replacesTxnId: oldTxn.id },
      });
      const newId = made.id;
      return { newId, old, direction };
    });

    await this.cache.del(walletOverviewKey(result.old.userId));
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

  private async afterApproved(
    userId: bigint,
    actorId: bigint,
    paymentId: bigint,
    source: 'admin' | 'merchant',
    direction: Direction,
  ): Promise<void> {
    // `commitApproved` just wrote a `kind='payout'` `wallet_txn` row — it is a
    // new row on the /transactions feed (and the merchant's own grid), so that
    // list cache needs the same invalidation as the Invoices/Wallets list and
    // the overview card. All three run before this resolves.
    await this.cache.del(walletOverviewKey(userId));
    await this.walletRead.invalidateLists();
    await this.invoices.invalidateLists();
    const noun = direction === 'withdrawal' ? 'withdrawal' : 'invoice payment';
    this.activity.record({
      action:
        source === 'admin'
          ? 'invoice_payment.recorded'
          : 'invoice_payment.approved',
      entityType: 'invoice-payment',
      entityId: paymentId,
      summary:
        source === 'admin'
          ? `Recorded a ${noun} for user #${userId}`
          : `Approved ${noun} request #${paymentId}`,
      actorId,
    });
    const type:
      | 'invoice.payment_recorded'
      | 'invoice.request_approved'
      | 'invoice.withdrawal_approved' =
      direction === 'withdrawal'
        ? 'invoice.withdrawal_approved'
        : source === 'admin'
          ? 'invoice.payment_recorded'
          : 'invoice.request_approved';
    await this.notifications.emit({
      type,
      entityType: 'invoice-payment',
      entityId: paymentId.toString(),
      title:
        direction === 'withdrawal'
          ? 'Withdrawal approved'
          : source === 'admin'
            ? 'Invoice payment recorded'
            : 'Invoice payment approved',
      body:
        direction === 'withdrawal'
          ? 'Your withdrawal request was approved. See your wallet for the record.'
          : source === 'admin'
            ? 'A payment against your invoice was recorded. See your wallet for the receipt.'
            : 'Your invoice payment request was approved.',
      targets: [userId],
      data: { paymentId: paymentId.toString(), direction },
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
