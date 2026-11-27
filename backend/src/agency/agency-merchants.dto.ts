import { ArgsType, Field, ID, InputType } from '@nestjs/graphql';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { AdminListArgs } from '../admin/admin.args';
import { AGENT_PASSWORD_RULE } from '../admin/admin.agents.dto';

/**
 * The agency `/merchants` page (127). Every input is a WHITELIST: no role,
 * status, permission, agency or password-on-update field exists, so what an
 * input cannot carry a caller cannot set (global ValidationPipe is whitelist).
 * Deliberate differences from `/agents` (owner decision R1): there is NO
 * set-password mutation and the sign-in email cannot be changed after creation —
 * either would let an agency take over a merchant account and redirect payouts.
 */
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;
const PHONE_RULE = /^\+\d{6,20}$/;
const PASSWORD_MESSAGE =
  'Password must be 8-128 characters and include upper, lower and a number.';

@ArgsType()
export class AgencyMerchantsArgs extends AdminListArgs {
  @Field({ nullable: true })
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

@InputType()
export class CreateAgencyMerchantInput {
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
  /** Set ONCE, here — the agency can never set or change a member's password afterwards. */
  @Field() @Matches(AGENT_PASSWORD_RULE, { message: PASSWORD_MESSAGE }) password!: string;
}

@InputType()
export class UpdateAgencyMerchantInput {
  @Field(() => ID) @IsString() @IsNotEmpty() id!: string;
  @Field() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) firstName!: string;
  @Field() @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(120) lastName!: string;
  @Field({ nullable: true }) @IsOptional() @Transform(trim) @IsString() @MaxLength(60) username?: string;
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
