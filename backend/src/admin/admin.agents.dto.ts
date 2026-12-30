import { ArgsType, Field, ID, InputType, ObjectType } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { AdminListArgs, DatePreset } from './admin.args';
import { OrderDateFieldGql } from '../orders/orders.models';
import { PageInfoModel } from './admin.models';
import { AGENT_TEAM_ROLE_KEYS } from '../authz/agent-team';

/**
 * The Agents page — supervisors manage the call-center team without ever
 * seeing the Users section.
 *
 * Every input here is a WHITELIST: there is no role, status, permission or
 * override field on any of them. What an input cannot carry, a caller cannot
 * set, whatever the client sends (the global ValidationPipe is `whitelist:
 * true`, so extra fields are stripped, not merely ignored).
 */

/** Same rule the admin set-password and sign-up flows enforce. */
export const AGENT_PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,128}$/;
const PASSWORD_MESSAGE =
  'Password must be 8-128 characters and include upper, lower and a number.';

/** `+` then 6-20 digits. Stored as typed by the form (`+<code><number>`). */
const PHONE_RULE = /^\+\d{6,20}$/;

/** Same shape as `AdminListArgs.dateFrom`. */
const DATE_RULE = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

@ObjectType('AdminAgentRow')
export class AdminAgentRowModel {
  @Field(() => ID) id!: string;
  @Field() username!: string;
  @Field() firstName!: string;
  @Field() lastName!: string;
  @Field() email!: string;
  @Field({ nullable: true }) phone?: string;
  @Field({ nullable: true }) avatar?: string;
  @Field({ nullable: true }) countryCode?: string;
  /** The PRIMARY role only — the "Account" column. */
  @Field({ nullable: true }) accountRoleKey?: string;
  @Field({ nullable: true }) accountRoleName?: string;
  @Field() status!: string;
  @Field() active!: boolean;
  @Field() createdAt!: string;
  @Field() updatedAt!: string;
  /** Who created the account, when the audit trail knows. */
  @Field({ nullable: true }) createdByLabel?: string;
  /** True for the caller's own row — computed per request, never cached. */
  @Field() isSelf!: boolean;
}

@ObjectType('AdminAgentPage')
export class AdminAgentPageModel {
  @Field(() => [AdminAgentRowModel]) rows!: AdminAgentRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

/**
 * The page's date filter, the same control as the Orders page: it dates the
 * agents' ORDERS, never the agent accounts.
 */
@ArgsType()
export class AgentOrderDateArgs {
  @Field(() => DatePreset, { nullable: true })
  @IsOptional()
  @IsEnum(DatePreset)
  datePreset?: DatePreset;

  @Field({ nullable: true })
  @IsOptional()
  @Matches(DATE_RULE)
  dateFrom?: string;

  @Field({ nullable: true })
  @IsOptional()
  @Matches(DATE_RULE)
  dateTo?: string;

  @Field(() => OrderDateFieldGql, { nullable: true })
  @IsOptional()
  @IsEnum(OrderDateFieldGql)
  dateField?: OrderDateFieldGql;
}

@ArgsType()
export class AdminAgentStatsArgs extends AgentOrderDateArgs {
  @Field(() => [ID])
  @IsArray()
  @ArrayMaxSize(200)
  @Matches(/^\d{1,18}$/, { each: true })
  ids!: string[];

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  allTime?: boolean;
}

@ArgsType()
export class AdminAgentDayOrdersArgs extends AgentOrderDateArgs {
  @Field(() => ID) @Matches(/^\d{1,18}$/) id!: string;
  @Field() @IsBoolean() worked!: boolean;
  @Field() @IsBoolean() cold!: boolean;
}

@ArgsType()
export class AdminAgentsArgs extends AdminListArgs {
  /** Orders sort window: unset = today. A date filter wins over it. */
  @Field({ nullable: true })
  @IsOptional()
  @IsIn(['48h', 'all'])
  period?: string;

  /** Which order date the window applies to; see `AgentOrderDateArgs`. */
  @Field(() => OrderDateFieldGql, { nullable: true })
  @IsOptional()
  @IsEnum(OrderDateFieldGql)
  dateField?: OrderDateFieldGql;

  @Field({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  status?: string;

  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;

  /** Narrow to ONE team role. Validated against the team set — never a free key. */
  @Field({ nullable: true })
  @IsOptional()
  @IsIn([...AGENT_TEAM_ROLE_KEYS])
  roleKey?: string;
}

@InputType()
export class CreateAgentInput {
  @Field() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) firstName!: string;
  @Field() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) lastName!: string;
  @Field({ nullable: true }) @IsOptional() @Transform(trim) @IsString() @MaxLength(60) username?: string;
  @Field() @Transform(trim) @IsEmail() @MaxLength(191) email!: string;
  /** Defaults to Egypt (+20…) on the form; validated here as `+` and digits. */
  @Field({ nullable: true })
  @IsOptional()
  @Transform(trim)
  @Matches(PHONE_RULE, { message: 'Enter the phone number with its country code, e.g. +201001234567.' })
  phone?: string;
  /** ISO-3166 alpha-2. Omitted = Egypt. */
  @Field({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z]{2}$/, { message: 'Country must be a 2-letter code.' })
  countryCode?: string;
  @Field() @Matches(AGENT_PASSWORD_RULE, { message: PASSWORD_MESSAGE }) password!: string;
  /**
   * The ONLY role choice on the page: Agent (default) or Supervisor. A closed
   * whitelist — never a role id or key from the client, so no other role
   * (Super Agent, Admin, …) can be requested through this endpoint.
   */
  @Field({ nullable: true }) @IsOptional() @IsIn(['agent', 'supervisor']) role?: string;
}

@InputType()
export class UpdateAgentInput {
  @Field(() => ID) @IsString() @IsNotEmpty() id!: string;
  @Field() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) firstName!: string;
  @Field() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) lastName!: string;
  @Field({ nullable: true }) @IsOptional() @Transform(trim) @IsString() @MaxLength(60) username?: string;
  @Field() @Transform(trim) @IsEmail() @MaxLength(191) email!: string;
  @Field({ nullable: true })
  @IsOptional()
  @Transform(trim)
  @Matches(PHONE_RULE, { message: 'Enter the phone number with its country code, e.g. +201001234567.' })
  phone?: string;
  @Field({ nullable: true })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z]{2}$/, { message: 'Country must be a 2-letter code.' })
  countryCode?: string;
}

@InputType()
export class SetAgentPasswordInput {
  @Field(() => ID) @IsString() @IsNotEmpty() id!: string;
  @Field() @Matches(AGENT_PASSWORD_RULE, { message: PASSWORD_MESSAGE }) newPassword!: string;
}
