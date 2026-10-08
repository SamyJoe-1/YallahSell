import {
  ArgsType,
  Field,
  Float,
  ID,
  InputType,
  Int,
  ObjectType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PageInfoModel } from '../admin/admin.models';

@ObjectType('QsSettings')
export class QsSettingsModel {
  @Field() enabled!: boolean;
  /** True once the order mover is bound — enabling is impossible before that. */
  @Field() integrated!: boolean;
  /** The viewer may edit the connection fields / the cron fields. */
  @Field() canEditConnection!: boolean;
  @Field() canEditCron!: boolean;
  /** A webhook URL has been generated (the token itself is never returned). */
  @Field() hasWebhook!: boolean;
  @Field() cronEnabled!: boolean;
  @Field(() => Int) cronIntervalMin!: number;
  @Field(() => Int) maxPushAttempts!: number;
  @Field(() => ID, { nullable: true }) systemActorId!: string | null;
  @Field(() => [String]) deliveredCodes!: string[];
  @Field(() => [String]) returnedCodes!: string[];
  @Field(() => [String]) cancelledCodes!: string[];
  @Field(() => Date, { nullable: true }) lastCronAt!: Date | null;
  @Field(() => String, { nullable: true }) lastCronSummary!: string | null;
}

/** One QS account — one per country. The token is never returned. */
/** What QS needs to call us. The token is shown ONLY in this answer. */
@ObjectType('QsWebhookSetup')
export class QsWebhookSetupModel {
  @Field() url!: string;
  @Field() headerName!: string;
  @Field() token!: string;
}

@ObjectType('QsAccount')
export class QsAccountModel {
  @Field(() => Int) id!: number;
  @Field() countryCode!: string;
  @Field(() => String, { nullable: true }) label!: string | null;
  /** Lower is asked first among the same country's accounts. */
  @Field(() => Int) priority!: number;
  @Field() enabled!: boolean;
  @Field() baseUrl!: string;
  @Field() accountNumber!: string;
  @Field() hasAccessToken!: boolean;
  @Field(() => Int) timeoutMs!: number;
  @Field(() => Date, { nullable: true }) lastTestAt!: Date | null;
  @Field(() => Boolean, { nullable: true }) lastTestOk!: boolean | null;
  @Field(() => String, { nullable: true }) lastTestMessage!: string | null;
}

@InputType()
export class QsAccountInput {
  /** Omit to create; set to edit. */
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() id?: number;
  @Field() @IsString() @MaxLength(2) countryCode!: string;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  label?: string;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000)
  priority?: number;
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(190)
  baseUrl?: string;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  accountNumber?: string;
  /** Write-only; omit to keep the stored token. */
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  accessToken?: string;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(2000)
  @Max(120000)
  timeoutMs?: number;
}

@InputType()
export class QsSettingsInput {
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  cronEnabled?: boolean;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(15)
  @Max(1440)
  cronIntervalMin?: number;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  maxPushAttempts?: number;
  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsString()
  systemActorId?: string;
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  deliveredCodes?: string[];
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  returnedCodes?: string[];
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  cancelledCodes?: string[];
}

@ObjectType('QsTestResult')
export class QsTestResultModel {
  @Field() ok!: boolean;
  @Field() message!: string;
}

@ObjectType('QsShipment')
export class QsShipmentModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) orderId!: string;
  @Field(() => Int) epoch!: number;
  @Field() reference!: string;
  @Field(() => String, { nullable: true }) countryCode!: string | null;
  @Field(() => String, { nullable: true }) awb!: string | null;
  @Field() state!: string;
  @Field(() => String, { nullable: true }) qsStatusCode!: string | null;
  @Field(() => String, { nullable: true }) qsSubstatus!: string | null;
  @Field(() => String, { nullable: true }) qsUpdatedOn!: string | null;
  @Field(() => Int) attempts!: number;
  @Field(() => String, { nullable: true }) lastError!: string | null;
  @Field(() => String, { nullable: true }) moveError!: string | null;
  @Field(() => Date, { nullable: true }) orderMovedAt!: Date | null;
  @Field(() => Date, { nullable: true }) finalMovedAt!: Date | null;
  @Field(() => Date, { nullable: true }) pushedAt!: Date | null;
  @Field(() => Date, { nullable: true }) lastPolledAt!: Date | null;
  @Field(() => Date) createdAt!: Date;
}

@ObjectType('QsAttempt')
export class QsAttemptModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) orderId!: string;
  @Field(() => Int) epoch!: number;
  /** manual | bulk | auto */
  @Field() source!: string;
  @Field() ok!: boolean;
  @Field(() => String, { nullable: true }) awb!: string | null;
  @Field(() => String, { nullable: true }) message!: string | null;
  @Field(() => Date) createdAt!: Date;
  /** Current QS shipment state of that order, null when none. */
  @Field(() => String, { nullable: true }) shipmentState!: string | null;
  /** Current order status — Retry is only offered while it is still wfd. */
  @Field(() => String, { nullable: true }) orderStatus!: string | null;
}

@ObjectType('QsAttemptPage')
export class QsAttemptPageModel {
  @Field(() => [QsAttemptModel]) items!: QsAttemptModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType('QsShipmentPage')
export class QsShipmentPageModel {
  @Field(() => [QsShipmentModel]) items!: QsShipmentModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType('QsCallLog')
export class QsCallLogModel {
  @Field(() => ID) id!: string;
  @Field() endpoint!: string;
  @Field(() => ID, { nullable: true }) orderId!: string | null;
  @Field() ok!: boolean;
  @Field(() => String, { nullable: true }) qsCode!: string | null;
  @Field(() => Int) durationMs!: number;
  @Field(() => String, { nullable: true }) request!: string | null;
  @Field(() => String, { nullable: true }) response!: string | null;
  @Field(() => String, { nullable: true }) error!: string | null;
  @Field(() => Date) createdAt!: Date;
}

@ObjectType('QsCallLogPage')
export class QsCallLogPageModel {
  @Field(() => [QsCallLogModel]) items!: QsCallLogModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType('QsPushResult')
export class QsPushResultModel {
  @Field(() => ID) orderId!: string;
  @Field() outcome!: string;
  @Field(() => String, { nullable: true }) awb!: string | null;
  @Field() moved!: boolean;
  @Field() message!: string;
}

@ObjectType('QsSyncResult')
export class QsSyncResultModel {
  @Field(() => Int) checked!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Int) returned!: number;
  @Field(() => Int) cancelled!: number;
  @Field(() => Int) unknownAwb!: number;
  @Field(() => [String]) unrecognisedCodes!: string[];
  @Field(() => String, { nullable: true }) error!: string | null;
}

@ObjectType('QsCycleResult')
export class QsCycleResultModel {
  @Field() ran!: boolean;
  @Field() summary!: string;
}

@ObjectType('QsQuantity')
export class QsQuantityModel {
  @Field() sku!: string;
  @Field() found!: boolean;
  @Field(() => String, { nullable: true }) name!: string | null;
  @Field(() => Int, { nullable: true }) available!: number | null;
  @Field(() => String, { nullable: true }) message!: string | null;
}

@ObjectType('QsTrackRow')
export class QsTrackRowModel {
  @Field() awb!: string;
  @Field(() => String, { nullable: true }) reference!: string | null;
  @Field() code!: string;
  @Field() substatus!: string;
  @Field(() => String, { nullable: true }) updatedOn!: string | null;
  /** The ORDER status our order should be in: dip | delivered | returned. */
  @Field() orderStatus!: string;
  /** QS cancelled it: the order stays put and a human decides. */
  @Field() hold!: boolean;
  @Field() recognised!: boolean;
}

@ObjectType('QsSandboxResult')
export class QsSandboxResultModel {
  @Field() ok!: boolean;
  @Field(() => String, { nullable: true }) awb!: string | null;
  @Field(() => String, { nullable: true }) reference!: string | null;
  @Field() message!: string;
  /** Present when our own stock pre-check refused it before QS was called. */
  @Field() stockRefused!: boolean;
}

@InputType()
export class QsSandboxItemInput {
  @Field() @IsString() @MaxLength(64) sku!: string;
  @Field(() => Int) @IsInt() @Min(1) @Max(100000) pieces!: number;
  @Field(() => Float) @IsNumber() @Min(0) price!: number;
}

@InputType()
export class QsSandboxOrderInput {
  @Field(() => Int) @IsInt() accountId!: number;
  @Field() @IsString() @MaxLength(120) name!: string;
  @Field() @IsString() @MaxLength(32) mobile!: string;
  @Field() @IsString() @MaxLength(120) city!: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  area?: string;
  @Field() @IsString() @MaxLength(500) address!: string;
  @Field(() => Float) @IsNumber() @Min(0) codAmount!: number;
  @Field(() => [QsSandboxItemInput])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  items!: QsSandboxItemInput[];
  /** False (default) = run OUR stock pre-check first, exactly like a real push. */
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  skipStockCheck?: boolean;
  /** Reuse a reference to prove idempotency (QS answers code 22 + the AWB). */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  reference?: string;
}

@ArgsType()
export class QsOrderIdsArgs {
  @Field(() => [ID])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  orderIds!: string[];
  /** Also move WFD → DIP after QS accepts. Refused while disabled. */
  @Field({ defaultValue: false }) @IsBoolean() moveOrders!: boolean;
}

@ArgsType()
export class QsAccountIdArgs {
  @Field(() => Int) @IsInt() id!: number;
}

@ArgsType()
export class QsIdsArgs {
  @Field(() => [ID])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(500)
  ids!: string[];
}

@ArgsType()
export class QsSkusArgs {
  @Field(() => Int) @IsInt() accountId!: number;
  @Field(() => [String])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  skus!: string[];
}

@ArgsType()
export class QsAwbsArgs {
  @Field(() => Int) @IsInt() accountId!: number;
  @Field(() => [String])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  awbs!: string[];
}

@ArgsType()
export class QsListArgs {
  @Field(() => Int, { defaultValue: 1 }) @IsInt() @Min(1) page!: number;
  @Field(() => Int, { defaultValue: 25 })
  @IsInt()
  @Min(1)
  @Max(100)
  perPage!: number;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  state?: string;
  @Field(() => String, { nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  search?: string;
  /** One day: inclusive start / exclusive end, as instants. */
  @Field(() => Date, { nullable: true }) @IsOptional() from?: Date;
  @Field(() => Date, { nullable: true }) @IsOptional() to?: Date;
  @Field(() => Boolean, { nullable: true })
  @IsOptional()
  @IsBoolean()
  onlyFailed?: boolean;
}

@ArgsType()
export class QsUpdateNameArgs {
  @Field(() => Int) @IsInt() accountId!: number;
  @Field() @IsString() @MaxLength(64) sku!: string;
  @Field() @IsString() @MaxLength(190) name!: string;
}

@ObjectType('ShipmentTrackingEvent')
export class ShipmentTrackingEventModel {
  @Field() status!: string;
  /** QS's own timestamp text, shown as given. */
  @Field() at!: string;
  @Field(() => String, { nullable: true }) reason!: string | null;
  @Field(() => String, { nullable: true }) proofUrl!: string | null;
}

@ObjectType('ShipmentTracking')
export class ShipmentTrackingModel {
  @Field() awb!: string;
  @Field(() => ID) orderId!: string;
  @Field(() => String, { nullable: true }) currentStatus!: string | null;
  @Field(() => String, { nullable: true }) updatedAt!: string | null;
  @Field(() => String, { nullable: true }) syncedAt!: string | null;
  /** Null = Refresh is available now. The UI shows only a disabled button. */
  @Field(() => Date, { nullable: true }) nextRefreshAt!: Date | null;
  @Field(() => [ShipmentTrackingEventModel])
  events!: ShipmentTrackingEventModel[];
}
