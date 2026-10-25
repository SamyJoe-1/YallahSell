import { ArgsType, Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Locale } from '../catalog/catalog.models';

@ObjectType('CustomPlatformHeader')
export class CustomPlatformHeaderModel {
  @Field() key!: string;
  /** `••••1234` — the value itself never leaves the server. */
  @Field() masked!: string;
}

@ObjectType('CustomPlatform')
export class CustomPlatformModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
  @Field() baseUrl!: string;
  @Field(() => Locale) locale!: Locale;
  @Field(() => [CustomPlatformHeaderModel]) headers!: CustomPlatformHeaderModel[];
  @Field(() => Date) createdAt!: Date;
}

@ObjectType('CustomPlatformFeed')
export class CustomPlatformFeedModel {
  @Field(() => Int) id!: number;
  @Field(() => Int) platformId!: number;
  @Field() kind!: string;
  @Field() method!: string;
  @Field() path!: string;
  /** base URL + path, resolved. */
  @Field() url!: string;
  /** JSON: {wrapper, product:{our→their}, sku:{our→their}}. */
  @Field() mappingJson!: string;
  @Field() enabled!: boolean;
  /** The current settings are the ones that passed the last test. */
  @Field() tested!: boolean;
  @Field(() => Date, { nullable: true }) testedAt!: Date | null;
  @Field(() => Date, { nullable: true }) lastRunAt!: Date | null;
  @Field(() => Boolean, { nullable: true }) lastRunOk!: boolean | null;
}

@ObjectType('CustomPlatformRun')
export class CustomPlatformRunModel {
  @Field(() => Int) id!: number;
  @Field() trigger!: string;
  @Field(() => Int) productCount!: number;
  @Field(() => Int) skuCount!: number;
  @Field(() => Int) payloadBytes!: number;
  @Field(() => Int) attempts!: number;
  @Field(() => Int, { nullable: true }) httpStatus!: number | null;
  @Field() ok!: boolean;
  @Field(() => Int) durationMs!: number;
  @Field(() => String, { nullable: true }) responseExcerpt!: string | null;
  @Field(() => Boolean) hasPayload!: boolean;
  @Field(() => String, { nullable: true }) error!: string | null;
  @Field(() => Date) createdAt!: Date;
}

@ObjectType('CustomPlatformPreview')
export class CustomPlatformPreviewModel {
  /** JSON of our original product (null = no drop-shipping product). */
  @Field(() => String, { nullable: true }) productJson!: string | null;
  /** JSON of the body the test would send. */
  @Field(() => String, { nullable: true }) bodyJson!: string | null;
}

@ObjectType('CustomPlatformTestResult')
export class CustomPlatformTestResultModel {
  @Field(() => CustomPlatformRunModel) run!: CustomPlatformRunModel;
  @Field(() => CustomPlatformFeedModel) feed!: CustomPlatformFeedModel;
}

@InputType('CustomPlatformHeaderInput')
export class CustomPlatformHeaderInput {
  @Field() @IsString() @MaxLength(100) key!: string;
  /** Empty on an existing key = keep the stored value. */
  @Field() @IsString() @MaxLength(1000) value!: string;
}

@InputType('CustomPlatformInput')
export class CustomPlatformInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(1) id?: number;
  @Field() @IsString() @MaxLength(120) name!: string;
  @Field() @IsString() @MaxLength(500) baseUrl!: string;
  @Field(() => Locale) @IsIn(Object.values(Locale)) locale!: Locale;
  @Field(() => [CustomPlatformHeaderInput])
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CustomPlatformHeaderInput)
  headers!: CustomPlatformHeaderInput[];
}

@InputType('CustomPlatformFeedInput')
export class CustomPlatformFeedInput {
  @Field(() => Int) @IsInt() @Min(1) platformId!: number;
  @Field() @IsIn(['POST', 'PUT', 'PATCH']) method!: 'POST' | 'PUT' | 'PATCH';
  @Field() @IsString() @MaxLength(500) path!: string;
  @Field() @IsString() @MaxLength(5000) mappingJson!: string;
}

@ObjectType('CustomPlatformHook')
export class CustomPlatformHookModel {
  @Field(() => Int) platformId!: number;
  /** users.id of the marketer, as text; empty = not configured yet. */
  @Field() marketerId!: string;
  @Field() method!: string;
  @Field() path!: string;
  @Field() url!: string;
  /** JSON: {wrapper, keys:{orderNumber,orderId,status,statusAr}, statusMap:{ours:{code,ar}}}. */
  @Field() configJson!: string;
  @Field() enabled!: boolean;
  @Field(() => Int) pending!: number;
  @Field(() => Int) dead!: number;
}

@ObjectType('CustomPlatformDelivery')
export class CustomPlatformDeliveryModel {
  @Field(() => Int) id!: number;
  @Field() orderId!: string;
  @Field() status!: string;
  @Field() state!: string;
  @Field(() => Int) attempts!: number;
  @Field(() => Int, { nullable: true }) httpStatus!: number | null;
  @Field(() => String, { nullable: true }) error!: string | null;
  @Field(() => Date) createdAt!: Date;
}

@InputType('CustomPlatformHookInput')
export class CustomPlatformHookInput {
  @Field(() => Int) @IsInt() @Min(1) platformId!: number;
  @Field() @IsString() @MaxLength(18) marketerId!: string;
  @Field() @IsIn(['POST', 'PUT', 'PATCH']) method!: 'POST' | 'PUT' | 'PATCH';
  @Field() @IsString() @MaxLength(500) path!: string;
  @Field() @IsString() @MaxLength(5000) configJson!: string;
}

@ArgsType()
export class CustomPlatformIdArgs {
  @Field(() => Int) @IsInt() @Min(1) platformId!: number;
}

@ArgsType()
export class CustomPlatformRunsArgs extends CustomPlatformIdArgs {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(1) @Max(200) limit?: number;
}

@ArgsType()
export class CustomPlatformEnabledArgs extends CustomPlatformIdArgs {
  @Field() @IsBoolean() enabled!: boolean;
}
