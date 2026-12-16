import { Prisma } from '../prisma/catalog/generated';

type Tx = Prisma.TransactionClient;

/** What moved a wallet's available balance — one `wallet_journal` row (078). */
export interface JournalEntry {
  event:
    | 'order_settled'
    | 'order_reversed'
    | 'order_refunded'
    | 'commission'
    | 'store_fee'
    | 'status_change'
    | 'txn_corrected'
    | 'withdrawal'
    | 'invoice_payment'
    | 'reset'
    | 'adjustment'
    | 'compensate'
    | 'deduct';
  walletTxnId?: bigint | null;
  orderId?: bigint | null;
  epoch?: number | null;
  /** The same change in the row's own currency (display only). */
  deltaSrc?: Prisma.Decimal | null;
  currencyCode?: string | null;
  note?: string | null;
  actorId?: bigint | null;
}

/**
 * Append one journal row for a change of `deltaBase` to `userId`'s available
 * balance. MUST run inside the transaction that just changed
 * `wallet_rollup.withdrawn_base`, AFTER that change: the rollup row is
 * X-locked by the update, so the balance read here is exactly "after this
 * change", and two changes for the same merchant can never interleave.
 */
export async function writeJournal(
  tx: Tx,
  userId: bigint,
  deltaBase: Prisma.Decimal,
  e: JournalEntry,
): Promise<void> {
  const rows = await tx.$queryRaw<{ withdrawn_base: string }[]>`
    SELECT withdrawn_base FROM wallet_rollup WHERE user_id = ${userId}`;
  const balanceAfter = new Prisma.Decimal(rows[0]?.withdrawn_base ?? 0);
  const local = await localChain(tx, userId, balanceAfter, e);
  await tx.walletJournal.create({
    data: {
      userId,
      event: e.event,
      deltaBase,
      balanceAfterBase: balanceAfter,
      deltaSrc: local.deltaSrc,
      balanceAfterSrc: local.balanceAfterSrc,
      currencyCode: local.currencyCode,
      walletTxnId: e.walletTxnId ?? null,
      orderId: e.orderId ?? null,
      epoch: e.epoch ?? null,
      note: e.note ? e.note.slice(0, 255) : null,
      actorId: e.actorId ?? null,
    },
  });
}

/**
 * The running balance in the merchant's own currency (079), continued from the
 * previous row — one backward seek on idx_wj_user_time, under the same lock:
 *
 *   • balance back to exactly zero (reset, full withdrawal) → 0, whatever came
 *     before; a reset carries no local amount of its own, so its change is
 *     "minus the previous local balance";
 *   • first row ever (the wallet started at zero) → its own local amount;
 *   • previous row in the same currency (or at local zero) → previous + this;
 *   • anything else (mixed currencies, a missing local amount) → NULL: that
 *     wallet's statement is printed in USD until its balance is zero again.
 */
async function localChain(
  tx: Tx,
  userId: bigint,
  balanceAfter: Prisma.Decimal,
  e: JournalEntry,
): Promise<{
  deltaSrc: Prisma.Decimal | null;
  balanceAfterSrc: Prisma.Decimal | null;
  currencyCode: string | null;
}> {
  const prev = await tx.walletJournal.findFirst({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { balanceAfterSrc: true, currencyCode: true },
  });
  const src = e.deltaSrc ?? null;
  const cur = e.currencyCode ?? null;

  if (balanceAfter.isZero()) {
    const prevCur = prev?.balanceAfterSrc != null ? prev.currencyCode : null;
    const sameCur = prevCur != null && cur === prevCur && src != null;
    return {
      deltaSrc: sameCur
        ? src
        : prev?.balanceAfterSrc != null
          ? prev.balanceAfterSrc.negated()
          : src,
      balanceAfterSrc: new Prisma.Decimal(0),
      currencyCode: prevCur ?? cur,
    };
  }
  if (src == null || cur == null) {
    return { deltaSrc: src, balanceAfterSrc: null, currencyCode: cur };
  }
  if (!prev) {
    return { deltaSrc: src, balanceAfterSrc: src, currencyCode: cur };
  }
  if (
    prev.balanceAfterSrc != null &&
    (prev.currencyCode === cur || prev.balanceAfterSrc.isZero())
  ) {
    return {
      deltaSrc: src,
      balanceAfterSrc: prev.balanceAfterSrc.add(src),
      currencyCode: cur,
    };
  }
  return { deltaSrc: src, balanceAfterSrc: null, currencyCode: cur };
}
