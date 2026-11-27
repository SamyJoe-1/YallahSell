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
  /**
   * 116: NULL = PUBLIC (the drop-shipping policy). Set = PRIVATE, belonging to
   * this Services merchant only.
   */
  @Field(() => ID, { nullable: true }) merchantId?: string;
  @Field({ nullable: true }) merchantLabel?: string;
  /** 128 — set when this is an AGENCY's policy. */
  @Field(() => ID, { nullable: true }) agencyId?: string;
  @Field({ nullable: true }) agencyLabel?: string;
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

  /**
   * The PRIMARY (drop-shipping) policy (043), as a JSON STRING — one of
   * `{"kind":"flat","mode":"percent|fixed","value":"20.00"}` or
   * `{"kind":"bands","bands":[{"min","max","mode","value"}, ...]}`, or absent
   * when no policy is set. A string (not a JSON scalar) for the same reason the
   * amounts are strings, and because this codebase has no GraphQL JSON scalar.
   */
  @Field({ nullable: true }) primaryMargin?: string;

  /**
   * `country_fees.delivery_fee + callcenter_fee` for this country — the
   * `operation` half of the primary base. READ-ONLY here (edited on the Country
   * fees form); shown so the admin can see what the policy builds on. NULL =
   * the country has no `country_fees` row, so primary lines there cannot be
   * auto-priced.
   */
  @Field({ nullable: true }) operationFee?: string;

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

  /**
   * 116: omit / null = the PUBLIC (drop-shipping) profile. A merchant id makes
   * it that merchant's PRIVATE (Services) profile. Part of the identity, so it
   * is not editable on an existing row.
   */
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() merchantId?: string;

  /** 128: an AGENCY owner (staff only; exclusive with merchantId). Part of the identity. */
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() agencyId?: string;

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

  /**
   * The PRIMARY policy (043) as a JSON string: `{"kind":"none"}` / `''` clears
   * it, `{"kind":"flat",...}` or `{"kind":"bands",...}` set it. OMITTED (field
   * absent) leaves the stored policy untouched — a client that predates 043 does
   * not wipe it. Structure and band-overlap are validated in the service.
   */
  @Field({ nullable: true }) @IsOptional() @IsString() primaryMargin?: string;
}
