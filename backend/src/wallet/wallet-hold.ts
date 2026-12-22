import { Field, ID, InputType } from '@nestjs/graphql';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Prisma } from '../prisma/catalog/generated';

/**
 * Wallet hold (143): part of a merchant's balance he may not withdraw yet.
 *
 * A hold is not money and never moves any. The stored balance, the transactions
 * and the journal do not know it exists; the card, the `/wallets` list, the
 * withdraw dialog, the export and the withdrawal check all subtract it HERE, so
 * what is shown is exactly what can be drawn.
 */

type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const ZERO = new D(0);

export interface WalletHoldRow {
  amountSrc: Decimal;
  currencyCode: string;
  amountBase: Decimal;
}

/** The currency and rate (local per 1 USD) a withdrawal is paid in. */
export interface PayoutRate {
  currency: string;
  blendedRate: Decimal;
}

export interface BalanceView {
  /** USD. */
  base: Decimal;
  /** The same money in `currency`. */
  src: Decimal;
  currency: string;
}

/**
 * The hold in USD. In the wallet's own currency it follows the wallet's current
 * rate, so "balance − hold" stays exact in local money; otherwise the USD value
 * frozen when it was set.
 */
function holdBase(hold: WalletHoldRow, payout: PayoutRate): Decimal {
  return hold.currencyCode === payout.currency
    ? hold.amountSrc.div(payout.blendedRate).toDecimalPlaces(2)
    : hold.amountBase;
}

/**
 * The most that can be withdrawn, in USD. `alreadyPaid` is for EDITING a payment
 * that went out before the hold: that money is gone, so the hold must not refuse
 * keeping or lowering it.
 */
export function withdrawCap(
  balance: Decimal,
  hold: WalletHoldRow | null,
  payout: PayoutRate,
  alreadyPaid: Decimal = ZERO,
): Decimal {
  if (!hold || balance.lte(0)) return balance;
  return D.max(
    balance.sub(holdBase(hold, payout)),
    D.min(alreadyPaid, balance),
    ZERO,
  );
}

/**
 * What a screen shows: the balance after the hold (never below zero) and the hold
 * itself, both in the balance's currency. A debt is not reduced by a hold.
 */
export function afterHold(
  balance: BalanceView,
  hold: WalletHoldRow | null,
  payout: PayoutRate,
): { base: Decimal; src: Decimal; holdSrc: Decimal | null } {
  if (!hold) return { base: balance.base, src: balance.src, holdSrc: null };
  const holdSrc =
    hold.currencyCode === balance.currency
      ? hold.amountSrc
      : balance.currency === 'USD' || balance.base.isZero()
        ? holdBase(hold, payout)
        : hold.amountBase
            .mul(balance.src.div(balance.base).abs())
            .toDecimalPlaces(2);
  if (balance.base.lte(0)) {
    return { base: balance.base, src: balance.src, holdSrc };
  }
  const base = withdrawCap(balance.base, hold, payout);
  const src = balance.src.sub(holdSrc);
  return base.lte(0) || src.lte(0)
    ? { base: ZERO, src: ZERO, holdSrc }
    : { base, src, holdSrc };
}

@InputType()
export class SetWalletHoldInput {
  @Field(() => ID) @Matches(/^\d{1,18}$/) userId!: string;

  /** The whole hold from now on, not an addition to the old one. "0" removes it. */
  @Field()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message: 'Enter an amount like 500 or 500.50.',
  })
  amount!: string;

  /** The currency the wallet was showing when staff typed the amount. */
  @Field() @Matches(/^[A-Z]{3}$/) currencyCode!: string;

  /** Optional comment, shown to the merchant (144). Replaces the old one. */
  @Field(() => String, { nullable: true })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsOptional()
  @IsString()
  @MaxLength(255, { message: 'Keep the comment under 255 characters.' })
  note?: string | null;
}
