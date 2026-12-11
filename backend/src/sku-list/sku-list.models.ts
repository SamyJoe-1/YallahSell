import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDate,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/** One owner's share of a physical SKU (one product_skus row). */
@ObjectType('SkuListOwner')
export class SkuListOwnerModel {
  @Field(() => ID) skuId!: string;
  /** dropshipping | wholesale (shown as "Services"). */
  @Field() saleType!: string;
  /** `#<id> <username>` for a Services merchant; null on drop-shipping. */
  @Field({ nullable: true }) merchantName?: string;
  @Field({ nullable: true }) variety?: string;
  @Field() countryCode!: string;
  @Field(() => Int) stock!: number;
  /** False for a seller's own units (ownerKey ≠ 0) — never ours to move. */
  @Field() editable!: boolean;
  @Field() active!: boolean;
}

/** One physical SKU: its total, what is unallocated, and its owners. */
@ObjectType('SkuListEntry')
export class SkuListEntryModel {
  @Field(() => ID) id!: string;
  @Field() code!: string;
  @Field(() => Int) productId!: number;
  @Field() productTitle!: string;
  @Field() countryCode!: string;
  @Field() isDropshipping!: boolean;
  @Field() isServices!: boolean;
  /** Physical total. */
  @Field(() => Int) stock!: number;
  /** stock − Σ live owner rows. May be negative. */
  @Field(() => Int) unallocated!: number;
  @Field(() => [SkuListOwnerModel]) owners!: SkuListOwnerModel[];
}

@InputType()
export class SkuListMoveInput {
  @Field(() => ID) @IsString() @Matches(/^\d+$/) skuId!: string;
  /** Signed: + gives units to this owner, − takes them back. */
  @Field(() => Int) @IsInt() @Min(-10_000_000) @Max(10_000_000) qty!: number;
  /** Perishable products only: expiry of the units this edit ADDS to this platform row. */
  @Field(() => Date, { nullable: true }) @IsOptional() @IsDate() expiresAt?: Date | null;
}

@InputType()
export class SkuListAllocationInput {
  @Field(() => ID) @IsString() @Matches(/^\d+$/) skuListId!: string;
  /** The total the screen showed — refused if it moved meanwhile. */
  @Field(() => Int) @IsInt() expectedStock!: number;
  @Field(() => [SkuListMoveInput])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SkuListMoveInput)
  moves!: SkuListMoveInput[];
}

@InputType()
export class SkuListAllocateInput {
  @Field(() => [SkuListAllocationInput])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => SkuListAllocationInput)
  items!: SkuListAllocationInput[];
  /**
   * The person saw the warning that some moves go beyond what is unallocated
   * and accepted that the physical total changes by the excess.
   */
  @Field({ defaultValue: false }) @IsOptional() @IsBoolean() confirmExcess!: boolean;
}

@InputType()
export class SkuListSetTotalInput {
  @Field(() => ID) @IsString() @Matches(/^\d+$/) skuListId!: string;
  @Field(() => Int) @IsInt() @Min(0) @Max(100_000_000) stock!: number;
  @Field(() => Int) @IsInt() expectedStock!: number;
  /** Perishable products only: expiry of the units this edit ADDS to this platform row. */
  @Field(() => Date, { nullable: true }) @IsOptional() @IsDate() expiresAt?: Date | null;
}

/** One owner row's stock typed directly (not through the Allocate window). */
@InputType()
export class SkuRowStockInput {
  @Field(() => ID) @IsString() @Matches(/^\d+$/) skuId!: string;
  @Field(() => Int) @IsInt() @Min(0) @Max(100_000_000) stock!: number;
  /** The row's stock the screen showed — refused if it moved. */
  @Field(() => Int) @IsInt() @Min(0) expectedStock!: number;
  /** Public (storefront) stock, set exactly. Omit to leave it moving with the real stock. */
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(0) @Max(100_000_000) virtualStock?: number;
  /** The person confirmed that this edit changes the SKU's physical total. */
  @Field({ defaultValue: false }) @IsOptional() @IsBoolean() confirmExcess!: boolean;
  /** Perishable products only: expiry of the units this edit ADDS to this platform row. */
  @Field(() => Date, { nullable: true }) @IsOptional() @IsDate() expiresAt?: Date | null;
}

/** Move ONE owner row to another SKU code (renaming the SKU when it is the only owner). */
@InputType()
export class SkuRowCodeInput {
  @Field(() => ID) @IsString() @Matches(/^\d+$/) skuId!: string;
  @Field() @IsString() @MaxLength(64) code!: string;
}
