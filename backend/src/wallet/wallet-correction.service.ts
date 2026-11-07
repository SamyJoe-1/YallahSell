import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import { walletOverviewKey } from './wallet.cache';
import { INVOICES_LIST_NS } from '../invoices/invoices.cache';
import { WalletService } from './wallet.service';
import { WalletWriteService } from './wallet-write.service';
import {
  computeOrderCorrection,
  MONEY_RE,
  toBase,
  type CorrectionCostLine,
  type CorrectionFee,
  type CorrectedBreakdown,
  type OrderCorrectionDraft,
} from './wallet-correction.calc';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
const ZERO = new D(0);

const MAX_FEES = 40;
const MAX_COST_LINES = 100;
const KINDS = ['order', 'refund', 'commission'] as const;
type CorrectableKind = (typeof KINDS)[number];
const COST_KINDS = ['primary', 'up_sell', 'cross_sell', 'free_gift'] as const;

/** What the admin sends. Decimal strings; every field optional at the wire. */
export interface CorrectionInput {
  txnId: string;
  /** Why the OLD transaction is being rejected. Required on confirm. */
  note?: string | null;
  // order kind
  primaryTotal?: string | null;
  primaryCostTotal?: string | null;
  deliveryLegFee?: string | null;
  callcenterFee?: string | null;
  rtoFee?: string | null;
  primaryOther?: string | null;
  liftTotal?: string | null;
  liftCostTotal?: string | null;
  freeGiftCost?: string | null;
  liftOther?: string | null;
  costLines?: { productId: number; kind: string; qty: number; unitCost: string }[] | null;
  fees?: CorrectionFee[] | null;
  // refund / commission kind
  amountSrc?: string | null;
}

export interface CorrectionPreview {
  breakdown: CorrectedBreakdown | null;
  costLines: {
    productId: number;
    kind: string;
    qty: number;
    unitCost: string;
    lineCost: string;
  }[];
  fees: CorrectionFee[];
  currencyCode: string | null;
  grossSrc: string | null;
  grossBase: string;
  /** New minus old, in the order currency (null for a USD-only row). */
  deltaSrc: string | null;
  deltaBase: string;
  /** Which card moves: the available balance or the pending one. */
  affects: 'withdrawn' | 'pending';
  balanceBeforeBase: string;
  balanceAfterBase: string;
}

interface Computed {
  grossSrc: Dec | null;
  grossBase: Dec;
  snapshot: Prisma.InputJsonValue;
  preview: Omit<
    CorrectionPreview,
    | 'deltaSrc'
    | 'deltaBase'
    | 'affects'
    | 'balanceBeforeBase'
    | 'balanceAfterBase'
  >;
}

type TxnRow = Prisma.WalletTxnGetPayload<Record<string, never>>;

/**
 * Admin "Edit transaction" — a WALLET-ONLY correction.
 *
 * The wrong `wallet_txn` is REJECTED (with the admin's mandatory note) and a
 * replacement row carrying the corrected numbers is written, in ONE database
 * transaction together with the rollup + journal moves. Nothing on the order
 * side is read for writing or written: `orders`, `order_items`, `order_fees`
 * and `order_ledger` stay exactly as they were. The settle() math is not
 * re-run against the order — the admin's numbers ARE the new truth of the
 * wallet row, stored on the row (`correction` JSON) and rendered from there.
 *
 * Cache policy: nothing is cached here. The preview and the confirm are admin
 * mutations / drawer-click reads; after commit the same three invalidations
 * `setTxnStatus` performs run (overview key, wallet lists, invoices list).
 *
 * Concurrency: the OLD row is locked `FOR UPDATE` first, and the replacement
 * carries `replaces_txn_id` under a UNIQUE index — two admins (or a double
 * click) correcting the same row cannot both win; the loser gets a clear error
 * and nothing moves.
 */
@Injectable()
export class WalletCorrectionService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly write: WalletWriteService,
    private readonly wallet: WalletService,
  ) {}

  // ── Preview (no writes) ────────────────────────────────────────────────────

  async preview(input: CorrectionInput): Promise<CorrectionPreview> {
    const row = await this.load(this.db, input.txnId);
    const c = await this.compute(this.db, row, input);
    const roll = await this.db.walletRollup.findUnique({
      where: { userId: row.userId },
    });
    return this.toPreview(row, c, roll?.withdrawnBase ?? ZERO);
  }

  // ── Confirm ────────────────────────────────────────────────────────────────

  async correct(
    input: CorrectionInput,
    actorId: bigint,
  ): Promise<{ newTxnId: bigint; userId: bigint }> {
    const note = (input.note ?? '').trim();
    if (note.length < 3) {
      throw AppException.validation(
        'Write the reason for rejecting the old transaction (at least 3 characters).',
      );
    }
    if (note.length > 480) {
      throw AppException.validation('The note is too long (480 characters max).');
    }

    const id = this.parseId(input.txnId);
    // Owner read OUTSIDE the transaction (see setTxnStatus: snapshot + lock order).
    const pre = await this.db.walletTxn.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!pre) throw AppException.notFound('That transaction no longer exists.');

    const result = await this.db.$transaction(async (tx) => {
      // Lock order rollup THEN txn - same as setTxnStatus, the wallet reset and
      // the settlement hooks - so none of them can deadlock against this.
      await tx.$queryRaw`SELECT user_id FROM wallet_rollup WHERE user_id = ${pre.userId} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM wallet_txn WHERE id = ${id} FOR UPDATE`;
      const old = await this.load(tx, input.txnId);
      if (old.status === 'rejected') {
        throw AppException.conflict(
          'This transaction is already rejected — only a live transaction can be corrected.',
        );
      }
      const c = await this.compute(tx, old, input);

      let created: { id: bigint };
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
            // The correction lands in the SAME card the old row sat in.
            status: old.status,
            note: `Correction of #${old.id}`,
            correction: c.snapshot,
            decidedBy: actorId,
            decidedAt: new Date(),
          },
          select: { id: true },
        });
      } catch (e) {
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002'
        ) {
          throw AppException.conflict(
            'This transaction was already corrected. Reload to see the new one.',
          );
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

      // Back the old amount out of the card it sat in …
      await this.write.applyRollupDelta(
        tx,
        old.userId,
        this.write.bucketDelta(old.status, old.grossBase.negated()),
        {
          event: 'txn_corrected',
          walletTxnId: old.id,
          orderId: old.orderId,
          epoch: old.epoch,
          deltaSrc: old.grossSrc?.negated() ?? null,
          currencyCode: old.currencyCode,
          note: `Correction: #${old.id} rejected`,
          actorId,
        },
      );
      // … and put the corrected one in.
      await this.write.applyRollupDelta(
        tx,
        old.userId,
        this.write.bucketDelta(old.status, c.grossBase),
        {
          event: 'txn_corrected',
          walletTxnId: created.id,
          orderId: old.orderId,
          epoch: old.epoch,
          deltaSrc: c.grossSrc,
          currencyCode: old.currencyCode,
          note: `Correction: #${created.id} replaces #${old.id}`,
          actorId,
        },
      );
      return { newTxnId: created.id, userId: old.userId, old, c };
    });

    // After commit, BEFORE the mutation resolves, so the immediate refetch
    // never races a stale cache (same order as setTxnStatus).
    await this.cache.del(walletOverviewKey(result.userId));
    await this.wallet.invalidateLists();
    await this.cache.bumpVersion(INVOICES_LIST_NS);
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

  // ── internals ──────────────────────────────────────────────────────────────

  private parseId(v: string): bigint {
    try {
      return BigInt(v);
    } catch {
      throw AppException.validation('Bad transaction id.');
    }
  }

  private async load(
    db: Pick<CatalogPrismaService, 'walletTxn'> | Prisma.TransactionClient,
    txnId: string,
  ): Promise<TxnRow> {
    const row = await db.walletTxn.findUnique({
      where: { id: this.parseId(txnId) },
    });
    if (!row) throw AppException.notFound('That transaction no longer exists.');
    if (!(KINDS as readonly string[]).includes(row.kind)) {
      throw AppException.validation(
        'Only order, refund and commission transactions can be corrected.',
      );
    }
    return row;
  }

  private money(v: string | null | undefined, field: string, nonNeg = true): Dec {
    const s = (v ?? '').trim();
    if (!MONEY_RE.test(s)) {
      throw AppException.validation(`"${field}" must be a number with at most 2 decimals.`);
    }
    const d = new D(s);
    if (nonNeg && d.isNegative()) {
      throw AppException.validation(`"${field}" cannot be negative.`);
    }
    return d;
  }

  /** The order's frozen local-per-USD rate. READ only. USD / no order → 1. */
  private async rateFor(
    db: Pick<CatalogPrismaService, 'order'> | Prisma.TransactionClient,
    row: TxnRow,
  ): Promise<string> {
    // A USD row has no conversion, whatever the order's own rate says.
    if (row.orderId == null || row.currencyCode == null || row.currencyCode === 'USD')
      return '1';
    const o = await db.order.findUnique({
      where: { id: row.orderId },
      select: { exchangeRate: true },
    });
    return o && o.exchangeRate.gt(0) ? o.exchangeRate.toString() : '1';
  }

  private async compute(
    db: Pick<CatalogPrismaService, 'order'> | Prisma.TransactionClient,
    row: TxnRow,
    i: CorrectionInput,
  ): Promise<Computed> {
    const rate = await this.rateFor(db, row);
    const kind = row.kind as CorrectableKind;

    if (kind !== 'order') {
      const amount = this.money(i.amountSrc, 'Amount', false);
      const grossBase = row.currencyCode == null ? amount : toBase(amount, rate);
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

    const fees = (i.fees ?? []).map((f, n): CorrectionFee => {
      const label = (f.label ?? '').trim();
      if (label.length < 1 || label.length > 120) {
        throw AppException.validation(`Fee row ${n + 1}: write a name (max 120 characters).`);
      }
      return {
        feeKey: /^[a-z0-9_.]{1,40}$/.test(f.feeKey ?? '') ? f.feeKey : 'manual',
        label,
        amount: this.money(f.amount, `Fee "${label}"`, false).toFixed(2),
      };
    });
    if (fees.length > MAX_FEES) {
      throw AppException.validation(`At most ${MAX_FEES} fee rows.`);
    }
    const costLines = (i.costLines ?? []).map(
      (l, n): CorrectionCostLine => {
        const kind = l.kind as CorrectionCostLine['kind'];
        if (!(COST_KINDS as readonly string[]).includes(l.kind)) {
          throw AppException.validation(`Cost line ${n + 1}: bad kind.`);
        }
        if (!Number.isInteger(l.qty) || l.qty < 0 || l.qty > 100_000) {
          throw AppException.validation(`Cost line ${n + 1}: bad quantity.`);
        }
        if (!Number.isInteger(l.productId) || l.productId < 0) {
          throw AppException.validation(`Cost line ${n + 1}: bad product.`);
        }
        return {
          productId: l.productId,
          kind,
          qty: l.qty,
          unitCost: this.money(l.unitCost, `Unit cost (line ${n + 1})`).toFixed(2),
        };
      },
    );
    if (costLines.length > MAX_COST_LINES) {
      throw AppException.validation(`At most ${MAX_COST_LINES} cost lines.`);
    }

    const draft: OrderCorrectionDraft = {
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
    const r = computeOrderCorrection(draft, rate);
    const grossSrc = r.payout;
    const grossBase = toBase(grossSrc, rate);
    this.assertNonZero(grossBase);
    // Same ceiling as the column — a typo must fail here, not as a DB error.
    if (grossBase.abs().gte(new D('999999999999.99'))) {
      throw AppException.validation('That amount is out of range.');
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
      } as unknown as Prisma.InputJsonValue,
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

  /** `ck_wtxn_gross` / the refund + commission shape checks forbid a zero row. */
  private assertNonZero(grossBase: Dec): void {
    if (grossBase.isZero()) {
      throw AppException.validation(
        'The corrected transaction would move 0 — a wallet transaction must move money. Reject it instead.',
      );
    }
  }

  private toPreview(row: TxnRow, c: Computed, withdrawn: Dec): CorrectionPreview {
    const counted = row.status !== 'rejected';
    const deltaBase = counted ? c.grossBase.sub(row.grossBase) : ZERO;
    const deltaSrc =
      counted && c.grossSrc != null && row.grossSrc != null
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
        : withdrawn
      ).toFixed(2),
    };
  }
}
