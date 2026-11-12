import { ArgsType, Field, ID, Int, ObjectType } from '@nestjs/graphql';
import { IsBoolean, IsInt, IsNumberString, IsOptional, Max, Min } from 'class-validator';
import { AdminListArgs } from '../admin/admin.args';
import { PageInfoModel } from '../admin/admin.models';

@ObjectType('ApiAccessKey')
export class ApiAccessKeyModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) merchantId!: string;
  @Field() merchantName!: string;
  /** Last 4 chars only — the key itself is unrecoverable by design. */
  @Field() keyLast4!: string;
  @Field() enabled!: boolean;
  /** Allowed to call the marketplace catalogue endpoint (API 4). */
  @Field() canMarketplace!: boolean;
  /** Allowed to call the bulk order endpoints (orders/bulk/import, orders/bulk/find). */
  @Field() canBulkOrders!: boolean;
  @Field(() => Int) hourlyLimit!: number;
  @Field(() => Int) usedThisHour!: number;
  /** Auto-blocked for hammering past the limit; "Unblock" clears it. */
  @Field() blocked!: boolean;
  @Field(() => String, { nullable: true }) lastUsedAt!: string | null;
  @Field() createdAt!: string;
  @Field(() => String, { nullable: true }) rotatedAt!: string | null;
}

@ObjectType('ApiAccessKeyPage')
export class ApiAccessKeyPageModel {
  @Field(() => [ApiAccessKeyModel]) rows!: ApiAccessKeyModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

/** Returned ONCE by generate/regenerate. */
@ObjectType('ApiAccessSecret')
export class ApiAccessSecretModel {
  @Field(() => ID) id!: string;
  @Field() key!: string;
}

@ObjectType('ApiAccessLog')
export class ApiAccessLogModel {
  @Field(() => ID) id!: string;
  @Field() endpoint!: string;
  @Field(() => Int) status!: number;
  @Field(() => Int) latencyMs!: number;
  @Field() ip!: string;
  @Field(() => String, { nullable: true }) query!: string | null;
  @Field() createdAt!: string;
}

@ObjectType('ApiAccessLogPage')
export class ApiAccessLogPageModel {
  @Field(() => [ApiAccessLogModel]) rows!: ApiAccessLogModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ArgsType()
export class ApiAccessListArgs extends AdminListArgs {
  @Field(() => Boolean, { nullable: true }) @IsOptional() @IsBoolean() enabled?: boolean;
  @Field(() => Boolean, { nullable: true }) @IsOptional() @IsBoolean() marketplace?: boolean;
}

@ArgsType()
export class ApiAccessIdArgs {
  @Field(() => ID) @IsNumberString() id!: string;
}

@ArgsType()
export class ApiAccessMerchantArgs {
  @Field(() => ID) @IsNumberString() merchantId!: string;
}

@ArgsType()
export class ApiAccessEnabledArgs extends ApiAccessIdArgs {
  @Field() @IsBoolean() enabled!: boolean;
}

@ArgsType()
export class ApiAccessLimitArgs extends ApiAccessIdArgs {
  @Field(() => Int) @IsInt() @Min(1) @Max(100000) limit!: number;
}

@ArgsType()
export class ApiAccessLogsArgs extends ApiAccessIdArgs {
  @Field(() => Int, { defaultValue: 1 }) @IsInt() @Min(1) @Max(100000) page: number = 1;
  @Field(() => Int, { defaultValue: 25 }) @IsInt() @Min(1) @Max(100) perPage: number = 25;
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(100) @Max(599) status?: number;
}
