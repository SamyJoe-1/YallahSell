import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import { walletOverviewKey } from './wallet.cache';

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

    try {
      await tx.walletTxn.create({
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
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        return; // Already projected this settlement. Rollup already moved.
      }
      throw e;
    }

    await this.applyRollupDelta(tx, order.merchantId, { withdrawn: grossBase });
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
        kind: 'order',
        status: { not: 'rejected' },
      },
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
      await this.applyRollupDelta(tx, r.userId, delta);
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Accountant workflow (its own transaction)
  // ───────────────────────────────────────────────────────────────────────────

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
    const userId = await this.db.$transaction(async (tx) => {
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
      await this.applyRollupDelta(tx, row.userId, {
        pending: (from.pending ?? new D(0)).add(to.pending ?? new D(0)),
        withdrawn: (from.withdrawn ?? new D(0)).add(to.withdrawn ?? new D(0)),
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

    await this.cache.del(walletOverviewKey(userId));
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
  // Rollup primitive
  // ───────────────────────────────────────────────────────────────────────────

  /** Which card a status feeds, as a signed delta. */
  private bucketDelta(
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
  private async applyRollupDelta(
    tx: Tx,
    userId: bigint,
    d: { pending?: Prisma.Decimal; withdrawn?: Prisma.Decimal },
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
  }
}
