import { Prisma } from '../prisma/catalog/generated';

/**
 * The trader wallet's pure maths (140): who is paid for a line, and how much.
 * No database here, so every rule below is unit-tested on its own.
 */

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;

/** One sold line whose product has a due amount in the SKU's country. */
export interface DueLine {
  itemId: bigint;
  skuId: bigint;
  productId: number;
  kind: string;
  qty: number;
  /** The trader saved with the due amount (142). */
  dueTraderId: number | null;
  /** `product_skus.trader_id` — the last resort, see `resolveTrader`. */
  skuTraderId: number | null;
  /** Due per piece, in `currencyCode`. */
  amount: Dec;
  currencyCode: string;
}

/** The frozen copy of a line kept on the transaction (`lines` JSON). */
export interface FrozenLine {
  itemId: string;
  skuId: string;
  productId: number;
  kind: string;
  qty: number;
  unit: string;
  total: string;
}

export interface TraderCredit {
  traderId: number;
  currencyCode: string;
  exchangeRate: Dec;
  qty: number;
  grossSrc: Dec;
  grossBase: Dec;
  lines: FrozenLine[];
}

export const money = (v: Dec): Dec => v.toDecimalPlaces(2, D.ROUND_HALF_UP);

/** `rate` = units of local currency per 1 USD. */
export const toUsd = (src: Dec, rate: Dec): Dec => money(src.div(rate));

/**
 * Who is paid for a line of this product: the trader saved with its due amount,
 * however many others are linked. If that one is not on the product any more:
 * its only linked trader, then the one set on the sold SKU. Nobody otherwise:
 * money is never sent to a guess.
 */
export function resolveTrader(
  linked: readonly number[],
  dueTraderId: number | null,
  skuTraderId: number | null,
): number | null {
  if (dueTraderId !== null && linked.includes(dueTraderId)) return dueTraderId;
  if (linked.length === 1) return linked[0];
  return skuTraderId !== null && linked.includes(skuTraderId)
    ? skuTraderId
    : null;
}

/**
 * One credit per (trader, currency) for a paid order. `rateOf` returns null for
 * a currency nobody has a usable rate for; that line is reported in `skipped`.
 * `unclear` lists the lines whose product has several traders and none chosen.
 */
export function buildCredits(
  lines: readonly DueLine[],
  linkedByProduct: ReadonlyMap<number, readonly number[]>,
  rateOf: (currencyCode: string) => Dec | null,
): { credits: TraderCredit[]; skipped: DueLine[]; unclear: DueLine[] } {
  const out = new Map<string, TraderCredit>();
  const skipped: DueLine[] = [];
  const unclear: DueLine[] = [];
  for (const l of lines) {
    const linked = linkedByProduct.get(l.productId) ?? [];
    const traderId = resolveTrader(linked, l.dueTraderId, l.skuTraderId);
    if (traderId === null && linked.length > 1) unclear.push(l);
    if (traderId === null || l.qty <= 0) continue;
    const rate = rateOf(l.currencyCode);
    if (!rate || rate.lte(0)) {
      skipped.push(l);
      continue;
    }
    const total = money(l.amount.mul(l.qty));
    const key = `${traderId}:${l.currencyCode}`;
    const c = out.get(key) ?? {
      traderId,
      currencyCode: l.currencyCode,
      exchangeRate: rate,
      qty: 0,
      grossSrc: new D(0),
      grossBase: new D(0),
      lines: [],
    };
    c.qty += l.qty;
    c.grossSrc = c.grossSrc.add(total);
    c.lines.push({
      itemId: l.itemId.toString(),
      skuId: l.skuId.toString(),
      productId: l.productId,
      kind: l.kind,
      qty: l.qty,
      unit: l.amount.toFixed(2),
      total: total.toFixed(2),
    });
    out.set(key, c);
  }
  // USD is converted ONCE from the whole total, never summed from rounded lines.
  const credits = [...out.values()].map((c) => ({
    ...c,
    grossBase: toUsd(c.grossSrc, c.exchangeRate),
  }));
  credits.sort(
    (a, b) =>
      a.traderId - b.traderId || a.currencyCode.localeCompare(b.currencyCode),
  );
  return { credits, skipped, unclear };
}

/** Approved money of one wallet in one currency. `withdrawn*` are magnitudes. */
export interface BalanceGroup {
  currencyCode: string;
  dueBase: Dec;
  dueSrc: Dec;
  withdrawnBase: Dec;
  withdrawnSrc: Dec;
  /** Compensations minus deductions (141), signed. */
  manualBase: Dec;
  manualSrc: Dec;
}

export interface WalletMoney {
  /** The wallet's one currency, or 'USD' when it holds several. */
  currencyCode: string;
  due: { src: Dec; base: Dec };
  withdrawn: { src: Dec; base: Dec };
  available: { src: Dec; base: Dec };
}

/**
 * The three money cards. Shown in the local currency only when every approved
 * row shares it; a wallet that mixes currencies is kept in USD, because adding
 * riyals to dinars means nothing. `fallback` names the currency of an empty one.
 */
export function walletMoney(
  groups: readonly BalanceGroup[],
  fallback = 'USD',
): WalletMoney {
  // A currency whose money was fully taken back by refunds and never withdrawn
  // leaves nothing behind — it must not push the wallet into USD.
  const live = groups.filter(
    (g) =>
      !(
        g.dueBase.isZero() &&
        g.dueSrc.isZero() &&
        g.withdrawnBase.isZero() &&
        g.withdrawnSrc.isZero() &&
        g.manualBase.isZero() &&
        g.manualSrc.isZero()
      ),
  );
  const single = live.length === 1;
  const currencyCode = single
    ? live[0].currencyCode
    : live.length === 0
      ? fallback
      : 'USD';
  const sum = (pick: (g: BalanceGroup) => Dec): Dec =>
    live.reduce((a, g) => a.add(pick(g)), new D(0));
  const dueBase = sum((g) => g.dueBase);
  const withdrawnBase = sum((g) => g.withdrawnBase);
  const dueSrc = single ? live[0].dueSrc : dueBase;
  const withdrawnSrc = single ? live[0].withdrawnSrc : withdrawnBase;
  const manualBase = sum((g) => g.manualBase);
  const manualSrc = single ? live[0].manualSrc : manualBase;
  return {
    currencyCode,
    due: { src: dueSrc, base: dueBase },
    withdrawn: { src: withdrawnSrc, base: withdrawnBase },
    available: {
      src: dueSrc.sub(withdrawnSrc).add(manualSrc),
      base: dueBase.sub(withdrawnBase).add(manualBase),
    },
  };
}

/**
 * USD value of a withdrawal of `amount` from `available`. Taking everything
 * takes the exact USD balance, so a wallet emptied in riyals is also empty in
 * dollars — no cents left over from rows earned at different rates.
 */
export function withdrawalBase(
  amount: Dec,
  available: { src: Dec; base: Dec },
): Dec {
  if (amount.eq(available.src)) return D.max(available.base, 0);
  const share = money(available.base.mul(amount).div(available.src));
  return D.max(D.min(share, available.base), 0);
}
