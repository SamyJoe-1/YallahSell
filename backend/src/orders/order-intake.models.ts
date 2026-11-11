/**
 * Order INTAKE, API surface — the create form and the bulk importer.
 *
 * Kept apart from `orders.models.ts` (which describes an order that already
 * exists) because these types answer a different question: what does it take to
 * bring one into being. Same house rules apply — money crosses the wire as
 * `String`, never `Float`, because a GraphQL Float is an IEEE double and cannot
 * hold 12.10.
 *
 * ▲ EVERY NULLABLE FIELD NAMES ITS TYPE: `@Field(() => String, { nullable: true })`.
 *   TypeScript emits `Object` as the design-time metadata for `string | null`,
 *   so the shorthand `@Field({ nullable: true })` leaves Nest with nothing to
 *   build the schema from. It compiles cleanly and then kills the process at
 *   BOOT with "Undefined type error" — `tsc` cannot catch it, which is exactly
 *   why it is written down here.
 */

import { Field, ID, InputType, Int, ObjectType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { OrderTypeGql } from './orders.models';
import { IMPORT_MAX_ROWS } from './order-import.constants';

/* ══════════════════════════════════════════════════════════════════════════
 * SINGLE ORDER
 * ══════════════════════════════════════════════════════════════════════════ */

@InputType()
export class CreateOrderInputGql {
  @Field(() => OrderTypeGql, {
    description:
      'Frozen at creation. It decides where the order starts, which stock pool it may draw from, and whether we hold its goods and money.',
  })
  @IsEnum(OrderTypeGql)
  type!: OrderTypeGql;

  @Field(() => ID, {
    description:
      'Who owns the order — the marketer on drop-shipping, the merchant on every other type.',
  })
  @IsNumberString()
  merchantId!: string;

  @Field(() => Int)
  @IsInt()
  @Min(1)
  countryId!: number;

  @Field(() => Int, {
    nullable: true,
    description:
      'REQUIRED for call_center / logistic / full_operation and refused on drop_shipping — ck_orders_profile and ck_orders_dropship. It is the price list the work is billed against, and on logistic/full_operation it also decides whether stock and finance are ours.',
  })
  @IsOptional()
  @IsInt()
  feeProfileId?: number;

  @Field(() => Int, {
    nullable: true,
    description:
      '098. OPTIONAL private drop-shipping profile (drop_shipping orders only). Leave empty for the default product — nothing changes for those orders.',
  })
  @IsOptional()
  @IsInt()
  dropProfileId?: number;

  @Field()
  @IsString()
  @MaxLength(120)
  clientName!: string;

  @Field({
    description:
      'The dial prefix chosen in the form, digits only. A HINT: a prefix pasted into `phone` overrides it, because an agent who pastes a Kuwaiti number into a Saudi form has a Kuwaiti customer.',
  })
  @IsString()
  @MaxLength(6)
  phoneCode!: string;

  @Field({
    description:
      'Whatever was typed or pasted. Normalised SERVER-SIDE — `clients.phone_e164` is UNIQUE and that only holds while one code path produces the value.',
  })
  @IsString()
  @MaxLength(40)
  phone!: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  cityId?: string;

  @Field(() => ID, { nullable: true })
  @IsOptional()
  @IsNumberString()
  areaId?: string;

  @Field({ nullable: true, description: 'Decimal degrees. Stored only with lng.' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  lat?: string;

  @Field({ nullable: true, description: 'Decimal degrees. Stored only with lat.' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  lng?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;

  @Field({
    nullable: true,
    description:
      'Short national address (e.g. Saudi "Wasel" code). Stored on the client and snapshotted onto the order. `clients.national_address` is VARCHAR(190).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(190)
  nationalAddress?: string;
}

/** What the success dialog needs so its "View" button has somewhere to go. */
@ObjectType('CreatedOrder')
export class CreatedOrderModel {
  @Field(() => ID) id!: string;
}

/** One fee profile, for the create form's and the wizard's picker. */
@ObjectType('OrderFeeProfileOption')
export class OrderFeeProfileOptionModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
  @Field({ description: 'TRUE = a standard price list; FALSE = negotiated.' })
  isPublic!: boolean;
  @Field({ description: 'Do WE hold the goods under this contract?' })
  inventory!: boolean;
  @Field({ description: 'Do WE hold the money under this contract?' })
  payment!: boolean;
}

/** Where one fee profile lives — lets a preset pick its country and type. */
@ObjectType('OrderFeeProfileScope')
export class OrderFeeProfileScopeModel {
  @Field(() => Int) id!: number;
  @Field(() => Int) countryId!: number;
  @Field({ description: 'call_center | logistic | full_operation' })
  operation!: string;
  @Field(() => String, {
    nullable: true,
    description:
      'Cold Orders only: the profile NAME (env COLD_FEE_PROFILE_NAME, default "Cold Sales") looked up in whichever country the agent switches to.',
  })
  coldName?: string;
}

/* ══════════════════════════════════════════════════════════════════════════
 * BULK IMPORT — shared scope
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * The scope of ONE import, repeated on the plan call and every chunk.
 *
 * Deliberately re-sent rather than held in a server-side session: there is
 * nothing to expire, nothing to lose when Redis blinks, and nothing to clean up
 * when a browser tab is closed halfway through. Every call is independently
 * authorised and independently valid.
 */
@InputType()
export class OrderImportScopeInput {
  @Field(() => OrderTypeGql) @IsEnum(OrderTypeGql) type!: OrderTypeGql;
  @Field(() => ID) @IsNumberString() merchantId!: string;
  @Field(() => Int) @IsInt() @Min(1) countryId!: number;
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  feeProfileId?: number;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  dropProfileId?: number;
}

/* ══════════════════════════════════════════════════════════════════════════
 * BULK IMPORT — phase 1, plan
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * The two columns the grouping pass needs, and nothing else.
 *
 * ~30 bytes a row: a 2,000-row sheet plans in an 80KB body with no customer
 * addresses in it at all.
 */
@InputType()
export class OrderPlanRowInput {
  @Field(() => Int, { description: '1-based row number in the operator’s own sheet.' })
  @IsInt()
  @Min(1)
  row!: number;

  @Field() @IsString() @MaxLength(64) mobile!: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;
}

@InputType()
export class PlanOrderImportInput {
  @Field(() => OrderImportScopeInput)
  @ValidateNested()
  @Type(() => OrderImportScopeInput)
  scope!: OrderImportScopeInput;

  @Field(() => [OrderPlanRowInput])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(IMPORT_MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => OrderPlanRowInput)
  rows!: OrderPlanRowInput[];
}

@ObjectType('OrderPlanRow')
export class OrderPlanRowModel {
  @Field(() => Int) row!: number;
  @Field({
    description:
      'The order this row belongs to. Rows sharing a key are ONE order and must be sent in the same chunk.',
  })
  groupKey!: string;
  @Field(() => String, { nullable: true }) phoneE164!: string | null;
  @Field(() => String, { nullable: true }) error!: string | null;
}

@ObjectType('OrderPlan')
export class OrderPlanModel {
  @Field(() => Int) totalRows!: number;
  @Field(() => Int, { description: 'How many ORDERS the sheet will produce.' })
  groupCount!: number;
  @Field(() => [OrderPlanRowModel]) rows!: OrderPlanRowModel[];
}

/* ══════════════════════════════════════════════════════════════════════════
 * BULK IMPORT — phase 2, chunks
 * ══════════════════════════════════════════════════════════════════════════ */

@InputType()
export class OrderImportRowInput {
  @Field(() => Int) @IsInt() @Min(1) row!: number;

  @Field() @IsString() @MaxLength(64) product!: string;
  @Field() @IsString() @MaxLength(200) name!: string;
  @Field() @IsString() @MaxLength(64) mobile!: string;
  @Field() @IsString() @MaxLength(600) address!: string;
  @Field({ description: 'Whole number as text — the sheet may hand us "3.0".' })
  @IsString()
  @MaxLength(16)
  quantity!: string;
  @Field({ description: 'Decimal as text. The WHOLE order’s price, repeated per row.' })
  @IsString()
  @MaxLength(24)
  codAmount!: string;

  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) reference?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) city?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(120) area?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(1200) note?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(24) lat?: string;
  @Field({ nullable: true }) @IsOptional() @IsString() @MaxLength(24) lng?: string;
  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  nationalAddress?: string;
}

/**
 * One order's rows.
 *
 * ▲ A GROUP MUST NEVER BE SPLIT ACROSS TWO CHUNKS. The client builds these
 *   from `planOrderImport`'s `groupKey`, which is why that call exists.
 */
@InputType()
export class OrderImportGroupInput {
  @Field() @IsString() @MaxLength(160) key!: string;

  @Field(() => [OrderImportRowInput])
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => OrderImportRowInput)
  rows!: OrderImportRowInput[];
}

@InputType()
export class ImportOrdersInput {
  @Field(() => OrderImportScopeInput)
  @ValidateNested()
  @Type(() => OrderImportScopeInput)
  scope!: OrderImportScopeInput;

  @Field(() => [OrderImportGroupInput])
  @IsArray()
  @ArrayMaxSize(600)
  @ValidateNested({ each: true })
  @Type(() => OrderImportGroupInput)
  groups!: OrderImportGroupInput[];

  @Field(() => [String], {
    nullable: true,
    description:
      'Phones (E.164) imported by EARLIER chunks of this same file. Echoed back from each chunk’s `importedPhones` — this is what makes the in-file duplicate check work across a chunk boundary with no server-side session.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(IMPORT_MAX_ROWS)
  @IsString({ each: true })
  seenPhones?: string[];
}

/** One order's fate. Exactly what the downloadable report prints. */
@ObjectType('OrderImportOutcome')
export class OrderImportOutcomeModel {
  @Field(() => Int, { description: 'The FIRST sheet row of this order.' })
  row!: number;
  @Field() groupKey!: string;
  @Field() ok!: boolean;
  @Field(() => String, {
    nullable: true,
    description: 'Machine code — missing_field, duplicated, …',
  })
  reason!: string | null;
  @Field(() => String, {
    nullable: true,
    description: 'The sentence shown to the operator.',
  })
  message!: string | null;
  @Field(() => ID, { nullable: true }) orderId!: string | null;
  @Field() clientName!: string;
  @Field() phone!: string;
  @Field() products!: string;
}

@ObjectType('OrderImportResult')
export class OrderImportResultModel {
  @Field(() => Int) created!: number;
  @Field(() => Int) skipped!: number;
  @Field(() => [OrderImportOutcomeModel]) outcomes!: OrderImportOutcomeModel[];
  @Field(() => [String], {
    description: 'Accumulate these and send them as `seenPhones` on the next chunk.',
  })
  importedPhones!: string[];
}

/* ══════════════════════════════════════════════════════════════════════════
 * THE TEMPLATE
 * ══════════════════════════════════════════════════════════════════════════ */

/**
 * One column of the import template, published so the client can render the
 * mapping step and the template's own legend from the SAME list the validator
 * uses. A second copy in the frontend is how a template stops matching the
 * parser it was made for.
 */
@ObjectType('OrderImportColumn')
export class OrderImportColumnModel {
  @Field() key!: string;
  @Field() label!: string;
  @Field() required!: boolean;
  @Field() hint!: string;
  @Field(() => [String], {
    description:
      'Header fragments that identify this field in SOMEONE ELSE’S sheet. The client’s auto-mapper scores against these.',
  })
  aliases!: string[];
}
