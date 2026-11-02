import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/** One country line on the Affiliate page: the rate (or none) beside the country. */
@ObjectType()
export class AffiliateRateModel {
  @Field(() => Int) countryId!: number;
  @Field() countryCode!: string;
  @Field() countryName!: string;
  @Field() currencyCode!: string;
  /** Per delivered order, in `currencyCode`. NULL = no commission here. */
  @Field(() => String, { nullable: true }) amount!: string | null;
}

@ObjectType()
export class AffiliateProfileModel {
  @Field(() => ID) userId!: string;
  /** The user's one referral code, NULL until generated. */
  @Field(() => String, { nullable: true }) code!: string | null;
  /** Users registered through the link (`users.referred_by`). */
  @Field(() => Int) referredCount!: number;
  @Field(() => [AffiliateRateModel]) rates!: AffiliateRateModel[];
}

@InputType()
export class AffiliateRateInput {
  @Field(() => Int)
  @IsInt()
  countryId!: number;

  /** Empty / "0" removes the rate. Max 2 decimals. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(12)
  @Matches(/^\d{1,9}(\.\d{1,2})?$/, {
    message: 'Amount must be a number with up to 2 decimals.',
  })
  amount?: string | null;
}

@InputType()
export class AffiliateSetRatesInput {
  @Field(() => ID)
  @IsString()
  @Matches(/^\d{1,18}$/)
  userId!: string;

  @Field(() => [AffiliateRateInput])
  @IsArray()
  @ArrayMaxSize(400)
  @ValidateNested({ each: true })
  @Type(() => AffiliateRateInput)
  rates!: AffiliateRateInput[];
}
