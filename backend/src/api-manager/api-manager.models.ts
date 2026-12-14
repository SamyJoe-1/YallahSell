import { ArgsType, Field, InputType, Int, ObjectType } from '@nestjs/graphql';
import { ArrayMaxSize, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiAccessKeyModel } from '../api-access/api-access.models';
import { CustomPlatformHeaderInput, CustomPlatformModel } from '../custom-platform/custom-platform.models';

@ObjectType('ApiManagerOverview')
export class ApiManagerOverviewModel {
  @Field(() => ApiAccessKeyModel, { nullable: true }) key!: ApiAccessKeyModel | null;
  @Field(() => CustomPlatformModel, { nullable: true }) store!: CustomPlatformModel | null;
}

@InputType('ApiManagerStoreInput')
export class ApiManagerStoreInput {
  @Field() @IsString() @MaxLength(120) name!: string;
  @Field() @IsString() @MaxLength(500) baseUrl!: string;
  @Field(() => [CustomPlatformHeaderInput])
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CustomPlatformHeaderInput)
  headers!: CustomPlatformHeaderInput[];
}

@ObjectType('ApiManagerTestOrderResult')
export class ApiManagerTestOrderResultModel {
  @Field() ok!: boolean;
  @Field(() => Int, { nullable: true }) httpStatus!: number | null;
  @Field(() => String, { nullable: true }) response!: string | null;
  @Field(() => String, { nullable: true }) error!: string | null;
}

@ArgsType()
export class ApiManagerTestOrderArgs {
  @Field() @IsString() @MaxLength(7) integrationId!: string;
  @Field() @IsString() @MaxLength(200) token!: string;
  @Field(() => String, { nullable: true }) @IsOptional() @IsString() @MaxLength(200) signingSecret?: string | null;
  @Field() @IsString() @MaxLength(100000) bodyJson!: string;
}

@ArgsType()
export class ApiManagerPlatformArgs {
  @Field(() => Int) @IsInt() @Min(1) platformId!: number;
}

@ArgsType()
export class ApiManagerHookTestArgs extends ApiManagerPlatformArgs {
  @Field(() => String, { nullable: true }) @IsOptional() @IsString() @MaxLength(4000) body?: string;
}

@ArgsType()
export class ApiManagerLogsArgs {
  @Field(() => Int, { defaultValue: 1 }) @IsInt() @Min(1) @Max(100000) page: number = 1;
  @Field(() => Int, { defaultValue: 25 }) @IsInt() @Min(1) @Max(100) perPage: number = 25;
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(100) @Max(599) status?: number;
}
