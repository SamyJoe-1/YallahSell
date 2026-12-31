import {
  ArgsType,
  Field,
  ID,
  InputType,
  Int,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  Max,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PageInfoModel } from '../admin/admin.models';
import { AdminListArgs, DatePreset, SortDir } from '../admin/admin.args';
import { ClientGroupRefModel } from './client-groups.models';

/** The five sidebar pages of /clients. `hidden` and `fresh` are staff-only. */
export enum ClientTab {
  all = 'all',
  active = 'active',
  junk = 'junk',
  hidden = 'hidden',
  fresh = 'fresh',
}
registerEnumType(ClientTab, { name: 'ClientTab' });

@ArgsType()
export class ClientListArgs {
  @Field(() => Int, { defaultValue: 1 })
  @IsInt()
  @Min(1)
  @Max(100_000)
  page: number = 1;

  @Field(() => Int, { defaultValue: 25 })
  @IsInt()
  @Min(1)
  @Max(100)
  perPage: number = 25;

  @Field(() => ClientTab, { defaultValue: ClientTab.all })
  @IsEnum(ClientTab)
  tab: ClientTab = ClientTab.all;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  /** Client creation window (the Date filter beside the search box). */
  @Field(() => DatePreset, { defaultValue: DatePreset.all })
  @IsIn(Object.values(DatePreset))
  datePreset: DatePreset = DatePreset.all;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  @Matches(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/)
  dateFrom?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(16)
  @Matches(/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/)
  dateTo?: string;

  /** Multi-choice filters. statuses / merchantIds / productIds must all hold on ONE live order of the client. */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsIn(['pending', 'processing', 'no_answer', 'cancelled', 'confirmed', 'wfd', 'dip', 'delivered', 'returned', 'delayed'], { each: true })
  statuses?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @Matches(/^\d{1,20}$/, { each: true })
  merchantIds?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @Matches(/^\d{1,10}$/, { each: true })
  productIds?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @Matches(/^\d{1,10}$/, { each: true })
  groupIds?: string[];

  /**
   * Whitelisted sort key. Default (none given): `cod` — biggest first — except Junk
   * Leads (`lastOrder`) and Fresh Leads (`id`), which have no COD. `id` is also
   * what the Creation column sorts on (ids grow with creation time).
   */
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @IsIn(['lastOrder', 'id', 'cod', 'cancelled', 'confirmed', 'delivered', 'returned'])
  sort?: string;

  @Field(() => SortDir, { defaultValue: SortDir.desc })
  @IsIn(Object.values(SortDir))
  dir: SortDir = SortDir.desc;
}

/** The export carries the Clients table's own tab + search, plus the ticked rows and columns. */
@ArgsType()
export class ClientExportArgs extends AdminListArgs {
  @Field(() => ClientTab, { defaultValue: ClientTab.all })
  @IsEnum(ClientTab)
  tab: ClientTab = ClientTab.all;

  /** Multi-choice filters. statuses / merchantIds / productIds must all hold on ONE live order of the client. */
  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsIn(['pending', 'processing', 'no_answer', 'cancelled', 'confirmed', 'wfd', 'dip', 'delivered', 'returned', 'delayed'], { each: true })
  statuses?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(/^\d{1,20}$/, { each: true })
  merchantIds?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(/^\d{1,10}$/, { each: true })
  productIds?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @Matches(/^\d{1,10}$/, { each: true })
  groupIds?: string[];

  @Field(() => [String], { nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(32)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  columns?: string[];
}

@ObjectType('ClientLastOrder')
export class ClientLastOrderModel {
  @Field(() => ID) id!: string;
  @Field() idLabel!: string;
  @Field() type!: string;
  @Field() status!: string;
  @Field() createdAt!: Date;
  /** Set when the order is finished for its type (the ✓ on /orders). */
  @Field(() => Date, { nullable: true }) finishedAt!: Date | null;
}

@ObjectType('ClientRow')
export class ClientRowModel {
  @Field(() => ID) id!: string;
  @Field() name!: string;
  @Field() phoneCode!: string;
  @Field() phoneNational!: string;
  @Field(() => Int, { nullable: true }) countryId!: number | null;
  @Field() createdAt!: Date;
  @Field() hidden!: boolean;
  @Field(() => Int) total!: number;
  @Field(() => Int) confirmed!: number;
  @Field(() => Int) cancelled!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Int) returned!: number;
  @Field(() => Int) active!: number;
  /** USD, 2 dp, as a string. COD of confirmed-and-live orders. */
  @Field() codUsd!: string;
  /** USD, 2 dp, as a string. Delivered orders only. */
  @Field() salesUsd!: string;
  /** COD / Sales in the client's LOCAL currency (its latest order's), 2 dp. */
  @Field() codLocal!: string;
  @Field() salesLocal!: string;
  /** Symbol (or ISO code when the country has none) of that currency. */
  @Field() currencySymbol!: string;
  @Field(() => ClientLastOrderModel, { nullable: true })
  lastOrder!: ClientLastOrderModel | null;
  /**
   * Archived (soft-deleted) orders of this client. Only filled on the Fresh Leads
   * page — where the live count is 0 by definition and the question is "did it
   * ever have any".
   */
  @Field(() => Int, { nullable: true })
  allOrders!: number | null;
  /**
   * The groups this client is filed in. Staff see all of them; an agent only the ones
   * assigned to him; a merchant none (groups are internal).
   */
  @Field(() => [ClientGroupRefModel])
  groups!: ClientGroupRefModel[];
}

@ObjectType('ClientPage')
export class ClientPageModel {
  @Field(() => [ClientRowModel]) rows!: ClientRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
  /** True while the first-time backfill is still running (lists are partial). */
  @Field() indexing!: boolean;
}

@ObjectType('ClientTabCounts')
export class ClientTabCountsModel {
  @Field(() => Int) all!: number;
  @Field(() => Int) active!: number;
  @Field(() => Int) junk!: number;
  @Field(() => Int) hidden!: number;
  @Field(() => Int) fresh!: number;
}

/** One merchant or agent profile card on the client's pop-up. */
@ObjectType('ClientPartner')
export class ClientPartnerModel {
  @Field(() => ID) id!: string;
  @Field() name!: string;
  @Field(() => String, { nullable: true }) username!: string | null;
  @Field(() => String, { nullable: true }) avatar!: string | null;
  @Field(() => Int) total!: number;
  @Field(() => Int) confirmed!: number;
  @Field(() => Int) cancelled!: number;
  @Field(() => Int) delivered!: number;
  @Field(() => Int) returned!: number;
  @Field(() => Int) active!: number;
  @Field() codUsd!: string;
  @Field() salesUsd!: string;
  @Field() codLocal!: string;
  @Field() salesLocal!: string;
  @Field() currencySymbol!: string;
}

@ObjectType('ClientOrderLine')
export class ClientOrderLineModel {
  @Field() title!: string;
  @Field(() => String, { nullable: true }) titleAr!: string | null;
  @Field() kind!: string;
  @Field(() => Int) qty!: number;
}

@ObjectType('ClientOrder')
export class ClientOrderModel {
  @Field(() => ID) id!: string;
  @Field() idLabel!: string;
  @Field() type!: string;
  @Field() status!: string;
  @Field() createdAt!: Date;
  @Field(() => Date, { nullable: true }) finishedAt!: Date | null;
  /** What the customer pays, in the order's own currency. */
  @Field() payable!: string;
  @Field() currencySymbol!: string;
  @Field(() => [ClientOrderLineModel]) lines!: ClientOrderLineModel[];
}

@ObjectType('ClientProfile')
export class ClientProfileModel {
  @Field(() => ID) id!: string;
  @Field() name!: string;
  @Field() phoneCode!: string;
  @Field() phoneNational!: string;
  @Field(() => Int, { nullable: true }) countryId!: number | null;
}

// ── Create order from a client ───────────────────────────────────────────────

/** The outcome the agent logs. `processing` = answered call → order Processing. */
export enum ClientOrderOutcome {
  processing = 'processing',
  cancelled = 'cancelled',
  no_answer = 'no_answer',
}
registerEnumType(ClientOrderOutcome, { name: 'ClientOrderOutcome' });

/** Order types creatable from here. `logistic` is deliberately absent. */
export enum ClientOrderType {
  drop_shipping = 'drop_shipping',
  call_center = 'call_center',
  full_operation = 'full_operation',
}
registerEnumType(ClientOrderType, { name: 'ClientOrderType' });

@InputType()
export class CreateClientOrderInput {
  @Field(() => ID)
  @IsNumberString()
  clientId!: string;

  @Field(() => ID)
  @IsNumberString()
  merchantId!: string;

  @Field(() => ClientOrderType)
  @IsEnum(ClientOrderType)
  type!: ClientOrderType;

  /** The fee profile (call_center / full_operation) or private drop profile. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  profileId?: number;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  agentId?: string;

  @Field(() => ClientOrderOutcome)
  @IsEnum(ClientOrderOutcome)
  outcome!: ClientOrderOutcome;

  /** Required when `outcome` is `cancelled`. */
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  cancelReasonId?: number;
}

@ObjectType('ClientOrderCreated')
export class ClientOrderCreatedModel {
  @Field(() => ID) orderId!: string;
  @Field() status!: string;
}

/** Defaults for the Create Order pop-up, read from the client's latest order. */
@ObjectType('ClientOrderDefaults')
export class ClientOrderDefaultsModel {
  @Field(() => ID, { nullable: true }) merchantId!: string | null;
  @Field(() => String, { nullable: true }) merchantName!: string | null;
  @Field(() => ClientOrderType, { nullable: true }) type!: ClientOrderType | null;
  /** Profile of the latest order (fee profile or private drop profile). */
  @Field(() => Int, { nullable: true }) profileId!: number | null;
  @Field(() => Int, { nullable: true }) countryId!: number | null;
}

// ── Create / import clients ──────────────────────────────────────────────────

@InputType()
export class CreateClientInput {
  @Field()
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @Field()
  @IsString()
  @MaxLength(40)
  phone!: string;

  @Field(() => Int)
  @IsInt()
  @Min(1)
  countryId!: number;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  cityId?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  areaId?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

@InputType()
export class ImportClientRowInput {
  @Field(() => Int) @IsInt() @Min(0) row!: number;
  @Field() @IsString() @MaxLength(200) name!: string;
  @Field() @IsString() @MaxLength(60) phone!: string;
  /** Country name (en/ar), ISO code or dial code, exactly as in the sheet. */
  @Field() @IsString() @MaxLength(120) country!: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) city?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) area?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(600) address?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(1100) note?: string;
}

@InputType()
export class ImportClientsInput {
  @Field(() => [ImportClientRowInput])
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ImportClientRowInput)
  rows!: ImportClientRowInput[];
}

@ObjectType('ImportClientRowResult')
export class ImportClientRowResultModel {
  @Field(() => Int) row!: number;
  /** `created` | `skipped` | `failed` */
  @Field() status!: string;
  /** `duplicated` for a skipped row; a short machine reason for a failed one. */
  @Field(() => String, { nullable: true }) reason!: string | null;
  @Field(() => String, { nullable: true }) detail!: string | null;
  @Field(() => ID, { nullable: true }) clientId!: string | null;
}

@ObjectType('ImportClientsResult')
export class ImportClientsResultModel {
  @Field(() => Int) created!: number;
  @Field(() => Int) skipped!: number;
  @Field(() => Int) failed!: number;
  @Field(() => [ImportClientRowResultModel]) rows!: ImportClientRowResultModel[];
}
