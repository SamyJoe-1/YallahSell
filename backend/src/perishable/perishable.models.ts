import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDate,
  IsInt,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/**
 * One batch of a perishable SKU. Only OPEN batches are served today, so
 * `closedAt` / `closedReason` / `expiredQty` are null for every row returned;
 * they are on the type so a closed-batch history can be added without a
 * breaking change.
 */
@ObjectType('PerishableBatch')
export class PerishableBatchModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) skuId!: string;
  @Field() skuCode!: string;
  @Field(() => Int) qty!: number;
  @Field(() => Int) remaining!: number;
  @Field(() => Date) expiresAt!: Date;
  @Field(() => Date, { nullable: true }) closedAt?: Date | null;
  /** `expired` | `reset`. */
  @Field(() => String, { nullable: true }) closedReason?: string | null;
  @Field(() => Int, { nullable: true }) expiredQty?: number | null;
  /** `manual` | `split`. */
  @Field() source!: string;
}

@ObjectType('SkuExpiredStock')
export class SkuExpiredStockModel {
  @Field(() => ID) skuId!: string;
  @Field(() => Int) expiredStock!: number;
}

@ObjectType('PerishableSkuStatus')
export class PerishableSkuStatusModel {
  @Field(() => ID) skuId!: string;
  @Field(() => Int) expiredStock!: number;
}

@ObjectType('PerishableStatus')
export class PerishableStatusModel {
  @Field(() => Int) productId!: number;
  @Field() perishable!: boolean;
  /** Earliest open batch expiry. */
  @Field(() => Date, { nullable: true }) nextExpiryAt?: Date | null;
  /** Latest expiry write-off within the last 7 days. */
  @Field(() => Date, { nullable: true }) lastExpiredAt?: Date | null;
  @Field(() => [PerishableSkuStatusModel]) skus!: PerishableSkuStatusModel[];
}

@InputType()
export class PerishableSetInput {
  @Field(() => [Int])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids!: number[];

  @Field() @IsBoolean() on!: boolean;
}

@InputType()
export class PerishablePartInput {
  @Field(() => Int) @IsInt() @Min(1) @Max(100_000_000) qty!: number;
  @Field(() => Date) @Type(() => Date) @IsDate() expiresAt!: Date;
}

@InputType()
export class PerishableSplitInput {
  @Field(() => Int) @IsInt() @Min(1) productId!: number;
  @Field(() => ID) @Matches(/^\d+$/) skuId!: string;

  @Field(() => [PerishablePartInput])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PerishablePartInput)
  parts!: PerishablePartInput[];
}

@InputType()
export class SkuExpiredStockInput {
  @Field(() => ID) @Matches(/^\d+$/) skuId!: string;
  @Field(() => Int) @IsInt() @Min(0) @Max(100_000_000) value!: number;
  /** The figure the caller last saw; a mismatch is refused (compare-and-swap). */
  @Field(() => Int) @IsInt() @Min(0) @Max(100_000_000) expectedValue!: number;
}
