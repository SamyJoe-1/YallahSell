import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import { walletOverviewKey } from './wallet.cache';
import { INVOICES_LIST_NS } from '../invoices/invoices.cache';
import { WalletService } from './wallet.service';
import { ReferralIndexService } from './referral-index.service';
import { writeJournal, type JournalEntry } from './wallet-journal';
import { withDeadlockRetry } from '../common/db/retry-transaction';
import { liveRates } from '../common/db/live-rates';
import {
  assertSameManualTxn,
  detailsJson,
  detailsText,
  isManualKind,
  manualLabel,
  manualMoney,
  type CreateManualWalletTxnInput,
} from './manual-txn';

/** Prisma transaction client. The settlement hooks demand one. */
type Tx = Prisma.TransactionClient;

/** The `orders` columns the wallet write path reads. */
export interface WalletApplyCtx {
  id: bigint;
  epoch: number;
  merchantId: bigint;
  currencyCode: string;
}

const D = Prisma.Decimal;
const DUPLICATE_KEY = 'P2002';

/**
 * The wallet's WRITE side — projections of `order_ledger` into the payable
 * layer (031), never a second record of money.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * TWO SHAPES OF METHOD, ON PURPOSE
 * ─────────────────────────────────────────────────────────────────────────────
 *   onSettled / onReversed   take a Tx and open none. They run INSIDE
 *                            `OrderApplyService.settleFinance` /
 *                            `reverseFinance`, in the same transaction as the
 *                            `order_ledger` write they mirror — so a wallet row
 *                            can never exist for a settlement that rolled back,
 *                            and vice versa.
 *   setTxnStatus             the accountant's approve / hold / reject. Its own
 *                            transaction because it is a standalone mutation,
 *                            and its own atomic rollup delta.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THE ROLLUP IS DELTA-MAINTAINED HERE AND NOT RECOMPUTED
 * ─────────────────────────────────────────────────────────────────────────────
 * `wallet_rollup` is cards 1 & 2 as ONE row per user. Re-summing `wallet_txn`
 * to keep it current would be a growing scan on a hot read path. Instead every
 * event that can move a settled figure — there are exactly three, and all are
 * rare and already transactional — folds its own signed delta in with an
 * atomic `increment`. The reconcile job (cold path) is what catches drift.
 */
@Injectable()
export class WalletWriteService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly wallet: WalletService,
    private readonly referrals: ReferralIndexService,
  ) {}

  // ───────────────────────────────────────────────────────────────────────────
  // Settlement hooks (called by OrderApplyService, inside its transaction)
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * A settlement just wrote its `order_ledger` rows. Roll the OWNER's share of
   * them (every account, `base_amount`) into one `wallet_txn` and add it to his
   * Withdrawn Balance.
   *
   * The company's own position (`order_ledger.user_id IS NULL`) is not a wallet
   * and is skipped. A settlement that nets to zero for the owner writes no row —
   * `ck_wtxn_gross` makes that structural.
   *
   * Idempotent: `settleFinance` already claims `order_phase_applied` before it
   * gets here, so this runs once per (order, epoch); the P2002 swallow on
   * `uq_wtxn_event` is the belt to that braces.
   */
  async onSettled(tx: Tx, order: WalletApplyCtx): Promise<void> {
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
    if (grossBase.isZero()) return;

    let txnId: bigint;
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
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        return; // Already projected this settlement. Rollup already moved.
      }
      throw e;
    }

    await this.applyRollupDelta(
      tx,
      order.merchantId,
      { withdrawn: grossBase },
      {
        event: 'order_settled',
        walletTxnId: txnId,
        orderId: order.id,
        epoch: order.epoch,
        deltaSrc: grossSrc,
        currencyCode: order.currencyCode,
      },
    );
  }

  /**
   * 130 — BILLING ON AGENCY. The PAYER's side of one settlement: roll the payer's
   * share of this order+epoch's ledger (its `fees` rows, negative) into ONE
   * `agency_fee` wallet transaction and add it to the payer's Withdrawn Balance
   * (so it goes negative = an invoice the agency settles through the normal
   * invoice flow).
   *
   * Called by `settleFinance` AFTER `onSettled` — i.e. the MERCHANT's rollup is
   * always written before the PAYER's. Every settlement takes its two locks in
   * that same fixed order, so two concurrent settlements of orders sharing a
   * merchant + agency cannot deadlock (and `withDeadlockRetry` wraps callers).
   * Idempotent: `uq_wtxn_event` (user, kind, order, epoch, revision) swallows a
   * replay, exactly like `onSettled`.
   */
  async onAgencyFee(tx: Tx, order: WalletApplyCtx, payerId: bigint): Promise<void> {
    const g = await tx.orderLedger.groupBy({
      by: ['userId'],
      where: { orderId: order.id, epoch: order.epoch, userId: payerId },
      _sum: { amount: true, baseAmount: true },
    });
    const grossBase = g[0]?._sum.baseAmount ?? new D(0);
    const grossSrc = g[0]?._sum.amount ?? new D(0);
    if (grossBase.isZero()) return;

    let txnId: bigint;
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
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        return;
      }
      throw e;
    }

    await this.applyRollupDelta(
      tx,
      payerId,
      { withdrawn: grossBase },
      {
        event: 'order_settled',
        walletTxnId: txnId,
        orderId: order.id,
        epoch: order.epoch,
        deltaSrc: grossSrc,
        currencyCode: order.currencyCode,
        note: `Fees of order #${order.id} (merchant #${order.merchantId})`,
      },
    );
  }

  /**
   * A refund gave the up-sell / cross-sell fee back and an AGENCY had paid it.
   * Its `agency_fee` row is rejected and replaced by the next revision, smaller
   * by that fee (no replacement when nothing is left), in the same card.
   * `backBase` / `backSrc` are positive. Runs after the merchant's rollup, the
   * same lock order as settlement.
   */
  async onAgencyFeeRefunded(
    tx: Tx,
    order: WalletApplyCtx,
    payerId: bigint,
    backBase: Prisma.Decimal,
    backSrc: Prisma.Decimal,
    actorId: bigint | null,
  ): Promise<void> {
    const old = await tx.walletTxn.findFirst({
      where: {
        orderId: order.id,
        epoch: order.epoch,
        kind: 'agency_fee',
        userId: payerId,
        status: { not: 'rejected' },
      },
      orderBy: { revision: 'desc' },
    });
    if (!old) return;
    const decided = { decidedBy: actorId, decidedAt: new Date() };
    await tx.walletTxn.update({
      where: { id: old.id },
      data: { status: 'rejected', note: 'refunded', ...decided },
    });
    const grossBase = old.grossBase.add(backBase);
    let txnId = old.id;
    if (!grossBase.isZero()) {
      const created = await tx.walletTxn.create({
        data: {
          userId: payerId,
          kind: 'agency_fee',
          orderId: order.id,
          epoch: order.epoch,
          revision: old.revision + 1,
          replacesTxnId: old.id,
          grossBase,
          grossSrc: old.grossSrc?.add(backSrc) ?? null,
          currencyCode: old.currencyCode,
          sourceUserId: old.sourceUserId,
          status: old.status,
          ...decided,
        },
        select: { id: true },
      });
      txnId = created.id;
    }
    await this.applyRollupDelta(
      tx,
      payerId,
      old.status === 'approved' ? { withdrawn: backBase } : { pending: backBase },
      {
        event: 'order_refunded',
        walletTxnId: txnId,
        orderId: order.id,
        epoch: order.epoch,
        deltaSrc: backSrc,
        currencyCode: order.currencyCode,
        note: `Up/cross-sell fee of refunded order #${order.id} given back`,
        actorId,
      },
    );
  }

  /**
   * A Reset unwound this order's money. Flip its current-epoch `wallet_txn` to
   * 'rejected' and back the amount out of whichever card it was in. The
   * `order_ledger` reversal rows are what actually moved the money; this keeps
   * the payable layer in step.
   *
   * Idempotent: once the row is 'rejected' the next call finds nothing.
   */
  async onReversed(tx: Tx, order: WalletApplyCtx): Promise<void> {
    const rows = await tx.walletTxn.findMany({
      where: {
        orderId: order.id,
        epoch: order.epoch,
        // 094: a refunded order has BOTH its payout and its mirror `refund` row
        // standing. Reset rejects the pair, so the rollup gets back exactly what
        // the refund kept (the fees) and nothing is double-counted.
        // 099: the affiliate's commission for this order+epoch is rejected with
        // it. (Refund and Return never reach here — they leave it standing.)
        // 130: the agency's fee row for this order+epoch goes with it.
        kind: { in: ['order', 'refund', 'commission', 'agency_fee'] },
        status: { not: 'rejected' },
      },
    });
    // Fixed lock order: the MERCHANT's rollup first, then everyone else's
    // (payer / affiliate) by id — the same order `settleFinance` writes them in.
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
      const delta =
        r.status === 'approved'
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

  /**
   * 099 — credit the referring affiliate for a DELIVERED order of a merchant who
   * signed up through his link. Runs inside `settleFinance`'s transaction, after
   * the phase claim, so it fires once per (order, epoch); `uq_wtxn_event` is the
   * belt to that braces.
   *
   * Paid at the same moment the merchant is paid (delivery for Payment OFF, Set
   * as paid for Payment ON). Written `approved` straight away, like a payout.
   * Reset (`onReversed`) and Refund (`onRefunded`) reject it; Return leaves it.
   *
   * Looks up two things and does nothing when either is missing: the merchant's
   * `users.referred_by` (NULL = organic signup) and the affiliate's rate for the
   * order's country (no row = no commission there).
   */
  async onCommission(
    tx: Tx,
    order: WalletApplyCtx & { countryId: number; exchangeRate: Prisma.Decimal },
  ): Promise<void> {
    // In-memory check first: an organic merchant (every merchant that predates
    // 099) leaves here with ZERO queries. See ReferralIndexService.
    const affiliateId = await this.referrals.referrerOf(order.merchantId);
    // A merchant can never earn from his own orders.
    if (affiliateId == null || affiliateId === order.merchantId) return;

    const rate = await tx.affiliateCommissionRate.findUnique({
      where: {
        affiliateUserId_countryId: {
          affiliateUserId: affiliateId,
          countryId: order.countryId,
        },
      },
      select: { amount: true, upsellAmount: true, crossAmount: true },
    });
    if (!rate) return;

    // 132 — up to three parts, any combination: per delivered order, plus a
    // per-UNIT amount for each up-sell / cross-sell unit on this order. Units
    // are counted by the line's kind, never the order's total quantity. Rows
    // that predate 132 have only `amount` and run no extra query.
    let grossSrc = new Prisma.Decimal(0);
    if (rate.amount && rate.amount.gt(0)) grossSrc = grossSrc.plus(rate.amount);
    if (rate.upsellAmount || rate.crossAmount) {
      const units = await tx.orderItem.groupBy({
        by: ['kind'],
        where: { orderId: order.id, kind: { in: ['up_sell', 'cross_sell'] } },
        _sum: { qty: true },
      });
      const qty = (k: 'up_sell' | 'cross_sell'): number =>
        units.find((u) => u.kind === k)?._sum.qty ?? 0;
      if (rate.upsellAmount) {
        grossSrc = grossSrc.plus(rate.upsellAmount.mul(qty('up_sell')));
      }
      if (rate.crossAmount) {
        grossSrc = grossSrc.plus(rate.crossAmount.mul(qty('cross_sell')));
      }
    }
    if (grossSrc.lte(0)) return;
    const grossBase = grossSrc
      .div(order.exchangeRate)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    if (grossBase.lte(0)) return;

    let txnId: bigint;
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
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        return;
      }
      throw e;
    }

    await this.applyRollupDelta(
      tx,
      affiliateId,
      { withdrawn: grossBase },
      {
        event: 'commission',
        walletTxnId: txnId,
        orderId: order.id,
        epoch: order.epoch,
        deltaSrc: grossSrc,
        currencyCode: order.currencyCode,
        note: `Affiliate commission — merchant #${order.merchantId}`,
      },
    );
  }

  /** True when this merchant was referred — see {@link ReferralIndexService}. */
  async isReferredMerchant(merchantId: bigint): Promise<boolean> {
    return (await this.referrals.referrerOf(merchantId)) !== null;
  }

  /**
   * Refuse a refund whose original payout is not `approved` — see `onRefunded`.
   * Public so `OrderApplyService.refund` can ask BEFORE it writes anything: the
   * cheap, expected refusals should never depend on a rollback to undo work.
   */
  async assertRefundable(tx: Tx, order: WalletApplyCtx): Promise<void> {
    const settlement = await tx.walletTxn.findFirst({
      where: {
        orderId: order.id,
        epoch: order.epoch,
        kind: 'order',
        userId: order.merchantId,
      },
      // 109: after an admin correction the epoch holds several revisions (the
      // rejected originals + the live one). The LATEST revision is the live
      // payout - judging the first (rejected) one would block every refund.
      orderBy: { revision: 'desc' },
      select: { status: true },
    });
    if (settlement && settlement.status !== 'approved') {
      throw AppException.validation(
        `The payout of this order is ${settlement.status} in the wallet — approve it before refunding.`,
        { rule: 'payout_not_approved' },
      );
    }
  }

  /**
   * A REFUND (094). Two writes, one transaction:
   *   1. the order's payout transaction is marked `rejected` (note 'refunded')
   *      and its amount backed out of the balance — the money it announced is
   *      gone;
   *   2. a NEGATIVE `refund` transaction for the FEES that stay charged
   *      (`feesBase` < 0, summed by the caller from the ledger) — so the merchant
   *      ends owing exactly the fees, and the accountant sees "Refunded".
   * Net effect on the balance = -(payout) + feesBase = -(revenue), the same as
   * mirroring the revenue; this is just how it reads in the grid.
   *
   * No fees → no refund row (`ck_wtxn_refund_shape` forbids zero); the rejected
   * payout alone says it. Refuses when the payout is pending/rejected already —
   * see `assertRefundable`.
   */
  async onRefunded(
    tx: Tx,
    order: WalletApplyCtx,
    feesBase: Prisma.Decimal,
    feesSrc: Prisma.Decimal,
    actorId: bigint | null,
  ): Promise<void> {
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
      await this.applyRollupDelta(
        tx,
        payout.userId,
        { withdrawn: payout.grossBase.negated() },
        {
          event: 'order_refunded',
          walletTxnId: payout.id,
          orderId: order.id,
          epoch: order.epoch,
          deltaSrc: payout.grossSrc?.negated() ?? null,
          currencyCode: payout.currencyCode,
          note: 'Order refunded — payout rejected',
          actorId,
        },
      );
    }

    // 099: a refund takes the affiliate's commission back too (same as reset).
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
      await this.applyRollupDelta(
        tx,
        c.userId,
        c.status === 'approved'
          ? { withdrawn: c.grossBase.negated() }
          : { pending: c.grossBase.negated() },
        {
          event: 'order_refunded',
          walletTxnId: c.id,
          orderId: order.id,
          epoch: order.epoch,
          deltaSrc: c.grossSrc?.negated() ?? null,
          currencyCode: c.currencyCode,
          note: 'Order refunded — affiliate commission rejected',
          actorId,
        },
      );
    }

    if (feesBase.isZero()) return;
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
    await this.applyRollupDelta(
      tx,
      order.merchantId,
      { withdrawn: feesBase },
      {
        event: 'order_refunded',
        walletTxnId: created.id,
        orderId: order.id,
        epoch: order.epoch,
        deltaSrc: feesSrc,
        currencyCode: order.currencyCode,
        note: 'Order refunded — fees kept',
        actorId,
      },
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Invoice settlement hook (called by InvoicesWriteService, inside its txn)
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * A merchant paid down his negative Withdrawn Balance (046). Write the
   * offsetting `wallet_txn` (`kind='payout'` — the value 031 reserved for a
   * cash movement not tied to an order) and fold `+amountBase` into
   * `wallet_rollup.withdrawn_base`, IN THE CALLER'S TRANSACTION.
   *
   * `order_ledger` is not touched: no order's economics changed. `uq_wtxn_event`
   * does not bind here — `order_id`/`epoch` are NULL and MySQL treats NULLs as
   * distinct, so each payment is its own row. Returns the new txn id, which the
   * caller stores on `wallet_invoice_payment.wallet_txn_id`.
   */
  async applyInvoicePayout(
    tx: Tx,
    p: {
      userId: bigint;
      amountBase: Prisma.Decimal;
      amountSrc: Prisma.Decimal;
      currencyCode: string;
      note: string;
    },
  ): Promise<bigint> {
    if (p.amountBase.lte(0)) {
      throw AppException.validation('An invoice payment must be positive.');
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
    await this.applyRollupDelta(
      tx,
      p.userId,
      { withdrawn: p.amountBase },
      {
        event: 'invoice_payment',
        walletTxnId: row.id,
        deltaSrc: p.amountSrc,
        currencyCode: p.currencyCode,
      },
    );
    return row.id;
  }

  /**
   * 052 — the mirror of {@link applyInvoicePayout}. A merchant drew down his
   * POSITIVE Withdrawn Balance (we owed him; we paid). Write a NEGATIVE
   * `wallet_txn (kind='payout')` and fold `-amountBase` into
   * `wallet_rollup.withdrawn_base`, IN THE CALLER'S TRANSACTION.
   *
   * `order_ledger` is untouched — a cash-out is not tied to an order. The txn's
   * `gross_base` IS the rollup delta (as it is for every payout row), so the
   * two can never disagree. `ck_wtxn_gross` only constrains `kind='order'`
   * rows, so the negative amount is legal. Returns the new txn id for the
   * caller to store on `wallet_invoice_payment.wallet_txn_id`.
   */
  async applyWithdrawal(
    tx: Tx,
    p: {
      userId: bigint;
      amountBase: Prisma.Decimal;
      amountSrc: Prisma.Decimal;
      currencyCode: string;
      note: string;
    },
  ): Promise<bigint> {
    if (p.amountBase.lte(0)) {
      throw AppException.validation('A withdrawal must be positive.');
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
    await this.applyRollupDelta(
      tx,
      p.userId,
      { withdrawn: signed },
      {
        event: 'withdrawal',
        walletTxnId: row.id,
        deltaSrc: p.amountSrc.negated(),
        currencyCode: p.currencyCode,
      },
    );
    return row.id;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Accountant workflow (its own transaction)
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * 105 — charge a store fee: one `store_fee` wallet_txn (negative, no order),
   * the Available balance goes down and the journal records why. Runs inside
   * the caller's transaction. `note` is the human reason shown in the grid.
   */
  async chargeStoreFee(
    tx: Tx,
    p: { userId: bigint; amountBase: Prisma.Decimal; note: string },
  ): Promise<bigint> {
    if (p.amountBase.lte(0)) throw AppException.validation('A fee must be positive.');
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

  /** Drop the cached cards after a store-fee commit. */
  async afterStoreFee(userId: bigint): Promise<void> {
    await this.cache.bumpVersion(`walletfees:${userId}`);
    await this.cache.del(walletOverviewKey(userId));
    // A store fee writes wallet_txn + wallet_rollup: the wallet grid and the
    // /wallets table read those, and only the balance card was refreshed.
    await this.wallet.invalidateLists();
  }

  /**
   * 141 — staff add money to a merchant's wallet, or take it off. Approved at
   * once: the row and the available balance move in one transaction. There is no
   * lower limit, a deduction may leave the merchant owing us.
   *
   * Idempotent on `idemKey`: the wallet row is locked first, so a double click
   * waits and then finds the first row.
   */
  async createManual(
    input: CreateManualWalletTxnInput,
    actorId: bigint,
  ): Promise<bigint> {
    const userId = BigInt(input.userId);
    const [owner, rates] = await Promise.all([
      // The same accounts the form's picker offers.
      this.db.users.findFirst({
        where: {
          id: userId,
          deleted_at: null,
          user_roles: {
            some: { roles: { key: { in: ['merchant', 'agency'] } } },
          },
        },
        select: { id: true },
      }),
      liveRates(this.db, [input.currencyCode]),
    ]);
    if (!owner) throw AppException.notFound('That merchant does not exist.');
    const { grossSrc, grossBase } = manualMoney(
      input,
      rates.get(input.currencyCode),
    );

    const r = await withDeadlockRetry(
      () =>
        this.db.$transaction(async (tx) => {
          // A wallet's first row has no rollup to lock; the user row always exists.
          await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
          await tx.$queryRaw`SELECT user_id FROM wallet_rollup WHERE user_id = ${userId} FOR UPDATE`;
          const dup = await tx.walletTxn.findUnique({
            where: { idemKey: input.idemKey },
          });
          if (dup) {
            assertSameManualTxn(dup, dup.userId === userId, input, grossSrc);
            return { id: dup.id, created: false };
          }
          const row = await tx.walletTxn.create({
            data: {
              userId,
              kind: input.type,
              grossBase,
              grossSrc,
              currencyCode: input.currencyCode,
              status: 'approved',
              details: detailsJson(input.details),
              proofPath: input.proofPath ?? null,
              idemKey: input.idemKey,
              decidedBy: actorId,
              decidedAt: new Date(),
            },
            select: { id: true },
          });
          await this.applyRollupDelta(
            tx,
            userId,
            { withdrawn: grossBase },
            {
              event: input.type,
              walletTxnId: row.id,
              deltaSrc: grossSrc,
              currencyCode: input.currencyCode,
              note: detailsText(input.details),
              actorId,
            },
          );
          return { id: row.id, created: true };
        }),
      `manual wallet txn #${userId}`,
    );
    if (r.created) {
      await this.cache.del(walletOverviewKey(userId));
      await this.wallet.invalidateLists();
      this.activity.record({
        action: 'wallet.manual_txn',
        entityType: 'wallet-txn',
        entityId: r.id,
        summary: `${manualLabel(input.type)} of ${grossSrc.abs().toFixed(2)} ${input.currencyCode} on the wallet of merchant #${userId}`,
        actorId,
      });
    }
    return r.id;
  }

  /**
   * Approve / hold / reject one settled transaction.
   *
   *   approved  feeds Withdrawn Balance (card 2)
   *   pending   feeds Pending Balance   (card 1)
   *   rejected  feeds neither
   *
   * `order_ledger` is NOT touched — the order's economics did not change, only
   * whether we are paying it. The move is a signed pair of rollup deltas.
   */
  async setTxnStatus(
    txnId: bigint,
    next: 'approved' | 'pending' | 'rejected',
    actorId: bigint,
    note: string | null,
  ): Promise<{ userId: bigint }> {
    // The owner never changes, so read it OUTSIDE the transaction: a read inside
    // would open the REPEATABLE READ snapshot before the locks below and make
    // the locked re-read stale.
    const pre = await this.db.walletTxn.findUnique({
      where: { id: txnId },
      select: { userId: true },
    });
    if (!pre) throw AppException.notFound('That transaction no longer exists.');
    const userId = await this.db.$transaction(async (tx) => {
      // Lock order = rollup THEN txn, the same as the wallet reset
      // (invoices-write) and every settlement path - the opposite order would
      // deadlock against them. The txn lock stops a concurrent correction or a
      // second status move acting on a status this call has not seen.
      await tx.$queryRaw`SELECT user_id FROM wallet_rollup WHERE user_id = ${pre.userId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM wallet_txn WHERE id = ${txnId} FOR UPDATE`;
      const row = await tx.walletTxn.findUnique({ where: { id: txnId } });
      if (!row)
        throw AppException.notFound('That transaction no longer exists.');
      if (row.kind !== 'order') {
        throw AppException.validation(
          'Only order settlements carry an approval status.',
        );
      }
      if (row.status === next) return row.userId; // idempotent no-op

      const from = this.bucketDelta(row.status, row.grossBase.negated());
      const to = this.bucketDelta(next, row.grossBase);
      const withdrawn = (from.withdrawn ?? new D(0)).add(
        to.withdrawn ?? new D(0),
      );
      // Same direction and proportion in the row's own currency.
      const deltaSrc =
        row.grossSrc && !row.grossBase.isZero()
          ? withdrawn.mul(row.grossSrc).div(row.grossBase)
          : null;
      await this.applyRollupDelta(
        tx,
        row.userId,
        {
          pending: (from.pending ?? new D(0)).add(to.pending ?? new D(0)),
          withdrawn,
        },
        {
          event: 'status_change',
          walletTxnId: row.id,
          orderId: row.orderId,
          epoch: row.epoch,
          deltaSrc,
          currencyCode: row.currencyCode,
          note: `${row.status} -> ${next}`,
          actorId,
        },
      );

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

    // All three invalidations run BEFORE the mutation resolves — the
    // frontend's success toast and its immediate refetch (`refresh()`) must
    // never race a cache that hasn't been told about the change yet.
    // `INVOICES_LIST_NS` is bumped too: this moved `wallet_rollup`, which the
    // `/wallets` table reads live — see `invoices.cache.ts` for why a bare
    // constant (not `InvoicesService`) is imported here.
    await this.cache.del(walletOverviewKey(userId));
    await this.wallet.invalidateLists();
    await this.cache.bumpVersion(INVOICES_LIST_NS);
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

  // ───────────────────────────────────────────────────────────────────────────
  // Admin feed: hard delete + the 30-day sweep
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Hard-delete ONE transaction off the admin Transactions feed.
   *
   * DOES NOT TOUCH `wallet_rollup`. This is a deliberate design decision by the
   * owner, not an oversight: cards 1 & 2 (`wallet_rollup`) are the durable
   * lifetime ledger; `wallet_txn` rows are a rolling ~30-day window of line
   * items (see {@link purgeExpired}). Removing a row prunes the log, it does
   * not reverse money — the same semantics the sweep runs on.
   *
   * Known, accepted edge cases (both rare, both bounded to one row):
   *  - A `Reset` on the order AFTER its row is gone can't flip it to 'rejected',
   *    so `onReversed` won't back its delta out. The order's `order_ledger`
   *    reversal still runs; only the payable projection is missing.
   *  - A re-settlement of the same (order, epoch) after a delete writes a fresh
   *    row and re-applies its rollup delta — `uq_wtxn_event` no longer blocks
   *    it. That double-counts in the rollup. Deleting a still-live order's row
   *    is out of normal use; the reconcile job is the backstop.
   */
  async deleteTxn(txnId: bigint, actorId: bigint): Promise<{ userId: bigint }> {
    const row = await this.db.walletTxn.findUnique({ where: { id: txnId } });
    if (!row) throw AppException.notFound('That transaction no longer exists.');
    // 141 — the Available card SUMS these rows, so deleting one would move the
    // card and not the real balance.
    if (isManualKind(row.kind)) {
      throw AppException.validation(
        'A compensation or deduction cannot be deleted. Create the opposite one instead.',
      );
    }
    // The Available card knows from this row that the wallet was reset.
    if (row.kind === 'adjustment') {
      throw AppException.validation('A wallet reset cannot be deleted.');
    }

    // A live withdrawal / invoice payment IS money: Total Withdrawn is summed
    // from these rows and the Available card was moved by them. Pruning one
    // without backing its move out left the stored balance short by the amount
    // while the export (summed from rows) was right — two different numbers.
    // So its balance move is reversed in the SAME transaction, under the rollup
    // lock, and the payment record behind it is rejected (never left "approved"
    // with a missing transaction).
    if (row.kind === 'payout' && row.status === 'approved') {
      await this.db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT user_id FROM wallet_rollup WHERE user_id = ${row.userId} FOR UPDATE`;
        const live = await tx.walletTxn.findUnique({ where: { id: txnId } });
        if (!live || live.status !== 'approved') return; // lost a race — nothing to back out
        await this.applyRollupDelta(
          tx,
          live.userId,
          { withdrawn: live.grossBase.negated() },
          {
            event: 'txn_corrected',
            walletTxnId: null,
            deltaSrc: live.grossSrc?.negated() ?? null,
            currencyCode: live.currencyCode,
            note: `Payout #${txnId} deleted — balance restored`,
            actorId,
          },
        );
        await tx.walletInvoicePayment.updateMany({
          where: { walletTxnId: txnId },
          data: {
            status: 'rejected',
            note: 'Deleted',
            decidedBy: actorId,
            decidedAt: new Date(),
          },
        });
        await tx.walletTxn.delete({ where: { id: txnId } });
      });
      await this.cache.del(walletOverviewKey(row.userId));
      await this.cache.bumpVersion(INVOICES_LIST_NS);
    } else {
      await this.db.walletTxn.delete({ where: { id: txnId } });
    }
    // The row itself is gone from every page it could appear on — the admin
    // feed AND the caller's own grid. An order row's balance stays (see the
    // class doc above); a payout's was restored just above.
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

  /**
   * The nightly sweep: hard-delete every settled/rejected row older than
   * `days` (default 30). `pending` rows are KEPT — an accountant has parked
   * them and they still need a decision.
   *
   * Cold path (once a day, off the request path): one `DELETE … WHERE
   * created_at <= ? AND status <> 'pending'`, `idx_wtxn_feed` drives the range.
   * No rollup delta — same reasoning as {@link deleteTxn}.
   */
  async purgeExpired(days = 30): Promise<number> {
    const cutoff = new Date(Date.now() - days * 86_400_000);
    const { count } = await this.db.walletTxn.deleteMany({
      where: {
        createdAt: { lte: cutoff },
        status: { not: 'pending' },
        // 046: a `kind='payout'` row is an invoice PAYMENT — it carries the
        // proof-of-transfer link (`wallet_invoice_payment.wallet_txn_id`) and
        // is a permanent financial record, not a rolling line item. Only
        // settlement rows (`kind='order'`) are windowed.
        kind: { in: ['order', 'refund'] },
      },
    });
    return count;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Rollup primitive
  // ───────────────────────────────────────────────────────────────────────────

  /** Which card a status feeds, as a signed delta. */
  bucketDelta(
    status: string,
    amount: Prisma.Decimal,
  ): { pending?: Prisma.Decimal; withdrawn?: Prisma.Decimal } {
    if (status === 'approved') return { withdrawn: amount };
    if (status === 'pending') return { pending: amount };
    return {}; // rejected → neither card
  }

  /**
   * Atomic, lazy-create rollup update. `ver` increments on every touch so a
   * stale wallet document is detectable, and the increments are done by the DB
   * so two concurrent settlements for the same user cannot lose one.
   */
  async applyRollupDelta(
    tx: Tx,
    userId: bigint,
    d: { pending?: Prisma.Decimal; withdrawn?: Prisma.Decimal },
    // REQUIRED, not optional: every path that can move the balance must say
    // what moved it, so a new write path cannot silently skip the journal (078).
    journal: JournalEntry,
  ): Promise<void> {
    const pending = d.pending ?? new D(0);
    const withdrawn = d.withdrawn ?? new D(0);
    if (pending.isZero() && withdrawn.isZero()) return;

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

    // Available-balance moves only (the statement tracks the available balance).
    if (!withdrawn.isZero()) {
      await writeJournal(tx, userId, withdrawn, journal);
    }
  }
}
