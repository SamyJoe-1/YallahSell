import {
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  IsPositive,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Kept as its own enum rather than imported from the generated Prisma client:
 * the API contract must not change shape because an introspection re-ran. The
 * two are asserted equal by the service's `@IsEnum` on the way in.
 */
export enum ProfileOperation {
  call_center = 'call_center',
  logistic = 'logistic',
  full_operation = 'full_operation',
  /**
   * 033. The drop-shipping bundle. Offered ONLY as a pickable price list on a
   * drop-shipping Integration — unlike the other three it is not 1:1 with an
   * order type, and `ck_orders_dropship` keeps it off `orders.fee_profile_id`.
   */
  dropshipping = 'dropshipping',
}

registerEnumType(ProfileOperation, {
  name: 'ProfileOperation',
  description: 'Which side of the business a fee profile prices.',
});

/** One billable event, as offered to the form. Comes from `fee-options.ts`. */
@ObjectType('FeeOption')
export class FeeOptionModel {
  /** Stored as the key inside `details`. Stable forever — never renamed. */
  @Field() key!: string;
  /** `call_center` | `logistic` — which checkbox group it belongs to. */
  @Field() group!: string;
  @Field() label!: string;
  /** i18n message key; the dashboard prefers this over `label`. */
  @Field() labelKey!: string;
}

/**
 * One priced line of a profile.
 *
 * FLAT LIST, NOT A NESTED MAP. `details` is stored grouped by operation
 * because that is how it is read and written whole, but a GraphQL map type
 * does not exist, and a JSON scalar on the wire would hand the client an
 * unvalidated blob and hand the form a shape it has to re-derive. A list of
 * `{ key, amount }` is typed end to end, and `group` is recoverable from the
 * registry — so the wire carries no information the server cannot re-check.
 */
@ObjectType('ProfileFeeLine')
export class ProfileFeeLineModel {
  @Field() key!: string;
  @Field() group!: string;
  @Field() label!: string;
  @Field() labelKey!: string;
  /** Decimal string, e.g. "12.00". Never a float — see 013_profile_fees.sql. */
  @Field() amount!: string;
}

@ObjectType('ProfileFee')
export class ProfileFeeModel {
  @Field(() => ID) id!: string;
  @Field() name!: string;
  @Field(() => Int) countryId!: number;
  /** Denormalized for the list — saves a per-row country lookup. */
  @Field() countryName!: string;
  @Field() countryCode!: string;
  @Field({ nullable: true }) flagSvg?: string;
  /** The currency every `amount` on this profile is denominated in. */
  @Field() currencyCode!: string;
  @Field(() => ProfileOperation) operation!: ProfileOperation;
  @Field() payment!: boolean;
  /** 117. Payment ON only: deduct product cost from the COD profit. */
  @Field() deductCost!: boolean;
  /** 119. Optional ID prefix shown before an order's id (table, pop-up, export, QS). */
  @Field(() => String, { nullable: true }) idPrefix!: string | null;
  /** 120. Optional ID suffix shown after an order's id (table, pop-up, export, QS). */
  @Field(() => String, { nullable: true }) idSuffix!: string | null;
  @Field() inventory!: boolean;
  @Field() public!: boolean;
  /** 128. Set = an AGENCY profile (replaces the public one for that agency's merchants). */
  @Field(() => ID, { nullable: true }) agencyId?: string;
  @Field({ nullable: true }) agencyLabel?: string;
  /** 098. Phase switches (true/true on everything but private drop-shipping). */
  @Field() callCenterOn!: boolean;
  @Field() logisticOn!: boolean;
  /** Only the CHECKED lines. An absent key means "not charged". */
  @Field(() => [ProfileFeeLineModel]) lines!: ProfileFeeLineModel[];
  /** `lines.length` — rendered as a count column without shipping the list. */
  @Field(() => Int) lineCount!: number;
}

@InputType()
export class ProfileFeeLineInput {
  /**
   * Validated against FEE_OPTIONS in the service, not here: `@IsIn` over the
   * registry would be checked before the operation is known, and the real rule
   * is "this key, in a group this operation may price". One check, one place.
   */
  @Field() @IsString() @MaxLength(60) key!: string;

  /** Decimal string. Format enforced by `isValidFeeAmount`. */
  @Field() @IsString() @MaxLength(24) amount!: string;
}

/**
 * Create OR update — `id` decides which.
 *
 * ONE mutation for the whole profile rather than a field-per-mutation: the fee
 * lines are a SET, and applying them one at a time leaves a half-priced profile
 * whenever the third request fails. The row and its document are written
 * together, which on a single-row-with-JSON design is atomic by construction.
 */
@InputType()
export class SaveProfileFeeInput {
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() id?: string;

  @Field() @IsString() @MinLength(2) @MaxLength(120) name!: string;

  @Field(() => Int) @IsInt() @IsPositive() countryId!: number;

  @Field(() => ProfileOperation)
  @IsEnum(ProfileOperation)
  operation!: ProfileOperation;

  /**
   * Both are FORCED FALSE for a call_center profile by the service — the client
   * sending true is not an error to report, it is a value to drop. The database
   * refuses the row too (ck_pfees_callcenter); this is the friendly half.
   */
  @Field({ nullable: true }) @IsOptional() @IsBoolean() payment?: boolean;
  @Field({ nullable: true }) @IsOptional() @IsBoolean() inventory?: boolean;
  /** 117. Ignored (stored true) unless `payment` is on. Default true. */
  @Field({ nullable: true }) @IsOptional() @IsBoolean() deductCost?: boolean;

  /**
   * 119. Optional ID prefix. Blank/null = none. Rules live in `order-prefix.ts`
   * (re-checked by the service; the DB has ck_pfees_id_prefix as the backstop).
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  idPrefix?: string | null;

  /**
   * 120. Optional ID suffix. Blank/null = none. Same rules as idPrefix.
   * (re-checked by the service; the DB has ck_pfees_id_suffix as the backstop).
   */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(5)
  idSuffix?: string | null;

  @Field({ nullable: true }) @IsOptional() @IsBoolean() public?: boolean;

  /**
   * 128. Owner agency (staff only). When set the profile is forced private and is
   * unique per (country, operation, agency). Part of the identity: not editable.
   */
  @Field(() => ID, { nullable: true }) @IsOptional() @IsString() agencyId?: string;

  /**
   * 098. Phase switches — meaningful ONLY on a PRIVATE `dropshipping` profile;
   * the service forces both true everywhere else. Omitted = on.
   */
  @Field({ nullable: true }) @IsOptional() @IsBoolean() callCenterOn?: boolean;
  @Field({ nullable: true }) @IsOptional() @IsBoolean() logisticOn?: boolean;

  /**
   * The CHECKED lines only. Capped at twice the current registry size: the list
   * is closed and server-known, so anything longer is duplicate keys or a
   * fuzzer, and both should be refused before they reach the JSON encoder.
   */
  @Field(() => [ProfileFeeLineInput])
  @IsArray()
  @ArrayMaxSize(64)
  @ValidateNested({ each: true })
  @Type(() => ProfileFeeLineInput)
  lines!: ProfileFeeLineInput[];
}
