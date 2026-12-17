import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma, type TraderWalletTxn } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import { withDeadlockRetry } from '../common/db/retry-transaction';
import {
  buildCredits,
  toUsd,
  walletMoney,
  withdrawalBase,
  type BalanceGroup,
  type DueLine,
  type WalletMoney,
} from './trader-wallet.calc';
import { TRADER_WALLET_NS } from './trader-wallet.cache';
import { liveRates } from '../common/db/live-rates';
import {
  assertSameManualTxn,
  detailsJson,
  isManualKind,
  manualLabel,
  manualMoney,
  type CreateManualTraderTxnInput,
} from '../wallet/manual-txn';

type Tx = Prisma.TransactionClient;
type Dec = Prisma.Decimal;
type Status = 'approved' | 'pending' | 'rejected';

/** The `orders` columns the hooks read (a subset of OrderApplyService's context). */
export interface TraderOrderCtx {
  id: bigint;
  epoch: number;
  countryId: number;
  currencyCode: string;
  exchangeRate: Dec;
}

const D = Prisma.Decimal;

/**
 * The trader wallet's WRITE side (140). Separate from `WalletWriteService`: it
 * reads no row of the merchant wallet and writes none.
 *
 *   onPaid / onRefunded / onReset   run INSIDE OrderApplyService's transaction,
 *       right after the merchant's money, with the order row already locked. A
 *       trader row therefore exists if and only if the order event committed.
 *   setStatus / correct / withdraw  staff actions, each its own transaction.
 *       Lock order is always order → trader → transaction. The `traders` row lock
 *       is the wallet's mutex: two withdrawals can never both see one balance.
 *
 * The balance is never stored, it is the SUM of the approved rows (covered by
 * `idx_twtxn_sum`), so no counter can drift from the list on screen.
 */
@Injectable()
export class TraderWalletWriteService {
  private readonly logger = new Logger(TraderWalletWriteService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
  ) {}

  // ── Order hooks (inside the caller's transaction) ──────────────────────────

  /** The order was just set as paid: credit each line's trader, amounts frozen. */
  async onPaid(
    tx: Tx,
    order: TraderOrderCtx,
    actorId: bigint | null,
  ): Promise<void> {
    const rows = await tx.$queryRaw<
      {
        id: bigint;
        sku_id: bigint;
        product_id: number;
        kind: string;
        qty: number;
        trader_id: number | null;
        due_trader_id: number | null;
        amount: Dec;
        currency_code: string;
      }[]
    >`SELECT oi.id, oi.sku_id, oi.product_id, oi.kind, oi.qty, s.trader_id, d.trader_id AS due_trader_id, d.amount, d.currency_code
        FROM order_items oi
        JOIN product_skus s ON s.id = oi.sku_id
        JOIN trader_due d ON d.product_id = oi.product_id AND d.country_id = s.country_id
       WHERE oi.order_id = ${order.id}
       ORDER BY oi.id`;
    if (rows.length === 0) return;
    const lines: DueLine[] = rows.map((r) => ({
      itemId: BigInt(r.id),
      skuId: BigInt(r.sku_id),
      productId: Number(r.product_id),
      kind: r.kind,
      qty: Number(r.qty),
      dueTraderId: r.due_trader_id === null ? null : Number(r.due_trader_id),
      skuTraderId: r.trader_id === null ? null : Number(r.trader_id),
      amount: new D(r.amount),
      currencyCode: r.currency_code,
    }));

    const links = await tx.productTrader.findMany({
      where: {
        productId: { in: [...new Set(lines.map((l) => l.productId))] },
        trader: { deletedAt: null },
      },
      select: { productId: true, traderId: true },
    });
    const linked = new Map<number, number[]>();
    for (const l of links) {
      linked.set(l.productId, [...(linked.get(l.productId) ?? []), l.traderId]);
    }

    const rates = await liveRates(
      tx,
      lines.map((l) => l.currencyCode),
    );
    const { credits, skipped, unclear } = buildCredits(lines, linked, (cur) =>
      // Same currency as the order → the rate the order itself is settled at.
      cur === order.currencyCode && order.exchangeRate.gt(0)
        ? order.exchangeRate
        : (rates.get(cur) ?? null),
    );
    for (const s of skipped) {
      // The Due dialog only accepts currencies that have a rate, so this means
      // the rate was removed afterwards. Never block the merchant's payment.
      this.logger.error(
        `order #${order.id}: no exchange rate for ${s.currencyCode}, trader due of product #${s.productId} NOT credited`,
      );
    }
    for (const u of unclear) {
      this.logger.error(
        `order #${order.id}: product #${u.productId} has several traders and none is chosen in Due Trader, NOT credited`,
      );
    }
    for (const c of credits) {
      await tx.traderWalletTxn.create({
        data: {
          traderId: c.traderId,
          kind: 'order',
          orderId: order.id,
          epoch: order.epoch,
          countryId: order.countryId,
          qty: c.qty,
          grossBase: c.grossBase,
          currencyCode: c.currencyCode,
          grossSrc: c.grossSrc,
          exchangeRate: c.exchangeRate,
          lines: c.lines as unknown as Prisma.InputJsonValue,
          createdBy: actorId,
        },
      });
    }
  }

  /**
   * The paid order was refunded: the exact amount that counted is taken back as a
   * negative mirror row. A credit that was on hold never counted, so it is simply
   * rejected. May push the balance below zero when the money was already
   * withdrawn — the trader then owes it, and the next orders cover it.
   */
  async onRefunded(
    tx: Tx,
    order: Pick<TraderOrderCtx, 'id' | 'epoch'>,
    actorId: bigint | null,
  ): Promise<void> {
    const rows = await tx.traderWalletTxn.findMany({
      where: {
        orderId: order.id,
        epoch: order.epoch,
        kind: 'order',
        status: { not: 'rejected' },
      },
      orderBy: { id: 'asc' },
    });
    for (const r of rows) {
      if (r.status === 'pending') {
        await tx.traderWalletTxn.update({
          where: { id: r.id },
          data: this.decided('rejected', actorId, 'refunded'),
        });
        continue;
      }
      await tx.traderWalletTxn.create({
        data: {
          traderId: r.traderId,
          kind: 'refund',
          orderId: r.orderId,
          epoch: r.epoch,
          countryId: r.countryId,
          qty: -r.qty,
          grossBase: r.grossBase.negated(),
          currencyCode: r.currencyCode,
          grossSrc: r.grossSrc.negated(),
          exchangeRate: r.exchangeRate,
          lines: r.lines ?? Prisma.DbNull,
          note: 'Refunded',
          createdBy: actorId,
        },
      });
    }
  }

  /**
   * The order was reset: everything it gave this epoch stops counting (a refund
   * and its credit are rejected together, so nothing is taken twice). Paying the
   * order again writes fresh rows under the next epoch.
   */
  async onReset(
    tx: Tx,
    order: Pick<TraderOrderCtx, 'id' | 'epoch'>,
    actorId: bigint | null,
  ): Promise<void> {
    await tx.traderWalletTxn.updateMany({
      where: {
        orderId: order.id,
        epoch: order.epoch,
        status: { not: 'rejected' },
      },
      data: this.decided('rejected', actorId, 'reset'),
    });
  }

  // ── Staff actions ──────────────────────────────────────────────────────────

  /** Approve / hold / reject an order credit, or reject / restore a withdrawal. */
  async setStatus(
    txnId: bigint,
    next: Status,
    actorId: bigint,
    note: string | null,
  ): Promise<void> {
    const changed = await this.onLockedTxn(txnId, async (tx, row) => {
      if (row.kind === 'refund') {
        throw AppException.validation(
          'A refund follows its order, so its status cannot be changed.',
        );
      }
      if (isManualKind(row.kind)) {
        throw AppException.validation(
          'A compensation or deduction cannot change status. Create the opposite one instead.',
        );
      }
      if (row.status === next) return false;
      if (row.kind === 'order') await this.assertOrderStillPaid(tx, row);
      if (row.kind === 'withdrawal') {
        if (next === 'pending') {
          throw AppException.validation(
            'A withdrawal is either approved or rejected.',
          );
        }
        if (next === 'approved') {
          const m = await this.balance(tx, row.traderId);
          if (row.grossBase.abs().gt(m.available.base)) {
            throw AppException.validation(
              'The available balance no longer covers this withdrawal.',
              { rule: 'insufficient_balance' },
            );
          }
        }
      }
      await tx.traderWalletTxn.update({
        where: { id: row.id },
        data: this.decided(
          next,
          actorId,
          note ?? (row.kind === 'withdrawal' ? row.note : null),
        ),
      });
      return true;
    });
    if (!changed) return;
    await this.invalidate();
    this.activity.record({
      action: 'trader_wallet.txn_status_changed',
      entityType: 'trader-wallet-txn',
      entityId: txnId,
      summary: `Trader transaction #${txnId} set to ${next}`,
      actorId,
    });
  }

  /**
   * Fix a wrong credit: the old row is rejected with the reason, and a new
   * revision carries the corrected amount at the SAME rate. A later refund
   * mirrors the corrected amount, because it mirrors the row that counts.
   */
  async correct(
    txnId: bigint,
    amountSrc: string,
    note: string,
    actorId: bigint,
  ): Promise<bigint> {
    const amount = new D(amountSrc);
    const { id, before } = await this.onLockedTxn(txnId, async (tx, row) => {
      if (row.kind !== 'order' || row.status === 'rejected') {
        throw AppException.validation(
          'Only a live order payout can be corrected.',
        );
      }
      await this.assertOrderStillPaid(tx, row);
      if (amount.eq(row.grossSrc)) {
        throw AppException.validation(
          'The new amount is the same as the old one.',
        );
      }
      await tx.traderWalletTxn.update({
        where: { id: row.id },
        data: this.decided('rejected', actorId, note),
      });
      const created = await tx.traderWalletTxn.create({
        data: {
          traderId: row.traderId,
          kind: 'order',
          status: row.status,
          orderId: row.orderId,
          epoch: row.epoch,
          countryId: row.countryId,
          revision: row.revision + 1,
          replacesTxnId: row.id,
          qty: row.qty,
          grossBase: toUsd(amount, row.exchangeRate),
          currencyCode: row.currencyCode,
          grossSrc: amount,
          exchangeRate: row.exchangeRate,
          lines: row.lines ?? Prisma.DbNull,
          note: `Correction of #${row.id}`,
          createdBy: actorId,
        },
        select: { id: true },
      });
      return { id: created.id, before: row.grossSrc.toFixed(2) };
    });
    await this.invalidate();
    this.activity.record({
      action: 'trader_wallet.txn_corrected',
      entityType: 'trader-wallet-txn',
      entityId: id,
      summary: `Trader transaction #${txnId} corrected`,
      diff: { amount: [before, amount.toFixed(2)] },
      actorId,
    });
    return id;
  }

  /**
   * Record money paid out to the trader. `currencyCode` is the currency the form
   * showed; if the wallet has since moved to another one the amount would mean
   * something else, so the call is refused rather than reinterpreted.
   * `idemKey` makes a retry return the first withdrawal instead of a second one.
   */
  async withdraw(
    input: {
      traderId: number;
      amount: string;
      currencyCode: string;
      note: string | null;
      proofPath: string | null;
      idemKey: string;
    },
    actorId: bigint,
  ): Promise<bigint> {
    const amount = new D(input.amount);
    const r = await withDeadlockRetry(
      () =>
        this.db.$transaction(async (tx) => {
          await this.lockTrader(tx, input.traderId);
          const dup = await tx.traderWalletTxn.findUnique({
            where: { idemKey: input.idemKey },
          });
          if (dup) {
            if (
              dup.traderId !== input.traderId ||
              dup.currencyCode !== input.currencyCode ||
              !dup.grossSrc.negated().eq(amount)
            ) {
              throw AppException.conflict(
                'This request was already used for another withdrawal.',
              );
            }
            return { id: dup.id, created: false };
          }
          const m = await this.balance(tx, input.traderId);
          if (m.currencyCode !== input.currencyCode) {
            throw AppException.conflict(
              'The wallet balance just changed. Reload the page and try again.',
              { rule: 'currency_changed' },
            );
          }
          if (amount.gt(m.available.src)) {
            throw AppException.validation(
              `The available balance is ${m.available.src.toFixed(2)} ${m.currencyCode}.`,
              { rule: 'insufficient_balance' },
            );
          }
          const base = withdrawalBase(amount, m.available);
          const row = await tx.traderWalletTxn.create({
            data: {
              traderId: input.traderId,
              kind: 'withdrawal',
              grossBase: base.negated(),
              currencyCode: m.currencyCode,
              grossSrc: amount.negated(),
              exchangeRate: base.isZero()
                ? new D(1)
                : amount.div(base).toDecimalPlaces(6, D.ROUND_HALF_UP),
              note: input.note,
              proofPath: input.proofPath,
              idemKey: input.idemKey,
              createdBy: actorId,
              decidedBy: actorId,
              decidedAt: new Date(),
            },
            select: { id: true },
          });
          return { id: row.id, created: true };
        }),
      `trader withdraw #${input.traderId}`,
    );
    if (r.created) {
      await this.invalidate();
      this.activity.record({
        action: 'trader_wallet.withdrawn',
        entityType: 'trader-wallet-txn',
        entityId: r.id,
        summary: `Paid ${amount.toFixed(2)} ${input.currencyCode} to trader #${input.traderId}`,
        actorId,
      });
    }
    return r.id;
  }

  /**
   * 141 — staff add money to a trader's wallet, or take it off. Approved at
   * once. No lower limit: a deduction may leave the trader owing us.
   */
  async createManual(
    input: CreateManualTraderTxnInput,
    actorId: bigint,
  ): Promise<bigint> {
    const traderId = Number(input.traderId);
    const rate = (await liveRates(this.db, [input.currencyCode])).get(
      input.currencyCode,
    );
    const { grossSrc, grossBase } = manualMoney(input, rate);
    const r = await withDeadlockRetry(
      () =>
        this.db.$transaction(async (tx) => {
          await this.lockTrader(tx, traderId);
          const dup = await tx.traderWalletTxn.findUnique({
            where: { idemKey: input.idemKey },
          });
          if (dup) {
            assertSameManualTxn(
              dup,
              dup.traderId === traderId,
              input,
              grossSrc,
            );
            return { id: dup.id, created: false };
          }
          const row = await tx.traderWalletTxn.create({
            data: {
              traderId,
              kind: input.type,
              grossBase,
              currencyCode: input.currencyCode,
              grossSrc,
              exchangeRate: rate!,
              details: detailsJson(input.details),
              proofPath: input.proofPath ?? null,
              idemKey: input.idemKey,
              createdBy: actorId,
              decidedBy: actorId,
              decidedAt: new Date(),
            },
            select: { id: true },
          });
          return { id: row.id, created: true };
        }),
      `manual trader txn #${traderId}`,
    );
    if (r.created) {
      await this.invalidate();
      this.activity.record({
        action: 'trader_wallet.manual_txn',
        entityType: 'trader-wallet-txn',
        entityId: r.id,
        summary: `${manualLabel(input.type)} of ${grossSrc.abs().toFixed(2)} ${input.currencyCode} on the wallet of trader #${traderId}`,
        actorId,
      });
    }
    return r.id;
  }

  // ── Shared ─────────────────────────────────────────────────────────────────

  async invalidate(): Promise<void> {
    await this.cache.bumpVersion(TRADER_WALLET_NS);
  }

  /** The wallet's approved money right now. Uncached: decisions are made on it. */
  async balance(
    db: Tx | CatalogPrismaService,
    traderId: number,
  ): Promise<WalletMoney> {
    return walletMoney(await balanceGroups(db, traderId));
  }

  /**
   * Run `work` on a transaction row with order → trader → row locked. The owner
   * and order of a row never change, so they are read outside: a plain read
   * inside would open the snapshot before the locks and make the re-read stale.
   */
  private async onLockedTxn<T>(
    txnId: bigint,
    work: (tx: Tx, row: TraderWalletTxn) => Promise<T>,
  ): Promise<T> {
    const gone = (): AppException =>
      AppException.notFound('That transaction no longer exists.');
    const pre = await this.db.traderWalletTxn.findUnique({
      where: { id: txnId },
      select: { traderId: true, orderId: true },
    });
    if (!pre) throw gone();
    return withDeadlockRetry(
      () =>
        this.db.$transaction(async (tx) => {
          if (pre.orderId !== null) {
            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${pre.orderId} FOR UPDATE`;
          }
          await this.lockTrader(tx, pre.traderId);
          await tx.$queryRaw`SELECT id FROM trader_wallet_txn WHERE id = ${txnId} FOR UPDATE`;
          const row = await tx.traderWalletTxn.findUnique({
            where: { id: txnId },
          });
          if (!row) throw gone();
          return work(tx, row);
        }),
      `trader txn #${txnId}`,
    );
  }

  private async lockTrader(tx: Tx, traderId: number): Promise<void> {
    const t = await tx.$queryRaw<
      { id: number }[]
    >`SELECT id FROM traders WHERE id = ${traderId} FOR UPDATE`;
    if (t.length === 0) {
      throw AppException.notFound('That trader does not exist.');
    }
  }

  /** A credit can only be judged while its order is still paid, same epoch. */
  private async assertOrderStillPaid(
    tx: Tx,
    row: TraderWalletTxn,
  ): Promise<void> {
    const [order, replacedBy] = await Promise.all([
      tx.order.findUnique({
        where: { id: row.orderId! },
        select: { payment: true, epoch: true },
      }),
      tx.traderWalletTxn.findUnique({
        where: { replacesTxnId: row.id },
        select: { id: true },
      }),
    ]);
    if (replacedBy) {
      throw AppException.validation(
        `This transaction was replaced by #${replacedBy.id}.`,
      );
    }
    if (!order || order.payment !== 'paid' || order.epoch !== row.epoch) {
      throw AppException.validation(
        'This order is no longer paid, so its payout cannot be changed.',
        { rule: 'order_not_paid' },
      );
    }
  }

  private decided(
    status: Status,
    actorId: bigint | null,
    note: string | null,
  ): {
    status: Status;
    note: string | null;
    decidedBy: bigint | null;
    decidedAt: Date;
  } {
    return { status, note, decidedBy: actorId, decidedAt: new Date() };
  }
}

/** Approved money per currency, split into earned (net of refunds) and withdrawn. */
export async function balanceGroups(
  db: Tx | CatalogPrismaService,
  traderId: number,
): Promise<BalanceGroup[]> {
  const rows = await db.traderWalletTxn.groupBy({
    by: ['kind', 'currencyCode'],
    where: { traderId, status: 'approved' },
    _sum: { grossBase: true, grossSrc: true },
  });
  return toBalanceGroups(
    rows.map((r) => ({
      kind: r.kind,
      currencyCode: r.currencyCode,
      base: r._sum.grossBase ?? new D(0),
      src: r._sum.grossSrc ?? new D(0),
    })),
  );
}

export function toBalanceGroups(
  rows: readonly {
    kind: string;
    currencyCode: string;
    base: Prisma.Decimal;
    src: Prisma.Decimal;
  }[],
): BalanceGroup[] {
  const out = new Map<string, BalanceGroup>();
  for (const r of rows) {
    const { base, src } = r;
    const g = out.get(r.currencyCode) ?? {
      currencyCode: r.currencyCode,
      dueBase: new D(0),
      dueSrc: new D(0),
      withdrawnBase: new D(0),
      withdrawnSrc: new D(0),
      manualBase: new D(0),
      manualSrc: new D(0),
    };
    if (r.kind === 'withdrawal') {
      g.withdrawnBase = g.withdrawnBase.sub(base);
      g.withdrawnSrc = g.withdrawnSrc.sub(src);
    } else if (isManualKind(r.kind)) {
      g.manualBase = g.manualBase.add(base);
      g.manualSrc = g.manualSrc.add(src);
    } else {
      g.dueBase = g.dueBase.add(base);
      g.dueSrc = g.dueSrc.add(src);
    }
    out.set(r.currencyCode, g);
  }
  return [...out.values()];
}
