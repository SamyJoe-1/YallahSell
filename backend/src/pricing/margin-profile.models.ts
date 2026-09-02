/**
 * The wire shape of the Margin Profiles page (037).
 *
 * A margin profile is a per-country policy: `merchantProfit + systemFee` is the
 * FLOOR an up-sell / cross-sell line may not be priced under, and `autoUplift`
 * is what a drop-shipping add-on auto-fills at (`trader_price + this`). ONE row
 * per country — the country is the whole identity, so there is no name and no
 * active flag.
 *
 * AMOUNTS ARE STRINGS end to end. `<input type="number">` yields a double, and a
 * double into DECIMAL(12,2) is how 12.10 becomes 12.099999999. The floor is
 * NEVER coupled to the auto-uplift by a CHECK — they answer different questions
 * and a mid-edit state where auto < floor must be allowed to exist while the
 * admin finishes typing; the form warns, the save does not block.
 */

import { Field, ID, Int, ObjectType, InputType } from '@nestjs/graphql';
import { IsInt, IsOptional, IsPositive, IsString, Matches } from 'class-validator';

/** A decimal amount or the empty string (which clears the column to NULL). */
const AMOUNT_OR_BLANK = /^(\d+(\.\d{1,2})?)?$/;

@ObjectType('MarginProfile')
export class MarginProfileModel {
  @Field(() => ID) id!: string;
  @Field(() => Int) countryId!: number;
  @Field() countryName!: string;
  @Field() countryCode!: string;
  @Field({ nullable: true }) flagSvg?: string;
  @Field() currencyCode!: string;
  @Field({ nullable: true }) currencySymbol?: string;

  /** NULL = not set (never 0). */
  @Field({ nullable: true }) merchantProfit?: string;
  @Field({ nullable: true }) systemFee?: string;
  @Field({ nullable: true }) autoUplift?: string;

  /** The SUM of the two floor halves, or NULL when either is unset. Display. */
  @Field({ nullable: true }) floor?: string;

  @Field() updatedAt!: string;
}

@InputType()
export class SaveMarginProfileInput {
  /**
   * Optional — the frontend still sends the row id on edit — but the write is
   * keyed by `countryId` (one profile per country), so this is only validated,
   * never the lookup.
   */
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() id?: string;

  @Field(() => Int) @IsInt() @IsPositive() countryId!: number;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(AMOUNT_OR_BLANK, { message: 'merchantProfit must be a positive amount or empty' })
  merchantProfit?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(AMOUNT_OR_BLANK, { message: 'systemFee must be a positive amount or empty' })
  systemFee?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(AMOUNT_OR_BLANK, { message: 'autoUplift must be a positive amount or empty' })
  autoUplift?: string;
}
