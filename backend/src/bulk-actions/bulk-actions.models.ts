import { Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BULK_ACTIONS, BULK_CHUNK_MAX, BULK_MARKETS } from './bulk-actions.constants';

@ObjectType('BulkActionColumn')
export class BulkActionColumnModel {
  @Field() key!: string;
  @Field() label!: string;
  @Field() required!: boolean;
  @Field() hint!: string;
  @Field(() => [String]) aliases!: string[];
}

@ObjectType('BulkActionMerchant')
export class BulkActionMerchantModel {
  @Field() id!: string;
  @Field() label!: string;
}

/** One sheet row, already mapped to our field names. Strings: parsed + validated server-side. */
@InputType()
export class BulkActionRowInput {
  @Field(() => Int) @IsInt() row!: number;

  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(64) sku?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(20) productId?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(32) productPrice?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(32) sellingPrice?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(32) upsellPrice?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(32) stock?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(32) showPrice?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(32) showStock?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(32) visibility?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(64) status?: string;
  /** Stock action, perishable products only: expiry of the units this row ADDS. */
  @Field(() => Date, { nullable: true }) @IsOptional() @IsDate() expiresAt?: Date | null;
}

@InputType()
export class BulkActionRunInput {
  @Field() @IsIn([...BULK_ACTIONS]) action!: string;

  @Field(() => [String])
  @IsArray()
  @ArrayNotEmpty()
  @IsIn([...BULK_MARKETS], { each: true })
  markets!: string[];

  /** Services only. Empty = every merchant that holds the SKU. */
  @Field({ nullable: true })
  @IsOptional()
  @Matches(/^\d{1,20}$/)
  merchantId?: string;

  @Field(() => [BulkActionRowInput])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(BULK_CHUNK_MAX)
  @ValidateNested({ each: true })
  @Type(() => BulkActionRowInput)
  rows!: BulkActionRowInput[];
}

@ObjectType('BulkActionOutcome')
export class BulkActionOutcomeModel {
  @Field(() => Int) row!: number;
  /** updated | unchanged | failed */
  @Field() status!: string;
  @Field(() => Int, { description: 'SKU rows this sheet row changed.' }) changed!: number;
  @Field(() => Int, { description: 'SKU rows it matched that already held these values.' }) same!: number;
  @Field({ nullable: true }) message?: string;
}

@ObjectType('BulkActionResult')
export class BulkActionResultModel {
  @Field(() => Int) updated!: number;
  @Field(() => Int) unchanged!: number;
  @Field(() => Int) failed!: number;
  @Field(() => [BulkActionOutcomeModel]) outcomes!: BulkActionOutcomeModel[];
}
