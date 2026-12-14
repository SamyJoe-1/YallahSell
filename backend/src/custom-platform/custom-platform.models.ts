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
  /** users.id of the merchant this store belongs to (null = legacy, not linked yet). */
  @Field(() => String, { nullable: true }) marketerId!: string | null;
  @Field(() => String, { nullable: true }) marketerName!: string | null;
  @Field() productsEnabled!: boolean;
  @Field() webhookEnabled!: boolean;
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
  @Field() @IsString() @MaxLength(18) marketerId!: string;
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
  @Field() marketerId!: string;
  @Field() method!: string;
  @Field() path!: string;
  @Field() url!: string;
  @Field() enabled!: boolean;
  /** The current settings are the ones that passed the last test request. */
  @Field() tested!: boolean;
  @Field(() => Date, { nullable: true }) testedAt!: Date | null;
  @Field(() => Int) pending!: number;
  @Field(() => Int) dead!: number;
  /** JSON of the fixed body the test (and every real call) sends. */
  @Field() sampleJson!: string;
}

@ObjectType('CustomPlatformHookTest')
export class CustomPlatformHookTestModel {
  @Field(() => CustomPlatformHookModel) hook!: CustomPlatformHookModel;
  @Field() ok!: boolean;
  @Field(() => Int, { nullable: true }) httpStatus!: number | null;
  @Field(() => Int) durationMs!: number;
  @Field(() => String, { nullable: true }) responseExcerpt!: string | null;
  @Field(() => String, { nullable: true }) error!: string | null;
}

@ObjectType('CustomPlatformDelivery')
export class CustomPlatformDeliveryModel {
  @Field(() => Int) id!: number;
  @Field() orderId!: string;
  @Field() statusFrom!: string;
  @Field() status!: string;
  @Field() state!: string;
  @Field(() => Int) attempts!: number;
  @Field(() => Int, { nullable: true }) httpStatus!: number | null;
  @Field(() => String, { nullable: true }) error!: string | null;
  @Field(() => String, { nullable: true }) payloadJson!: string | null;
  @Field(() => Date) createdAt!: Date;
}

@InputType('CustomPlatformHookInput')
export class CustomPlatformHookInput {
  @Field(() => Int) @IsInt() @Min(1) platformId!: number;
  @Field() @IsIn(['POST', 'PUT', 'PATCH']) method!: 'POST' | 'PUT' | 'PATCH';
  @Field() @IsString() @MaxLength(500) path!: string;
}

@ArgsType()
export class CustomPlatformIdArgs {
  @Field(() => Int) @IsInt() @Min(1) platformId!: number;
}

@ArgsType()
export class CustomPlatformHookTestArgs extends CustomPlatformIdArgs {
  @Field(() => String, { nullable: true }) @IsOptional() @IsString() @MaxLength(4000) body?: string;
}

@ArgsType()
export class CustomPlatformRunsArgs extends CustomPlatformIdArgs {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(1) @Max(200) limit?: number;
}

@ArgsType()
export class CustomPlatformEnabledArgs extends CustomPlatformIdArgs {
  @Field() @IsBoolean() enabled!: boolean;
}
